"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const failed = [];
let passed = 0;

function ok(name, cond, detail) {
  if (cond) {
    passed += 1;
    console.log("PASS  " + name + (detail ? "  " + detail : ""));
  } else {
    failed.push(name + (detail ? " :: " + detail : ""));
    console.log("FAIL  " + name + (detail ? " :: " + detail : ""));
  }
}

function near(a, b, eps) {
  return Math.abs(Number(a) - Number(b)) <= (eps == null ? 1e-9 : eps);
}

function load(file, sandbox) {
  vm.runInNewContext(
    fs.readFileSync(path.join(root, file), "utf8"),
    sandbox,
    { filename: file }
  );
}

const boardsSrc = fs.readFileSync(path.join(root, "js/parts/boards.js"), "utf8");
const estSrc = fs.readFileSync(path.join(root, "js/features/estimate.js"), "utf8");
const fileSrc = fs.readFileSync(path.join(root, "js/features/file.js"), "utf8");
const drawSrc = fs.readFileSync(path.join(root, "js/app/v3-product-draw.js"), "utf8");
const dimSrc = fs.readFileSync(path.join(root, "js/app/dimension-utils.js"), "utf8");
const indexSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");

ok("キャッシュ boards.js?v=20261204-v321", indexSrc.indexOf("js/parts/boards.js?v=20261204-v321") >= 0);
ok("端面隙間は 3.25mm（3.0+0.25）", /SHELF_END_GAP_MM = SHELF_ANGLE_THICK_MM \+ SHELF_ANGLE_CLEARANCE_MM/.test(boardsSrc) && /SHELF_ANGLE_THICK_MM = 3\.0/.test(boardsSrc) && /SHELF_ANGLE_CLEARANCE_MM = 0\.25/.test(boardsSrc));
ok("両側 6.5mm を引く", /SHELF_BOTH_GAPS_MM = SHELF_END_GAP_MM \* 2/.test(boardsSrc) && boardsSrc.indexOf("shelfSizeFromInnerMm") >= 0);
ok("整数丸めを棚板寸法に使わない", !/Math\.round\(\s*(widthMm|depthMm|innerWidthMm|innerDepthMm)/.test(boardsSrc));
ok("アングル形状は描画しない", boardsSrc.indexOf("アングル形状は未確定のため描画しない") >= 0 && !/angleMesh|shelfAngle|AngleGeometry/.test(boardsSrc));
ok("壁板は boardInset 6 のまま", /const boardInset = 6/.test(boardsSrc) && /widthMm - boardInset \* 2/.test(boardsSrc) && boardsSrc.indexOf("isPanel") >= 0);
ok("見積SKUは CAD lengthMm のまま", /function getShelfSize\(j4\)/.test(estSrc) && estSrc.indexOf("shelfBoard_${width}x${depth}") >= 0 && estSrc.indexOf("SHELF_BOTH_GAPS") < 0 && estSrc.indexOf("innerWidthMm") < 0);
ok("保存は j4 / 厚み / 材質のみ", /shelves: \(window\.shelves \|\| \[\]\)\.map\(s => \(\{/.test(fileSrc) && fileSrc.indexOf("thicknessMm: s.thicknessMm") >= 0 && !/shelves:[\s\S]{0,400}widthMm/.test(fileSrc));
ok("製品実寸 applyBoards は scale で寸法を壊さない", drawSrc.indexOf("製品AABBを scale に乗せて寸法を壊さない") >= 0 && drawSrc.indexOf("mesh.scale.set(1, 1, 1)") >= 0);
ok("有効長テーブルを変えない", /200:\s*200\.0/.test(dimSrc) && /400:\s*418\.3/.test(dimSrc) && /600:\s*636\.7/.test(dimSrc));

class Vector3 {
  constructor(x, y, z) {
    this.x = x || 0;
    this.y = y || 0;
    this.z = z || 0;
  }
  clone() { return new Vector3(this.x, this.y, this.z); }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length() { return Math.sqrt(this.lengthSq()); }
  normalize() {
    const L = this.length() || 1;
    this.x /= L; this.y /= L; this.z /= L;
    return this;
  }
  negate() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  crossVectors(a, b) {
    this.x = a.y * b.z - a.z * b.y;
    this.y = a.z * b.x - a.x * b.z;
    this.z = a.x * b.y - a.y * b.x;
    return this;
  }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
}

class BoxGeometry {
  constructor(w, h, d) {
    this.parameters = { width: w, height: h, depth: d };
  }
  dispose() {}
}

class MeshStandardMaterial {
  constructor(opts) { Object.assign(this, opts || {}); }
  dispose() {}
}

class Matrix4 {
  makeBasis() { return this; }
}

class Mesh {
  constructor(geo, mat) {
    this.geometry = geo;
    this.material = mat;
    this.position = new Vector3();
    this.scale = new Vector3(1, 1, 1);
    this.quaternion = {
      identity: function () { this._i = true; return this; },
      setFromRotationMatrix: function () { this._i = false; return this; },
    };
    this.userData = {};
    this.children = [];
    this.parent = null;
  }
}

const THREE = {
  Vector3: Vector3,
  BoxGeometry: BoxGeometry,
  MeshStandardMaterial: MeshStandardMaterial,
  Mesh: Mesh,
  Matrix4: Matrix4,
};

function makeSandbox() {
  const sandbox = {
    console: console,
    THREE: THREE,
    window: {
      joints: [],
      beams: [],
      poles: [],
      shelves: [],
      panels: [],
      rackGroup: { add: function () {}, remove: function () {} },
    },
    document: {
      getElementById: function () { return null; },
    },
    Math: Math,
    Number: Number,
    String: String,
    Array: Array,
    Object: Object,
    Set: Set,
    JSON: JSON,
    Infinity: Infinity,
  };
  sandbox.window.window = sandbox.window;
  sandbox.window.THREE = THREE;
  load("js/app/dimension-utils.js", sandbox);
  load("js/parts/boards.js", sandbox);
  return sandbox;
}

function bay(sandbox, widthSku, depthSku, y) {
  y = y == null ? 200 : y;
  const w = Number(widthSku);
  const d = Number(depthSku);
  sandbox.window.joints = [
    { x: 0, y: y, z: 0 },
    { x: w, y: y, z: 0 },
    { x: w, y: y, z: d },
    { x: 0, y: y, z: d },
  ];
  sandbox.window.beams = [
    { a: 0, b: 1, lengthMm: w },
    { a: 1, b: 2, lengthMm: d },
    { a: 2, b: 3, lengthMm: w },
    { a: 3, b: 0, lengthMm: d },
  ];
  sandbox.window.poles = [];
  return [0, 1, 2, 3];
}

function productWorld(widthSku, depthSku, y, sandbox) {
  const leffW = sandbox.window.getBeamEffectiveLengthMm(widthSku);
  const leffD = sandbox.window.getBeamEffectiveLengthMm(depthSku);
  const c2cW = leffW + 18.3;
  const c2cD = leffD + 18.3;
  return [
    { x: 0, y: y, z: 0 },
    { x: c2cW, y: y, z: 0 },
    { x: c2cW, y: y, z: c2cD },
    { x: 0, y: y, z: c2cD },
  ];
}

const CASES = [
  { name: "200×200", w: 200, d: 200, innerW: 205.3, innerD: 205.3, shelfW: 198.8, shelfD: 198.8 },
  { name: "400×400", w: 400, d: 400, innerW: 423.6, innerD: 423.6, shelfW: 417.1, shelfD: 417.1 },
  { name: "400×200", w: 400, d: 200, innerW: 423.6, innerD: 205.3, shelfW: 417.1, shelfD: 198.8 },
  { name: "600×400", w: 600, d: 400, innerW: 642.0, innerD: 423.6, shelfW: 635.5, shelfD: 417.1 },
];

const sb = makeSandbox();
ok("v3ShelfProduct 公開", !!(sb.window.v3ShelfProduct && sb.window.computeShelfProductPlan && sb.window.computeBoardBoundsFromJoints));
ok("隙間定数", sb.window.v3ShelfProduct.END_GAP_MM === 3.25 && sb.window.v3ShelfProduct.BOTH_GAPS_MM === 6.5);

CASES.forEach(function (c) {
  const j4 = bay(sb, c.w, c.d, 200);
  const b = sb.window.computeBoardBoundsFromJoints(j4, false);
  const plan = sb.window.computeShelfProductPlan(j4);
  ok(c.name + " BEAM内々", b && near(b.innerWidthMm, c.innerW) && near(b.innerDepthMm, c.innerD),
    b ? (b.innerWidthMm + "x" + b.innerDepthMm) : "null");
  ok(c.name + " 棚板寸法", b && near(b.widthMm, c.shelfW) && near(b.depthMm, c.shelfD),
    b ? (b.widthMm + "x" + b.depthMm) : "null");
  ok(c.name + " 丸めない", b && String(b.widthMm).indexOf(".") >= 0 && String(b.depthMm).indexOf(".") >= 0);
  ok(c.name + " 四辺 3.25", b && near(b.endGapMm, 3.25) && near(c.innerW - c.shelfW, 6.5) && near(c.innerD - c.shelfD, 6.5));
  ok(c.name + " CAD中心（製品描画OFF）", plan && near(plan.cx, c.w / 2) && near(plan.cz, c.d / 2) && near(plan.cy, 200),
    plan ? (plan.cx + "," + plan.cy + "," + plan.cz) : "null");
  ok(c.name + " cellKey は CAD inset", b && near(b.minX, 6) && near(b.minZ, 6) && near(b.minY, 206),
    b ? [b.minY, b.minZ, b.minX].join("|") : "null");
});

{
  const j4 = bay(sb, 400, 200, 200);
  const worlds = productWorld(400, 200, 218, sb);
  sb.window.v3ProductDraw = { isEnabled: function () { return true; }, PIPE_OD: 13, JB_HORZ: 18.3 };
  sb.window.v3MeasureProduct = {
    PIPE_OD: 13,
    MEASURE_JB_HORZ: 18.3,
    getJointWorld: function (i) { return worlds[i]; },
    beamCenterPitch: function (sku) {
      return sb.window.getBeamEffectiveLengthMm(sku) + 18.3;
    },
    beamSkuOf: function (beam) { return { sku: beam.lengthMm }; },
  };
  const plan = sb.window.computeShelfProductPlan(j4);
  const c2cW = 418.3 + 18.3;
  const c2cD = 200 + 18.3;
  ok("製品実寸中心 XZ", plan && near(plan.cx, c2cW / 2) && near(plan.cz, c2cD / 2),
    plan ? (plan.cx + "," + plan.cz) : "null");
  ok("製品実寸中心 Y は製品ジョイント", plan && near(plan.cy, 218), plan ? String(plan.cy) : "null");
  ok("製品実寸でも棚板 417.1×198.8", plan && near(plan.widthMm, 417.1) && near(plan.depthMm, 198.8),
    plan ? (plan.widthMm + "x" + plan.depthMm) : "null");

  const innerW = c2cW - 13;
  const innerD = c2cD - 13;
  const gapL = (plan.cx - plan.widthMm / 2) - (worlds[0].x + 13 / 2);
  const gapR = (worlds[1].x - 13 / 2) - (plan.cx + plan.widthMm / 2);
  const gapF = (plan.cz - plan.depthMm / 2) - (worlds[0].z + 13 / 2);
  const gapB = (worlds[3].z - 13 / 2) - (plan.cz + plan.depthMm / 2);
  ok("内々と一致", near(innerW, 423.6) && near(innerD, 205.3));
  ok("四辺クリアランス 3.25", near(gapL, 3.25) && near(gapR, 3.25) && near(gapF, 3.25) && near(gapB, 3.25),
    [gapL, gapR, gapF, gapB].map(function (n) { return n.toFixed(3); }).join(","));

  sb.window.v3ProductDraw.isEnabled = function () { return false; };
  const cadPlan = sb.window.computeShelfProductPlan(j4);
  ok("製品描画OFFなら CAD 中心", cadPlan && near(cadPlan.cx, 200) && near(cadPlan.cz, 100) && near(cadPlan.cy, 200));
  ok("製品描画OFFでも寸法は製品内々", cadPlan && near(cadPlan.widthMm, 417.1) && near(cadPlan.depthMm, 198.8));
}

{
  const j4 = bay(sb, 400, 400, 200);
  const panel = sb.window.computeBoardBoundsFromJoints(j4, true);
  ok("壁板は CAD−12 のまま", panel && near(panel.widthMm, 388),
    panel ? String(panel.widthMm) : "null");
}

{
  const j4 = bay(sb, 200, 200, 200);
  sb.window.v3ProductDraw = { isEnabled: function () { return false; } };
  sb.window.shelves = [{ j4: j4, thicknessMm: 6, material: "足場板", mesh: null, cellKey: "" }];
  sb.window.rebuildShelves();
  const mesh = sb.window.shelves[0].mesh;
  ok("rebuild 厚み 6mm 維持", mesh && mesh.geometry && near(mesh.geometry.parameters.height, 6));
  ok("rebuild 平面寸法 198.8", mesh && near(mesh.geometry.parameters.width, 198.8) && near(mesh.geometry.parameters.depth, 198.8));
  ok("cellKey 再計算", typeof sb.window.shelves[0].cellKey === "string" && sb.window.shelves[0].cellKey.indexOf("|") >= 0);
}

{
  sb.window.v3ProductDraw = { isEnabled: function () { return false; } };
  const sizes = [100, 200, 300, 400, 500, 600, 800];
  sizes.forEach(function (sku) {
    const j4 = bay(sb, sku, sku, 200);
    const plan = sb.window.computeShelfProductPlan(j4);
    const leff = sb.window.getBeamEffectiveLengthMm(sku);
    const inner = leff + 18.3 - 13;
    const shelf = inner - 6.5;
    ok("正方形 " + sku + " 棚板 = 内々-6.5", !!(plan && near(plan.widthMm, shelf) && near(plan.depthMm, shelf)),
      plan ? (plan.widthMm + " expect " + shelf) : "null");
    ok("正方形 " + sku + " 隙間合計 6.5", !!(plan && near(plan.innerWidthMm - plan.widthMm, 6.5)),
      plan ? String(plan.innerWidthMm - plan.widthMm) : "null");
  });

  const rect = bay(sb, 400, 200, 200);
  const rectPlan = sb.window.computeShelfProductPlan(rect);
  ok("長方形 400×200 棚板", rectPlan && near(rectPlan.widthMm, 417.1) && near(rectPlan.depthMm, 198.8),
    rectPlan ? (rectPlan.widthMm + "x" + rectPlan.depthMm) : "null");
}

{
  function fakeMesh(w, h, d, x, y, z, rgb) {
    return {
      visible: true,
      position: { x: x, y: y, z: z },
      quaternion: { x: 0, y: 0, z: 0, w: 1, copy: function (q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; } },
      geometry: { parameters: { width: w, height: h, depth: d } },
      material: { color: { r: rgb[0], g: rgb[1], b: rgb[2] } },
      matrixWorld: {
        decompose: function (pos, quat, scl) {
          pos.set(x, y, z);
          quat.set(0, 0, 0, 1);
          scl.set(1, 1, 1);
        },
      },
      updateWorldMatrix: function () {},
    };
  }
  class SnapMatrix4 {
    compose(pos, quat, scl) {
      this._arr = [
        scl.x, 0, 0, 0,
        0, scl.y, 0, 0,
        0, 0, scl.z, 0,
        pos.x, pos.y, pos.z, 1,
      ];
      return this;
    }
    toArray() { return this._arr.slice(); }
    makeBasis() { return this; }
  }
  class SnapVector3 {
    constructor(x, y, z) { this.set(x || 0, y || 0, z || 0); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class SnapQuaternion {
    constructor() { this.set(0, 0, 0, 1); }
    set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
    identity() { return this.set(0, 0, 0, 1); }
    copy(q) { return this.set(q.x, q.y, q.z, q.w); }
  }
  const snapTHREE = {
    Matrix4: SnapMatrix4,
    Vector3: SnapVector3,
    Quaternion: SnapQuaternion,
    BoxGeometry: BoxGeometry,
    MeshStandardMaterial: MeshStandardMaterial,
    Mesh: Mesh,
  };
  ok("exportSnapshot 関数がある", boardsSrc.indexOf("function exportSnapshot") >= 0 && boardsSrc.indexOf('kind: "shelfBoard"') >= 0);
  ok("壁板を export しない", !/function exportSnapshot[\s\S]{0,1200}window\.panels/.test(boardsSrc));

  const j4 = bay(sb, 400, 200, 200);
  sb.window.THREE = snapTHREE;
  sb.window.shelves = [{
    j4: j4,
    thicknessMm: 6,
    material: "足場板",
    mesh: fakeMesh(417.1, 6, 198.8, 218.3, 200, 109.15, [0.83, 0.65, 0.45]),
    cellKey: "",
  }];
  sb.window.panels = [{ mesh: fakeMesh(388, 6, 1, 0, 100, 0, [1, 0, 0]) }];
  const groups = sb.window.v3ShelfProduct.exportSnapshot();
  ok("snapshot は shelfBoard 1件", groups && groups.length === 1 && groups[0].kind === "shelfBoard" && groups[0].count === 1,
    JSON.stringify(groups && groups.map(function (g) { return g.kind + ":" + g.count; })));
  ok("snapshot 寸法は CAD メッシュ実寸", groups && near(groups[0].matrices[0], 417.1) && near(groups[0].matrices[5], 6) && near(groups[0].matrices[10], 198.8),
    groups ? [groups[0].matrices[0], groups[0].matrices[5], groups[0].matrices[10]].join(",") : "null");
  ok("snapshot 位置はメッシュ位置", groups && near(groups[0].matrices[12], 218.3) && near(groups[0].matrices[13], 200) && near(groups[0].matrices[14], 109.15));
  ok("snapshot 色は材質色", groups && near(groups[0].colors[0], 0.83, 1e-3) && near(groups[0].colors[1], 0.65, 1e-3));
  ok("壁板は snapshot に混ざらない", groups && groups.every(function (g) { return g.kind === "shelfBoard"; }));
}

{
  const skuMatch = estSrc.match(/const shelfKey = `shelfBoard_\$\{width\}x\$\{depth\}`/);
  ok("見積キー形式維持", !!skuMatch);
  ok("getShelfSize は CAD dx/dz", /function getShelfSize\(j4\) \{[\s\S]*?getBeamLength\(aIdx, bIdx\)/.test(estSrc));
  ok("getBeamLength は lengthMm 優先", /if \(beam && beam\.lengthMm\) \{\s*return beam\.lengthMm;/.test(estSrc) || estSrc.indexOf("if (beam && beam.lengthMm)") >= 0);
}

console.log("");
console.log("passed=" + passed + " failed=" + failed.length);
if (failed.length) {
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
