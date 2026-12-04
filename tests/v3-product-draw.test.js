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
const poolSrc = fs.readFileSync(path.join(root, "js/core/v3-instance-pool.js"), "utf8");
const drawSrc = fs.readFileSync(path.join(root, "js/app/v3-product-draw.js"), "utf8");
const prodSrc = fs.readFileSync(path.join(root, "js/app/measure-product.js"), "utf8");
const estSrc = fs.readFileSync(path.join(root, "js/features/estimate.js"), "utf8");
const dimSrc = fs.readFileSync(path.join(root, "js/app/dimension-utils.js"), "utf8");
const autoSrc = fs.readFileSync(path.join(root, "js/features/autolayout.js"), "utf8");
const connSrc = fs.readFileSync(path.join(root, "js/parts/connectors.js"), "utf8");

ok("product-draw を index が読む", indexSrc.indexOf("js/app/v3-product-draw.js?v=20261204-v321") >= 0);
ok("構造物モジュールを読む", indexSrc.indexOf("js/app/v3-structures.js?v=20261204-v321") >= 0);
ok("通常ONでクエリ不要", drawSrc.indexOf("localStorage は参照しない") >= 0 && drawSrc.indexOf("return true;") >= 0);
ok("localStorage 有効化に依存しない", drawSrc.indexOf("crsProductDraw") < 0);
ok("混在CADは位置関係未保証と明示", drawSrc.indexOf("構造物との正確な位置関係は検証できません") >= 0);
ok("本番トグルボタンは出さない", indexSrc.indexOf("製品実寸描画") < 0 || drawSrc.indexOf("v3-product-draw-badge") >= 0);
ok("CAD joints を書き換えない", drawSrc.indexOf("joints[") < 0 || drawSrc.indexOf("window.joints") >= 0);
ok("一様倍率を使わない", drawSrc.indexOf("uniformScale") < 0 && prodSrc.indexOf("0.91") < 0);
ok("棚板は実寸Boxを再乗算しない", drawSrc.indexOf("製品AABBを scale に乗せて寸法を壊さない") >= 0 && drawSrc.indexOf("mesh.scale.set(sx, mesh.scale.y || 12, sz)") < 0);
ok("export 二重φ13を避ける", poolSrc.indexOf("productPreviewApplied") >= 0);
ok("export はラップ後の sync を使う", /function exportSnapshot\(\) \{\s*if \(typeof pool\.sync === "function"\) pool\.sync\(true\)/.test(poolSrc));
ok("dimension-utils 18.35 を変えない", /JOINT_BALL_DIAMETER\s*=\s*18\.35/.test(dimSrc));
ok("estimate 18.3 を変えない", /const JB = 18\.3/.test(estSrc));
ok("autolayout SKU 間隔を変えない", autoSrc.indexOf("widthLens.forEach") >= 0 || autoSrc.indexOf("poleStagePitchMm") >= 0);
ok("connectors を変えない", connSrc.indexOf("function syncDesignLengthFromJoints") >= 0);
ok("視覚パイプは取付面 √(R²−r²)", drawSrc.indexOf("d = √(R² − r²)") >= 0 && drawSrc.indexOf("visualPipeLength") >= 0);
ok("視覚は有効長テーブルを書き換えない", /400:\s*418\.3/.test(dimSrc) && /800:\s*855\.1/.test(dimSrc));
ok("キャップは球冠 SphereGeometry", drawSrc.indexOf("new THREE.SphereGeometry(rShell") >= 0);
ok("キャップは InstancedMesh", drawSrc.indexOf("InstancedMesh") >= 0 && drawSrc.indexOf("exportCapSnapshot") >= 0);
ok("円柱キャップを使わない", drawSrc.indexOf("CylinderGeometry") < 0);
ok("青みキャップ色を使わない", drawSrc.indexOf("0x1f2937") < 0);
ok("SideCap/TopCap 寸法定数は残す", /const SIDECAP\s*=\s*2\.1/.test(drawSrc) && /const TOPCAP_H\s*=\s*2\.2/.test(drawSrc));
ok("視覚配置は SIDECAP を足さない", drawSrc.indexOf("JB_HORZ_R + SIDECAP") < 0);
ok("図面スナップにキャップを含める", fs.readFileSync(path.join(root, "js/app/drawing-capture.js"), "utf8").indexOf("exportCapSnapshot") >= 0);
ok("図面プレビューが球冠を描く", fs.readFileSync(path.join(root, "js/app/drawing-preview.js"), "utf8").indexOf("capShell") >= 0);

const sandbox = {
  console: console,
  window: {},
  document: {
    getElementById: function () { return null; },
    addEventListener: function () {},
    createElement: function () {
      return { style: {}, appendChild: function () {}, addEventListener: function () {}, setAttribute: function () {} };
    },
    body: { nodeType: 1, appendChild: function () {} },
  },
  location: { search: "" },
  localStorage: { getItem: function () { return "0"; }, setItem: function () {} },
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
load("js/utils/common.js", sandbox);
load("js/app/dimension-utils.js", sandbox);
load("js/ui/v3-user-axes.js", sandbox);
load("js/app/measure-product.js", sandbox);
load("js/app/v3-product-draw.js", sandbox);

const p = sandbox.v3MeasureProduct;
const d = sandbox.v3ProductDraw;
ok("API", !!(p && d && typeof d.inspectMeshes === "function" && typeof p.getJointWorld === "function"));
ok("通常URLで製品実寸描画 ON", d.isEnabled() === true);
sandbox.localStorage.getItem = function () { return "0"; };
ok("旧 localStorage が残っても ON", d.isEnabled() === true);
sandbox.location.search = "?foo=1";
ok("無関係クエリでも ON", d.isEnabled() === true);
sandbox.location.search = "?productDraw=0";
ok("検証用 productDraw=0 は OFF", d.isEnabled() === false);
sandbox.location.search = "";
sandbox.__V3_PRODUCT_DRAW__ = false;
ok("内部フラグ false は OFF", d.isEnabled() === false);
delete sandbox.__V3_PRODUCT_DRAW__;
ok("フラグ削除後は再び ON", d.isEnabled() === true);

function beam(id, a, b, len) {
  return { id: id, a: a, b: b, lengthMm: len };
}
function pole(id, a, b, len) {
  return { id: id, a: a, b: b, lengthMm: len };
}

function twoSpan(skus) {
  if (typeof p.clearPins === "function") p.clearPins();
  const list = skus.slice();
  const js = [{ id: "a0", x: 0, y: 0, z: 0 }];
  const bs = [];
  let x = 0;
  for (let i = 0; i < list.length; i++) {
    x += list[i];
    js.push({ id: "a" + (i + 1), x: x, y: 0, z: 0 });
    bs.push(beam("fx" + i, i, i + 1, list[i]));
  }
  const n = list.length + 1;
  const z0 = js.length;
  for (let i = 0; i < n; i++) {
    js.push({ id: "b" + i, x: js[i].x, y: 0, z: 400 });
  }
  for (let i = 0; i < list.length; i++) {
    bs.push(beam("bx" + i, z0 + i, z0 + i + 1, list[i]));
  }
  for (let i = 0; i < n; i++) {
    bs.push(beam("z" + i, i, z0 + i, 400));
  }
  sandbox.joints = js;
  sandbox.beams = bs;
  sandbox.poles = [];
  sandbox.legs = [];
  p.invalidateGraph();
}

function endBeamsOf(skus) {
  const n = skus.length + 1;
  const zStart = sandbox.beams.length - n;
  return {
    a: sandbox.beams[zStart],
    b: sandbox.beams[zStart + n - 1],
    ia: zStart,
    ib: zStart + n - 1,
  };
}

function outerXOfEnds(skus) {
  twoSpan(skus);
  const ends = endBeamsOf(skus);
  const ca = p.cylinderOf(ends.a, "beam");
  const cb = p.cylinderOf(ends.b, "beam");
  const ba = p.aabbOfCylinder(ca);
  const bb = p.aabbOfCylinder(cb);
  return d.unionAxis([{ box: ba }, { box: bb }], "X");
}

function expectOuter(name, skus, mm) {
  const got = outerXOfEnds(skus);
  const series = p.seriesBeam(skus);
  ok(name + " 描画外々 " + mm, near(got, mm), String(got));
  ok(name + " は seriesBeam.outer と一致", near(got, series.outer), String(got) + " vs " + series.outer);
}

expectOuter("600+800+600", [600, 800, 600], 2196.4);
expectOuter("400+400", [400, 400], 886.2);
expectOuter("400+600+600+400+600+600+400", [400, 600, 600, 400, 600, 600, 400], 3942.8);
expectOuter("400+800+500+400+800+400+800", [400, 800, 500, 400, 800, 400, 800], 4488.9);
expectOuter("400+800", [400, 800], 1323.0);

twoSpan([400, 400]);
const cyl = p.cylinderOf(sandbox.beams[0], "beam");
ok("BEAM400 円柱長は有効長 418.3", cyl && near(cyl.length, 418.3), String(cyl && cyl.length));
ok("円柱半径 6.5（φ13）", cyl && near(cyl.radius, 6.5));
ok("CAD ジョイント間隔は SKU のまま", sandbox.joints[1].x === 400 && sandbox.joints[2].x === 800);

const w0 = p.getJointWorld(0);
const w2 = p.getJointWorld(2);
ok("製品ワールド芯々 873.2", w0 && w2 && near(w2.x - w0.x, 873.2), String(w2 && w0 && (w2.x - w0.x)));
ok("アンカー CAD は一致", w0 && near(w0.x, 0) && near(w0.y, 0) && near(w0.z, 0));

const cadCopy = sandbox.joints.map(function (j) { return { x: j.x, y: j.y, z: j.z }; });
p.getJointWorld(2);
ok("getJointWorld は CAD を書き換えない", cadCopy.every(function (c, i) {
  const j = sandbox.joints[i];
  return j.x === c.x && j.y === c.y && j.z === c.z;
}));

sandbox.joints = sandbox.joints.concat([
  { id: "r0", x: 5000, y: 0, z: 0 },
  { id: "r1", x: 5400, y: 0, z: 0 },
]);
sandbox.beams.push(beam("rack2", sandbox.joints.length - 2, sandbox.joints.length - 1, 400));
p.invalidateGraph();
const a0 = p.getJointWorld(0);
const r0 = p.getJointWorld(sandbox.joints.length - 2);
const r1 = p.getJointWorld(sandbox.joints.length - 1);
ok("独立ラックは CAD 基準点間隔を維持", a0 && r0 && near(r0.x - a0.x, 5000), String(r0 && a0 && (r0.x - a0.x)));
ok("独立ラック内部は製品ピッチ", r0 && r1 && near(r1.x - r0.x, 418.3 + 18.3), String(r0 && r1 && (r1.x - r0.x)));

function heightStack() {
  if (typeof p.clearPins === "function") p.clearPins();
  const ys = [0, 872, 872 + 436, 872 + 436 + 654, 872 + 436 + 654 + 436];
  sandbox.joints = ys.map(function (y, i) {
    return { id: "h" + i, x: 0, y: y, z: 0 };
  });
  sandbox.joints.push({ id: "hTopB", x: 0, y: ys[4], z: 400 });
  sandbox.poles = [
    pole("hp0", 0, 1, 800),
    pole("hp1", 1, 2, 400),
    pole("hp2", 2, 3, 600),
    pole("hp3", 3, 4, 400),
  ];
  sandbox.beams = [beam("hb", 4, 5, 400)];
  sandbox.legs = [{ id: "leg0", jointIndex: 0 }];
  sandbox.resolveLegJointIndex = function (leg) { return leg.jointIndex; };
  p.invalidateGraph();
}

heightStack();
const topW = p.getJointWorld(4);
const botW = p.getJointWorld(0);
ok("高さスタックは確定", !!(topW && botW && p.getDrawStatus().ok));
const floor = botW.y - 22.0;
const beamTop = topW.y + 6.5;
const jbTop = topW.y + 9.1;
const capTop = jbTop + 2.2;
ok("床〜BEAM上面 2428.9", near(beamTop - floor, 2428.9), String(beamTop - floor));
ok("床〜JB上端 2431.5", near(jbTop - floor, 2431.5), String(jbTop - floor));
ok("床〜TopCap頂点 2433.7", near(capTop - floor, 2433.7), String(capTop - floor));

const poleCyl = p.cylinderOf(sandbox.poles[0], "pole");
ok("POLE800 円柱長は有効長 855.1", poleCyl && near(poleCyl.length, 855.1), String(poleCyl && poleCyl.length));
ok("POLE 半径も φ13", poleCyl && near(poleCyl.radius, 6.5));

const jbBox = p.jointMeshBox(4);
ok("最上段JBは SideCap を含む水平外形", jbBox && near(jbBox.maxX - jbBox.minX, 18.3 + 2.1 + 2.1), String(jbBox && (jbBox.maxX - jbBox.minX)));
ok("JB 垂直全高 18.2 + TopCap 2.2", jbBox && near(jbBox.maxY - jbBox.minY, 18.2 + 2.2), String(jbBox && (jbBox.maxY - jbBox.minY)));

const status = p.getDrawStatus();
ok("通常フレームは描画可能", status && status.ok);

sandbox.joints = [
  { id: "c0", x: 0, y: 0, z: 0 },
  { id: "c1", x: 400, y: 0, z: 0 },
  { id: "c2", x: 800, y: 0, z: 0 },
  { id: "c3", x: 0, y: 0, z: 400 },
  { id: "c4", x: 800, y: 0, z: 400 },
];
sandbox.beams = [
  beam("f0", 0, 1, 400),
  beam("f1", 1, 2, 400),
  beam("back", 3, 4, 800),
  beam("z0", 0, 3, 400),
  beam("z1", 2, 4, 400),
];
sandbox.poles = [];
p.invalidateGraph();
const loop = p.getDrawStatus();
ok("400+400 vs 800 は描画可能", loop && loop.ok, JSON.stringify(loop && { residual: loop.residualX, ok: loop.ok }));
ok("その残差は 0.2", near(loop.residualX, 0.2), String(loop && loop.residualX));
const loopW = p.getJointWorld(2);
ok("閉ループ座標は 400+400 経路", loopW && near(loopW.x, 873.2), String(loopW && loopW.x));

sandbox.joints = [
  { id: "q0", x: 0, y: 0, z: 0 },
  { id: "q1", x: 0, y: 436, z: 0 },
  { id: "q2", x: 0, y: 872, z: 0 },
  { id: "q3", x: 400, y: 0, z: 0 },
  { id: "q4", x: 400, y: 872, z: 0 },
];
sandbox.beams = [beam("bot", 0, 3, 400), beam("top", 2, 4, 400)];
sandbox.poles = [pole("long", 3, 4, 800), pole("s0", 0, 1, 400), pole("s1", 1, 2, 400)];
p.invalidateGraph();
const poleStatus = p.getDrawStatus();
ok("POLE800 vs 400+400 は描画しない", poleStatus && poleStatus.ok === false);
ok("未確定ジョイントのワールドは null", p.getJointWorld(0) == null);

const gizmoSrc = fs.readFileSync(path.join(root, "js/ui/v3-move-gizmo.js"), "utf8");
const measureSrc = fs.readFileSync(path.join(root, "js/ui/v3-measure.js"), "utf8");
ok("ギズモは製品ワールドを参照", gizmoSrc.indexOf("v3ProductDraw") >= 0);
ok("測定オーバーレイも製品ワールド", measureSrc.indexOf("displayJoint") >= 0);
ok("回転は CAD ピボットのまま", fs.readFileSync(path.join(root, "main.js"), "utf8").indexOf("rotateActiveCluster90") >= 0);
ok("プレビュー視覚API", typeof d.previewVisual === "function");

twoSpan([400, 400]);
const cadBefore = sandbox.joints.map(function (j) { return { x: j.x, y: j.y, z: j.z }; });
const visExist = d.previewVisual({
  fromIndex: 1,
  cadFrom: sandbox.joints[1],
  cadTo: sandbox.joints[2],
  toIndex: 2,
  kind: "beam",
  sku: 400,
});
const pwMid = p.getJointWorld(1);
const pwEnd = p.getJointWorld(2);
ok("既存JBプレビュー始点は製品ワールド", visExist && pwMid && near(visExist.from.x, pwMid.x) && near(visExist.from.y, pwMid.y) && near(visExist.from.z, pwMid.z));
ok("既存JBプレビュー終点は製品ワールド", visExist && pwEnd && near(visExist.to.x, pwEnd.x) && near(visExist.to.y, pwEnd.y) && near(visExist.to.z, pwEnd.z));
const beamMount = d.mountFaceFromCenter("beam");
ok("BEAM取付面は球面とφ13の交円", near(beamMount, Math.sqrt(9.15 * 9.15 - 6.5 * 6.5)), String(beamMount));
ok("既存JBプレビュー円柱は取付面間", visExist && near(visExist.pipeLen, d.visualPipeLength("beam", visExist.to.x - visExist.from.x)), String(visExist && visExist.pipeLen));
ok("既存JBプレビュー端面は取付面", visExist && near(visExist.pipeA.x, visExist.from.x + beamMount), String(visExist && visExist.pipeA && visExist.pipeA.x));
ok("プレビューは CAD を書き換えない", cadBefore.every(function (c, i) {
  const j = sandbox.joints[i];
  return j.x === c.x && j.y === c.y && j.z === c.z;
}));

const visNew = d.previewVisual({
  fromIndex: 2,
  cadFrom: sandbox.joints[2],
  cadTo: { x: sandbox.joints[2].x + 400, y: 0, z: 0 },
  toIndex: -1,
  kind: "beam",
  sku: 400,
});
ok("新規BEAMプレビュー始点は接続JB", visNew && pwEnd && near(visNew.from.x, pwEnd.x));
ok("新規BEAMプレビューは製品ピッチ", visNew && near(visNew.to.x - visNew.from.x, 418.3 + 18.3), String(visNew && (visNew.to.x - visNew.from.x)));
ok("新規BEAM円柱も取付面間", visNew && near(visNew.pipeLen, d.visualPipeLength("beam", visNew.to.x - visNew.from.x)), String(visNew && visNew.pipeLen));

heightStack();
const visPole = d.previewVisual({
  fromIndex: 0,
  cadFrom: sandbox.joints[0],
  cadTo: sandbox.joints[1],
  toIndex: 1,
  kind: "pole",
  sku: 800,
});
const pw0 = p.getJointWorld(0);
const pw1 = p.getJointWorld(1);
ok("POLEプレビュー始点は製品JB", visPole && pw0 && near(visPole.from.y, pw0.y));
ok("POLEプレビュー終点は製品JB", visPole && pw1 && near(visPole.to.y, pw1.y));
const poleMount = d.mountFaceFromCenter("pole");
ok("POLE取付面は垂直球とφ13の交円", near(poleMount, Math.sqrt(9.1 * 9.1 - 6.5 * 6.5)), String(poleMount));
ok("POLEプレビュー円柱は取付面間", visPole && near(visPole.pipeLen, d.visualPipeLength("pole", visPole.to.y - visPole.from.y)), String(visPole && visPole.pipeLen));
ok("測定円柱長は有効長のまま", near(p.cylinderOf(sandbox.poles[0], "pole").length, 855.1));

twoSpan([400, 400]);
const stay0 = p.getJointWorld(0);
const stay1 = p.getJointWorld(1);
const stay2 = p.getJointWorld(2);
ok("ピンAPI", typeof p.snapshotPins === "function" && typeof p.loadPins === "function" && typeof p.clearPins === "function");

const negI = sandbox.joints.length;
sandbox.joints.push({ id: "negx", x: -400, y: 0, z: 0 });
sandbox.beams.push(beam("negx", 0, negI, 400));
p.invalidateGraph();
ok("負X追加で既存J0維持", near(p.getJointWorld(0).x, stay0.x) && near(p.getJointWorld(0).y, stay0.y) && near(p.getJointWorld(0).z, stay0.z), String(p.getJointWorld(0) && p.getJointWorld(0).x));
ok("負X追加で既存J1維持", near(p.getJointWorld(1).x, stay1.x));
ok("負X新規は製品ピッチ", near(p.getJointWorld(negI).x, stay0.x - 436.6), String(p.getJointWorld(negI) && p.getJointWorld(negI).x));

const pinsAfterNeg = p.snapshotPins();
const keep0 = p.getJointWorld(0).x;
p.clearPins();
p.loadPins({ productDrawPins: pinsAfterNeg });
ok("保存ピンで負X後の位置を復元", near(p.getJointWorld(0).x, keep0), String(p.getJointWorld(0) && p.getJointWorld(0).x));

sandbox.beams = sandbox.beams.filter(function (b) { return b.id !== "negx"; });
sandbox.joints = sandbox.joints.filter(function (j) { return j.id !== "negx"; });
p.invalidateGraph();
ok("基準点側削除で残存J0維持", near(p.getJointWorld(0).x, stay0.x) && near(p.getJointWorld(1).x, stay1.x));

twoSpan([400, 400]);
p.getJointWorld(0);
const posI = sandbox.joints.length;
sandbox.joints.push({ id: "posx", x: 1200, y: 0, z: 0 });
sandbox.beams.push(beam("posx", 2, posI, 400));
p.invalidateGraph();
ok("正X追加で既存維持", near(p.getJointWorld(0).x, stay0.x) && near(p.getJointWorld(2).x, stay2.x));
ok("正X新規は製品ピッチ", near(p.getJointWorld(posI).x - p.getJointWorld(2).x, 436.6));

twoSpan([400, 400]);
p.getJointWorld(0);
const negzI = sandbox.joints.length;
sandbox.joints.push({ id: "negz", x: 0, y: 0, z: -400 });
sandbox.beams.push(beam("negz", 0, negzI, 400));
p.invalidateGraph();
ok("負Z追加で既存維持", near(p.getJointWorld(0).x, stay0.x) && near(p.getJointWorld(0).z, stay0.z));
ok("負Z新規は製品ピッチ", near(p.getJointWorld(negzI).z, stay0.z - 436.6), String(p.getJointWorld(negzI) && p.getJointWorld(negzI).z));

twoSpan([400, 400]);
p.getJointWorld(0);
const upI = sandbox.joints.length;
sandbox.joints.push({ id: "upy", x: 0, y: 436, z: 0 });
sandbox.poles.push(pole("upy", 0, upI, 400));
p.invalidateGraph();
ok("POLE追加で既存XY維持", near(p.getJointWorld(0).x, stay0.x) && near(p.getJointWorld(0).z, stay0.z));
ok("POLE追加の芯々は製品ピッチ", near(p.getJointWorld(upI).y - p.getJointWorld(0).y, 436.3) || near(p.getJointWorld(upI).y - p.getJointWorld(0).y, p.poleCenterPitch(400)), String(p.getJointWorld(upI) && p.getJointWorld(0) && (p.getJointWorld(upI).y - p.getJointWorld(0).y)));

p.clearPins();
sandbox.joints = [
  { id: "m0", x: 0, y: 0, z: 0 },
  { id: "m1", x: 400, y: 0, z: 0 },
  { id: "m2", x: 800, y: 0, z: 0 },
  { id: "m3", x: 1200, y: 0, z: 0 },
  { id: "m4", x: 600, y: 0, z: 0 },
];
sandbox.beams = [
  beam("m01", 0, 1, 400), beam("m12", 1, 2, 400), beam("m23", 2, 3, 400),
  beam("m04", 0, 4, 600), beam("m43", 4, 3, 600),
];
sandbox.poles = [];
p.invalidateGraph();
const mix = p.getDrawStatus();
ok("400×3 vs 600×2 は描画可能", mix && mix.ok === true, JSON.stringify(mix && { residual: mix.residualX, ok: mix.ok }));
ok("400×3 vs 600×2 残差は 0.2", near(mix.residualX, 0.2), String(mix && mix.residualX));

p.clearPins();
sandbox.joints = [
  { id: "ja0", x: 0, y: 0, z: 0 },
  { id: "ja1", x: 400, y: 0, z: 0 },
  { id: "jb0", x: 800, y: 0, z: 0 },
  { id: "jb1", x: 1200, y: 0, z: 0 },
];
sandbox.beams = [beam("ra", 0, 1, 400), beam("rb", 2, 3, 400)];
sandbox.poles = [];
p.invalidateGraph();
const indA = p.getJointWorld(0).x;
const indB = p.getJointWorld(2).x;
ok("独立ラックは各自ピン", near(indA, 0) && near(indB, 800));
sandbox.beams.push(beam("join", 1, 2, 400));
p.invalidateGraph();
const joinA = p.getJointWorld(0).x;
const joinB = p.getJointWorld(2).x;
const dA = Math.abs(joinA - indA);
const dB = Math.abs(joinB - indB);
ok("結合時は一方の位置を維持", Math.min(dA, dB) <= 1e-6);
ok("他方は製品ピッチ差だけ動く", Math.max(dA, dB) > 1 && Math.abs(Math.max(dA, dB) - 73.2) < 0.05, "dA=" + dA + " dB=" + dB);
sandbox.beams = sandbox.beams.filter(function (b) { return b.id !== "join"; });
p.invalidateGraph();
ok("分離後も結合後のワールドを維持", near(p.getJointWorld(0).x, joinA) && near(p.getJointWorld(2).x, joinB));

p.clearPins();
p.loadPins({});
twoSpan([400, 400]);
ok("pins無し旧データは CAD ピン", near(p.getJointWorld(0).x, 0) && near(p.getJointWorld(1).x, 436.6));

const fileSrc = fs.readFileSync(path.join(root, "js/features/file.js"), "utf8");
ok("保存に productDrawPins", fileSrc.indexOf("productDrawPins") >= 0 && fileSrc.indexOf("loadPins") >= 0);

const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
ok("確定座標は CAD previewTargetPos", mainSrc.indexOf("window.previewTargetPos = { ...targetPos }") >= 0);
ok("プレビュー描画は previewVisual", mainSrc.indexOf("previewVisual") >= 0);
ok("マウス平面は表示JB", mainSrc.indexOf("dispBase.y") >= 0);

console.log("");
console.log("passed=" + passed + " failed=" + failed.length);
if (failed.length) {
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
