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
  return Math.abs(Number(a) - Number(b)) <= (eps == null ? 1e-6 : eps);
}

function load(file, sandbox) {
  vm.runInNewContext(
    fs.readFileSync(path.join(root, file), "utf8"),
    sandbox,
    { filename: file }
  );
}

const indexSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");
const measSrc = fs.readFileSync(path.join(root, "js/ui/v3-measure.js"), "utf8");
const cadOpsSrc = fs.readFileSync(path.join(root, "js/ui/v3-cad-ops.js"), "utf8");
const prodSrc = fs.readFileSync(path.join(root, "js/app/measure-product.js"), "utf8");
const rodSrc = fs.readFileSync(path.join(root, "js/app/v3-pushrod.js"), "utf8");
const captureSrc = fs.readFileSync(path.join(root, "js/app/drawing-capture.js"), "utf8");
const sheetSrc = fs.readFileSync(path.join(root, "js/app/drawing-sheet.js"), "utf8");
const drawSrc = fs.readFileSync(path.join(root, "js/app/drawing.js"), "utf8");
const delSrc = fs.readFileSync(path.join(root, "js/ui/v3-rack-delete.js"), "utf8");

ok("測定キャッシュ meas2", indexSrc.indexOf("v3-measure.js?v=20261204-v321") >= 0 && indexSrc.indexOf("measure-product.js?v=20261204-v321") >= 0);
ok("cad-ops / capture / pushrod キャッシュ", indexSrc.indexOf("v3-cad-ops.js?v=20261203-dbl2") >= 0 && indexSrc.indexOf("drawing-capture.js?v=20261204-v321") >= 0 && indexSrc.indexOf("v3-pushrod.js?v=20261204-v321") >= 0);
ok("測定は keepPushrod で拾う", measSrc.indexOf("keepPushrod: true") >= 0);
ok("削除 pick は keepPushrod しない", delSrc.indexOf("keepPushrod") < 0 && delSrc.indexOf("includeLeg: true") >= 0);
ok("classifyMesh の kind は joint のまま", rodSrc.indexOf('kind: "joint"') >= 0 && rodSrc.indexOf("fromPushrod: true") >= 0 && rodSrc.indexOf('kind: "pushrod"') < 0);
ok("ASSEMBLY を変えない", rodSrc.indexOf("S: { min: 90, max: 120 }") >= 0 && rodSrc.indexOf("L: { min: 120, max: 150 }") >= 0);
ok("rangeOf を再利用する", prodSrc.indexOf("window.v3Pushrod.rangeOf") >= 0);
ok("別の寸法定義を作らない", prodSrc.indexOf("padMin = topDatum + range.min") >= 0);
ok("範囲表示は全角チルダ", measSrc.indexOf(" ～ ") >= 0 && prodSrc.indexOf(" ～ ") >= 0);
ok("図面 extras に measures", captureSrc.indexOf("measures:") >= 0);
ok("図面 payload が measures を受ける", drawSrc.indexOf("measures: Array.isArray(payload.measures)") >= 0);
ok("図面寸法パネルに保存済み寸法", sheetSrc.indexOf("payload.measures") >= 0);
ok("TopCap 復帰で orphan を落とす", measSrc.indexOf("pruneOrphanPushrodDims") >= 0 && rodSrc.indexOf("onPushrodChanged") >= 0);
ok("handoff キーを変えない", drawSrc.indexOf("__cr_drawing_handoff") >= 0 || fs.readFileSync(path.join(root, "js/app/drawing-handoff.js"), "utf8").indexOf("__cr_drawing_handoff") >= 0);

const sandbox = {
  console: console,
  window: {},
  document: {
    getElementById: function () { return null; },
    addEventListener: function () {},
    createElement: function () {
      return {
        style: {},
        dataset: {},
        appendChild: function () {},
        addEventListener: function () {},
        querySelector: function () { return null; },
        querySelectorAll: function () { return []; },
        setAttribute: function () {},
      };
    },
    body: { nodeType: 1, appendChild: function () {} },
  },
  Date: Date,
  Math: Math,
  Number: Number,
  String: String,
  Array: Array,
  Object: Object,
  Set: Set,
  JSON: JSON,
  requestAnimationFrame: function () { return 0; },
};
sandbox.window = sandbox;
sandbox.global = sandbox;
sandbox.self = sandbox;
sandbox.addEventListener = function () {};
sandbox.BEAM_LENGTH_OPTIONS = [25, 50, 100, 150, 200, 300, 400, 500, 600, 800];
sandbox.POLE_LENGTH_OPTIONS = [50, 100, 200, 300, 400, 500, 600, 800];
sandbox.connectorRadius = 6.5;
sandbox.jointRadius = 10;
sandbox.LEG_TOTAL_HEIGHT = 12.9;
sandbox.LEG_BASE_R = 12.5;
sandbox.scene = null;
sandbox.THREE = null;
sandbox.v3WorkspaceUi = { getOpenPopupId: function () { return null; } };
sandbox.v3UserAxes = {
  info: function (axis) {
    const map = { x: { user: "X", css: "#888", color: 0x888888, meaning: "幅" }, y: { user: "Z", css: "#888", color: 0x888888, meaning: "高さ" }, z: { user: "Y", css: "#888", color: 0x888888, meaning: "奥行" } };
    return map[axis] || map[String(axis).toLowerCase()];
  },
  userOfThree: function (t) { return t === "x" ? "X" : (t === "y" ? "Z" : "Y"); },
  threeOfUser: function (u) { return u === "X" ? "x" : (u === "Z" ? "y" : "z"); },
  labelOfThree: function (t) { return sandbox.v3UserAxes.userOfThree(t); },
};

load("js/utils/common.js", sandbox);
load("js/app/dimension-utils.js", sandbox);
load("js/app/v3-leveling-foot.js", sandbox);
load("js/app/v3-pushrod.js", sandbox);
load("js/app/measure-product.js", sandbox);
load("js/ui/v3-cad-ops.js", sandbox);
load("js/ui/v3-measure.js", sandbox);
load("js/ui/v3-rack-delete.js", sandbox);

const m = sandbox.v3Measure;
const p = sandbox.v3MeasureProduct;
const R = sandbox.v3Pushrod;
const ops = sandbox.v3CadOps;
ok("API", !!(m && p && R && ops && typeof m.makeDim === "function"));

function resetPole200(opts) {
  opts = opts || {};
  sandbox.joints = [
    { id: "j0", x: 0, y: 0, z: 0, rackId: "r1" },
    { id: "j1", x: 0, y: 218, z: 0, rackId: "r1", pushrodType: opts.type || "S" },
  ];
  sandbox.poles = [{ id: "p0", a: 0, b: 1, lengthMm: 200, mesh: { visible: true } }];
  sandbox.beams = [];
  sandbox.jointMeshes = sandbox.joints.map(function () { return { visible: true }; });
  sandbox.legs = [{
    id: "leg0",
    jointIndex: 0,
    mesh: {
      visible: true,
      position: { x: 0, y: -22 + 12.9 / 2, z: 0 },
      userData: { type: "leg", jointIndex: 0 },
    },
  }];
  sandbox.getLegMeshBounds = function (leg) {
    const pos = leg.mesh.position;
    const half = 12.9 / 2;
    return {
      minX: pos.x - 12.5, maxX: pos.x + 12.5,
      minY: pos.y - half, maxY: pos.y + half,
      minZ: pos.z - 12.5, maxZ: pos.z + 12.5,
      cx: pos.x, cy: pos.y, cz: pos.z,
    };
  };
  sandbox.resolveLegJointIndex = function (leg) { return leg.jointIndex; };
  sandbox.v3ProductDraw = {
    isEnabled: function () { return true; },
    displayJoint: function (i) { return sandbox.joints[i]; },
  };
  if (p && typeof p.invalidateGraph === "function") p.invalidateGraph();
}

resetPole200({ type: "S" });
const legRef = { kind: "leg", index: 0, id: "leg0" };
const jbRef = { kind: "joint", index: 1, id: "j1" };
const rodRef = { kind: "pushrod", index: 1, id: "j1", pushrodType: "S" };

const dimJb = m.makeDim("外々", "y", legRef, jbRef);
ok("LEG→JB は 249.1", dimJb && !dimJb.invalid && near(dimJb.mm, 249.1), String(dimJb && dimJb.mm));

const dimS = m.makeDim("外々", "y", legRef, rodRef);
ok("LEG→Pushrod S 最短 308.0", dimS && !dimS.invalid && near(dimS.mmMin, 308) && near(dimS.mm, 308), String(dimS && dimS.mmMin));
ok("LEG→Pushrod S 最長 338.0", dimS && near(dimS.mmMax, 338), String(dimS && dimS.mmMax));
ok("ラベル 308.0 ～ 338.0 mm", m.measureMmText(dimS, dimS.mm) === "308.0 ～ 338.0 mm", m.measureMmText(dimS, dimS.mm));
ok("基準面は床接地→パッド上端", dimS.startFace && dimS.startFace.plane.indexOf("床接地") >= 0 && dimS.endFace && dimS.endFace.member === "Pushrod S" && dimS.endFace.plane === "パッド上端");

const dimSrev = m.makeDim("外々", "y", rodRef, legRef);
ok("逆順も 308〜338", dimSrev && near(dimSrev.mmMin, 308) && near(dimSrev.mmMax, 338));
ok("逆順でも始点は LEG", dimSrev.startFace && dimSrev.startFace.member === "LEG");

resetPole200({ type: "L" });
const rodL = { kind: "pushrod", index: 1, id: "j1", pushrodType: "L" };
const dimL = m.makeDim("外々", "y", legRef, rodL);
ok("LEG→Pushrod L 338.0〜368.0", dimL && near(dimL.mmMin, 338) && near(dimL.mmMax, 368), String(dimL && dimL.mmMin) + ".." + String(dimL && dimL.mmMax));
ok("L ラベル", m.measureMmText(dimL, dimL.mm) === "338.0 ～ 368.0 mm");

const c2cFail = m.makeDim("芯々", "y", legRef, rodL);
ok("芯々は定義しない", c2cFail && c2cFail.invalid);
const innerFail = m.makeDim("内々", "y", legRef, rodL);
ok("内々は定義しない", innerFail && innerFail.invalid);

const padMesh = { userData: { v3Pushrod: true, jointIndex: 1 }, visible: true, parent: null };
const jbMesh = sandbox.jointMeshes[1];
const asRod = ops.pickFromHits(
  [{ object: padMesh, distance: 40, point: { y: 286 } }],
  sandbox.beams, sandbox.poles, sandbox.jointMeshes, [], [], sandbox.legs,
  { includeLeg: true, keepPushrod: true }
);
ok("測定ピックは Pushrod", asRod && asRod.kind === "pushrod" && asRod.index === 1 && asRod.fromPushrod);

const asJoint = ops.pickFromHits(
  [{ object: padMesh, distance: 40, point: { y: 286 } }],
  sandbox.beams, sandbox.poles, sandbox.jointMeshes, [], [], sandbox.legs,
  { includeLeg: true }
);
ok("削除ピックは所属 JB", asJoint && asJoint.kind === "joint" && asJoint.fromPushrod && asJoint.index === 1);

const jbHit = ops.pickFromHits(
  [{ object: jbMesh, distance: 40, point: { y: 218 } }],
  sandbox.beams, sandbox.poles, sandbox.jointMeshes, [], [], sandbox.legs,
  { includeLeg: true, keepPushrod: true }
);
ok("JBクリックは JB のまま", jbHit && jbHit.kind === "joint" && !jbHit.fromPushrod);

const capRod = m.captureRef(asRod);
ok("captureRef が Pushrod", capRod && capRod.kind === "pushrod");
const capJb = m.captureRef({ kind: "joint", index: 1 });
ok("JB 捕捉は joint", capJb && capJb.kind === "joint");

ok("削除は Pushrod kind でもラック解決", sandbox.v3RackDelete.jointIndexFromPick(asRod) === 1);
ok("削除は JB kind でもラック解決", sandbox.v3RackDelete.jointIndexFromPick(asJoint) === 1);

sandbox.legs[0].footKind = "leveling";
sandbox.legs[0].footBCount = 2;
sandbox.v3LevelingFoot.applyFields(sandbox.legs[0], sandbox.legs[0]);
if (p && typeof p.invalidateGraph === "function") p.invalidateGraph();
const contact = sandbox.v3LevelingFoot.contactFromJbCenterMm(sandbox.legs[0]);
const dimFoot = m.makeDim("外々", "y", legRef, rodL);
ok("レベリングは選択脚の接地面", dimFoot && !dimFoot.invalid && near(dimFoot.mmMin, 338 + (contact - 22)), String(dimFoot && dimFoot.mmMin) + " contact=" + contact);
ok("共通床面 368 と混同しない", dimFoot && !near(dimFoot.mmMin, 338));

resetPole200({ type: "S" });
const snap = {
  measures: [{
    id: "dim-old",
    kind: "外々",
    threeAxis: "y",
    userAxis: "Z",
    refA: { kind: "leg", index: 0, id: "leg0" },
    refB: { kind: "pushrod", index: 1, id: "j1" },
    visible: true,
  }],
  measureUi: { globalVisible: true, rackVisible: {} },
};
m.loadFromSnapshot(snap);
let listed = m.list().filter(function (d) { return d.saved; });
ok("保存再読込で範囲を復元", listed.length === 1 && near(listed[0].mmMin, 308) && near(listed[0].mmMax, 338));

sandbox.joints[1].pushrodType = "L";
m.onPushrodChanged(1);
listed = m.list().filter(function (d) { return d.saved; });
ok("S/L 切替で 338〜368 に更新", listed.length === 1 && near(listed[0].mmMin, 338) && near(listed[0].mmMax, 368), String(listed[0] && listed[0].mmMin));

R.applyFields(sandbox.joints[1], { pushrodType: null });
m.onPushrodChanged(1);
listed = m.list().filter(function (d) { return d.saved; });
ok("TopCap 復帰で Pushrod 寸法を残さない", listed.length === 0, String(listed.length));

resetPole200({ type: "S" });
const oldSingle = {
  measures: [{
    id: "dim-legacy",
    kind: "外々",
    threeAxis: "y",
    userAxis: "Z",
    refA: { kind: "leg", index: 0, id: "leg0" },
    refB: { kind: "joint", index: 1, id: "j1" },
    visible: true,
  }],
};
m.loadFromSnapshot(oldSingle);
listed = m.list().filter(function (d) { return d.saved; });
ok("既存単一寸法は JB 249.1 のまま", listed.length === 1 && near(listed[0].mm, 249.1) && !listed[0].ranging, String(listed[0] && listed[0].mm));

sandbox.joints = [
  { id: "a0", x: 0, y: 0, z: 0, rackId: "r1" },
  { id: "a1", x: 0, y: 218, z: 0, rackId: "r1", pushrodType: "S" },
  { id: "b0", x: 200, y: 0, z: 0, rackId: "r1" },
  { id: "b1", x: 200, y: 436, z: 0, rackId: "r1", pushrodType: "S" },
];
sandbox.poles = [
  { id: "pa", a: 0, b: 1, lengthMm: 200 },
  { id: "pb0", a: 2, b: 3, lengthMm: 400 },
];
sandbox.beams = [{ id: "bx", a: 0, b: 2, lengthMm: 200 }];
sandbox.legs = [
  { id: "la", jointIndex: 0, mesh: { visible: true, position: { x: 0, y: -15.55, z: 0 }, userData: { type: "leg", jointIndex: 0 } } },
  { id: "lb", jointIndex: 2, mesh: { visible: true, position: { x: 200, y: -15.55, z: 0 }, userData: { type: "leg", jointIndex: 2 } } },
];
sandbox.jointMeshes = sandbox.joints.map(function () { return { visible: true }; });
if (p && typeof p.invalidateGraph === "function") p.invalidateGraph();
const two = m.makeDim("外々", "y", { kind: "pushrod", index: 1, id: "a1" }, { kind: "pushrod", index: 3, id: "b1" });
const liveLow = m.resolveRef({ kind: "pushrod", index: 1, id: "a1" });
const liveHigh = m.resolveRef({ kind: "pushrod", index: 3, id: "b1" });
const extLow = p.productExtent(liveLow, "y");
const extHigh = p.productExtent(liveHigh, "y");
const span = p.rangeOuter(extLow, extHigh);
ok("異高 Pushrod は単純+30しない", two && !two.invalid && span && !near(two.mmMax - two.mmMin, 30), String(two && two.mmMin) + ".." + String(two && two.mmMax));
ok("異高 Pushrod は各可動端から算出", two && span && near(two.mmMin, span.distMin) && near(two.mmMax, span.distMax)
  && near(two.mmMin, extHigh.padMin - extLow.padMax) && near(two.mmMax, extHigh.padMax - extLow.padMin),
  String(two && two.mmMin) + ".." + String(two && two.mmMax));

const extras = (function () {
  if (!m.list) return [];
  return m.list();
})();
ok("list は範囲フィールドを持つ", extras.some(function (d) { return d.ranging && Number.isFinite(d.mmMin); }) || two.ranging);

console.log("");
console.log("passed=" + passed + " failed=" + failed.length);
if (failed.length) {
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
