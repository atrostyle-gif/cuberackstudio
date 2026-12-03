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
ok("measure-product を読み込む", indexSrc.indexOf("js/app/measure-product.js?v=20261203-v320") >= 0);
ok("v3-measure キャッシュ", indexSrc.indexOf("v3-measure.js?v=20261203-v320") >= 0);
ok("product-draw を読み込む", indexSrc.indexOf("js/app/v3-product-draw.js?v=20261203-v320") >= 0);
ok("dimension-utils の 18.35 を変えない", /JOINT_BALL_DIAMETER\s*=\s*18\.35/.test(
  fs.readFileSync(path.join(root, "js/app/dimension-utils.js"), "utf8")
));
ok("estimate の 18.3 / 2.1 を変えない", /const JB = 18\.3/.test(
  fs.readFileSync(path.join(root, "js/features/estimate.js"), "utf8")
) && /const SC = 2\.1/.test(
  fs.readFileSync(path.join(root, "js/features/estimate.js"), "utf8")
));

const sandbox = {
  console: console,
  window: {},
  document: {
    getElementById: function () { return null; },
    addEventListener: function () {},
    createElement: function () {
      return { style: {}, appendChild: function () {}, addEventListener: function () {}, setAttribute: function () {} };
    },
    body: { nodeType: 1 },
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

load("js/utils/common.js", sandbox);
load("js/app/dimension-utils.js", sandbox);
load("js/ui/v3-user-axes.js", sandbox);
load("js/app/measure-product.js", sandbox);
load("js/ui/v3-measure.js", sandbox);

const m = sandbox.v3Measure;
const p = sandbox.v3MeasureProduct;
ok("測定 API", !!(m && p && typeof m.makeDim === "function"));
ok("寸法測定の初期値は外々", fs.readFileSync(path.join(root, "js/ui/v3-measure.js"), "utf8").indexOf('let kind = "外々"') >= 0);
ok("測定開始で芯々へ戻さない", fs.readFileSync(path.join(root, "js/ui/v3-measure.js"), "utf8").indexOf("kind = \"芯々\"") < 0);
ok("測定定数 18.3 / 2.1", p.MEASURE_JB_HORZ === 18.3 && p.MEASURE_SIDECAP === 2.1);

const s400 = p.seriesBeam([400, 400]);
ok("400+400 芯々 873.2", s400 && near(s400.c2c, 873.2));
ok("400+400 内々 860.2", s400 && near(s400.inner, 860.2));
ok("400+400 外々 886.2", s400 && near(s400.outer, 886.2));
ok("400+400 JB内々 854.9", s400 && near(s400.jbInner, 854.9));
ok("400+400 JB外々 891.5", s400 && near(s400.jbOuter, 891.5));
ok("600+800+600 外々 2196.4", near(p.seriesBeam([600, 800, 600]).outer, 2196.4));
ok("400+600×4+400×2 外々 3942.8", near(p.seriesBeam([400, 600, 600, 400, 600, 600, 400]).outer, 3942.8));
ok("400+800+500+400+800+400+800 外々 4488.9", near(p.seriesBeam([400, 800, 500, 400, 800, 400, 800]).outer, 4488.9));
ok("400+800 外々 1323.0", near(p.seriesBeam([400, 800]).outer, 1323.0));

function beam(id, a, b, len) {
  return { id: id, a: a, b: b, lengthMm: len };
}
function pole(id, a, b, len) {
  return { id: id, a: a, b: b, lengthMm: len };
}

function twoSpan400() {
  sandbox.joints = [
    { id: "j0", x: 0, y: 0, z: 0 },
    { id: "j1", x: 400, y: 0, z: 0 },
    { id: "j2", x: 800, y: 0, z: 0 },
    { id: "j3", x: 0, y: 0, z: 400 },
    { id: "j4", x: 400, y: 0, z: 400 },
    { id: "j5", x: 800, y: 0, z: 400 },
  ];
  sandbox.beams = [
    beam("bx0", 0, 1, 400),
    beam("bx1", 1, 2, 400),
    beam("bx2", 3, 4, 400),
    beam("bx3", 4, 5, 400),
    beam("bz0", 0, 3, 400),
    beam("bz1", 1, 4, 400),
    beam("bz2", 2, 5, 400),
  ];
  sandbox.poles = [];
  sandbox.legs = [];
  p.invalidateGraph();
}

twoSpan400();
const endA = { kind: "beam", index: 4, id: "bz0", t: 0.5 };
const endB = { kind: "beam", index: 6, id: "bz2", t: 0.5 };
const liveA = m.resolveRef(endA);
const liveB = m.resolveRef(endB);
ok("端BEAMを解決", !!(liveA && liveB && liveA.kind === "beam"));

const inferred = p.inferMeasureAxes(liveA, liveB);
ok("400+400 は Three x のみ", inferred.length === 1 && inferred[0] === "x", JSON.stringify(inferred));
ok("ユーザー軸は X（左右）", p.inferMeasureUserAxes(liveA, liveB).join(",") === "X");

const outer = m.makeDim("外々", "x", endA, endB);
ok("BEAM外々 886.2", outer && !outer.invalid && near(outer.mm, 886.2), String(outer && outer.mm));
const c2c = m.makeDim("芯々", "x", endA, endB);
ok("BEAM芯々 873.2", c2c && !c2c.invalid && near(c2c.mm, 873.2), String(c2c && c2c.mm));
const inner = m.makeDim("内々", "x", endA, endB);
ok("BEAM内々 860.2", inner && !inner.invalid && near(inner.mm, 860.2), String(inner && inner.mm));
ok("CAD 813 にはしない", !near(outer.mm, 813));
ok("1小数表示", m.measureMmText(outer, outer.mm) === "886.2 mm");

const jbA = { kind: "joint", index: 0, id: "j0" };
const jbB = { kind: "joint", index: 2, id: "j2" };
ok("JB芯々 873.2", near(m.makeDim("芯々", "x", jbA, jbB).mm, 873.2));
ok("JB内々 854.9", near(m.makeDim("内々", "x", jbA, jbB).mm, 854.9));
const jbOuter = m.makeDim("外々", "x", jbA, jbB);
ok("JB外々は本体+装着SideCap", jbOuter && !jbOuter.invalid && near(jbOuter.mm, 891.5 + 2.1 + 2.1), String(jbOuter && jbOuter.mm));
ok("端JBに SideCap", p.jointHasSideCap(0, "x", "min") === true && p.jointHasSideCap(0, "x", "max") === false);

m.setKind("外々");
m.setPicks(endA, endB);
m.createDraftsFromPicks();
const drafts = m.list().filter(function (d) { return !d.saved; });
ok("下書きは幅方向のみ", drafts.length === 1 && drafts[0].userAxis === "X" && near(drafts[0].mm, 886.2), JSON.stringify(drafts.map(function (d) { return d.userAxis + ":" + d.mm; })));
ok("Y/Z チェックは隠す", m.getAllowedUserAxes().join(",") === "X");

m.setKind("芯々");
const draftsC = m.list().filter(function (d) { return !d.saved; });
ok("芯々切替でも X のみ 873.2", draftsC.length === 1 && near(draftsC[0].mm, 873.2) && draftsC[0].userAxis === "X");
m.setKind("内々");
const draftsI = m.list().filter(function (d) { return !d.saved; });
ok("内々切替でも X のみ 860.2", draftsI.length === 1 && near(draftsI[0].mm, 860.2));
m.setKind("外々");

sandbox.joints = sandbox.joints.map(function (j) {
  return { id: j.id, x: j.z, y: j.y, z: j.x };
});
p.invalidateGraph();
const rotA = m.resolveRef(endA);
const rotB = m.resolveRef(endB);
const infRot = p.inferMeasureAxes(rotA, rotB);
ok("90度回転は Three z のみ", infRot.length === 1 && infRot[0] === "z", JSON.stringify(infRot));
ok("回転後のユーザー軸は Y（奥行）", p.inferMeasureUserAxes(rotA, rotB).join(",") === "Y");
const rotOuter = m.makeDim("外々", "z", endA, endB);
ok("回転後も外々 886.2", rotOuter && !rotOuter.invalid && near(rotOuter.mm, 886.2), String(rotOuter && rotOuter.mm));

twoSpan400();
sandbox.joints.push(
  { id: "j6", x: 0, y: 436, z: 0 },
  { id: "j7", x: 0, y: 436, z: 400 }
);
sandbox.poles = [pole("p0", 0, 6, 400), pole("p1", 3, 7, 400)];
sandbox.beams.push(beam("bzTop", 6, 7, 400));
p.invalidateGraph();
const low = { kind: "beam", index: 4, id: "bz0", t: 0.5 };
const high = { kind: "beam", index: 7, id: "bzTop", t: 0.5 };
const infH = p.inferMeasureAxes(m.resolveRef(low), m.resolveRef(high));
ok("上下BEAMは高さのみ", infH.length === 1 && infH[0] === "y", JSON.stringify(infH));
ok("上下のユーザー軸は Z", p.inferMeasureUserAxes(m.resolveRef(low), m.resolveRef(high)).join(",") === "Z");
const vC2c = m.makeDim("芯々", "y", low, high);
ok("上下BEAM芯々は POLE400 製品ピッチ", vC2c && !vC2c.invalid && near(vC2c.mm, 418.3 + 18.0), String(vC2c && vC2c.mm));
const vOuter = m.makeDim("外々", "y", low, high);
ok("上下BEAM外々 = 芯々+13", vOuter && near(vOuter.mm, (418.3 + 18.0) + 13), String(vOuter && vOuter.mm));
const vInner = m.makeDim("内々", "y", low, high);
ok("上下BEAM内々 = 芯々-13", vInner && near(vInner.mm, (418.3 + 18.0) - 13), String(vInner && vInner.mm));

function heightStack() {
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
  p.invalidateGraph();
}

heightStack();
const legRef = { kind: "leg", index: 0, id: "leg0" };
const beamRef = { kind: "beam", index: 0, id: "hb", t: 0.5 };
const topJ = { kind: "joint", index: 4, id: "h4" };
ok("LEG-BEAM は高さのみ", p.inferMeasureAxes(m.resolveRef(legRef), m.resolveRef(beamRef)).join(",") === "y");
ok("LEG-JB は高さのみ", p.inferMeasureAxes(m.resolveRef(legRef), m.resolveRef(topJ)).join(",") === "y");
const legBeam = m.makeDim("外々", "y", legRef, beamRef);
ok("LEG-BEAM外々 2428.9", legBeam && !legBeam.invalid && near(legBeam.mm, 2428.9), String(legBeam && legBeam.mm));
const legJbCap = m.makeDim("外々", "y", legRef, topJ);
ok("LEG-JB外々 TopCapあり 2433.7", legJbCap && !legJbCap.invalid && near(legJbCap.mm, 2433.7), String(legJbCap && legJbCap.mm));

sandbox.joints.push({ id: "hAbove", x: 0, y: 2398 + 218, z: 0 });
sandbox.poles.push(pole("hpUp", 4, 6, 200));
p.invalidateGraph();
const legJbNoCap = m.makeDim("外々", "y", legRef, topJ);
ok("LEG-JB外々 TopCapなし 2431.5", legJbNoCap && !legJbNoCap.invalid && near(legJbNoCap.mm, 2431.5), String(legJbNoCap && legJbNoCap.mm));

const oldY = sandbox.legs[0].mesh.position.y;
sandbox.legs[0].mesh.position.y = oldY - 30;
p.invalidateGraph();
const moved = m.makeDim("外々", "y", legRef, beamRef);
ok("LEGメッシュを動かしても製品実寸は変わらない", moved && near(moved.mm, 2428.9), String(moved && moved.mm));
sandbox.legs[0].mesh.position.y = oldY;

twoSpan400();
sandbox.joints = sandbox.joints.concat([
  { id: "k0", x: 2000, y: 0, z: 0 },
  { id: "k1", x: 2400, y: 0, z: 0 },
]);
sandbox.beams.push(beam("loose", 6, 7, 400));
p.invalidateGraph();
const loose = m.makeDim("外々", "x", endA, { kind: "beam", index: 7, id: "loose", t: 0.5 });
ok("未接続は確定不可", loose && loose.invalid && String(loose.reason).indexOf("つながって") >= 0, String(loose && loose.reason));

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
sandbox.legs = [];
p.invalidateGraph();
const loop400 = m.makeDim("芯々", "x", { kind: "joint", index: 0 }, { kind: "joint", index: 2 });
ok("400+400 と 800 は全域木 873.2 で確定", loop400 && !loop400.invalid && near(loop400.mm, 873.2), String(loop400 && loop400.mm));
ok("テーブル丸め残差は 0.2mm", near(p.graphs().x.residual, 0.2), String(p.graphs().x.residual));
ok("LOOP_TABLE_EPS は 0.2", p.LOOP_TABLE_EPS_MM === 0.2);

sandbox.joints = [
  { id: "t0", x: 0, y: 0, z: 0 },
  { id: "t1", x: 400, y: 0, z: 0 },
  { id: "t2", x: 800, y: 0, z: 0 },
  { id: "t3", x: 1200, y: 0, z: 0 },
  { id: "t4", x: 0, y: 0, z: 400 },
  { id: "t5", x: 600, y: 0, z: 400 },
  { id: "t6", x: 1200, y: 0, z: 400 },
];
sandbox.beams = [
  beam("a0", 0, 1, 400),
  beam("a1", 1, 2, 400),
  beam("a2", 2, 3, 400),
  beam("b0", 4, 5, 600),
  beam("b1", 5, 6, 600),
  beam("z0", 0, 4, 400),
  beam("z1", 3, 6, 400),
];
sandbox.poles = [];
sandbox.legs = [];
p.invalidateGraph();
const loop600 = m.makeDim("芯々", "x", { kind: "joint", index: 0 }, { kind: "joint", index: 3 });
ok("400×3 と 600+600 は全域木で確定", loop600 && !loop600.invalid && near(loop600.mm, 3 * (418.3 + 18.3)), String(loop600 && loop600.mm));
ok("400×3 vs 600+600 残差 0.2", near(p.graphs().x.residual, 0.2), String(p.graphs().x.residual));

sandbox.joints = [
  { id: "q0", x: 0, y: 0, z: 0 },
  { id: "q1", x: 0, y: 436, z: 0 },
  { id: "q2", x: 0, y: 872, z: 0 },
  { id: "q3", x: 400, y: 0, z: 0 },
  { id: "q4", x: 400, y: 872, z: 0 },
];
sandbox.beams = [beam("bot", 0, 3, 400), beam("top", 2, 4, 400)];
sandbox.poles = [pole("long", 3, 4, 800), pole("s0", 0, 1, 400), pole("s1", 1, 2, 400)];
sandbox.legs = [];
p.invalidateGraph();
const poleLoop = m.makeDim("芯々", "y", { kind: "joint", index: 0 }, { kind: "joint", index: 2 });
ok("POLE800 vs 400+400 は 0.5mm で未確定", poleLoop && poleLoop.invalid, String(poleLoop && (poleLoop.reason || poleLoop.mm)));
ok("POLE 閉ループ残差 0.5", near(p.graphs().y.residual, 0.5), String(p.graphs().y.residual));

sandbox.joints = [
  { id: "p0", x: 0, y: 0, z: 0 },
  { id: "p1", x: 0, y: 54.5, z: 0 },
  { id: "p2", x: 0, y: 54.5 + 436, z: 0 },
];
sandbox.beams = [];
sandbox.poles = [pole("s50", 0, 1, 50), pole("s400", 1, 2, 400)];
sandbox.legs = [];
p.invalidateGraph();
const pole50 = m.makeDim("芯々", "y", { kind: "joint", index: 0 }, { kind: "joint", index: 2 });
const pitch50 = (36.3 + 18.0) + (418.3 + 18.0);
ok("POLE50+400 は製品ピッチ", pole50 && !pole50.invalid && near(pole50.mm, pitch50), String(pole50 && pole50.mm) + " expect " + pitch50);
ok("CAD 54.5+436 にはしない", !near(pole50.mm, 54.5 + 436));

sandbox.joints = [
  { id: "a", x: 0, y: 0, z: 0 },
  { id: "b", x: 400, y: 0, z: 0 },
];
sandbox.beams = [beam("one", 0, 1, 400)];
sandbox.poles = [];
m.loadFromSnapshot({
  measures: [{
    id: "keep-old",
    kind: "芯々",
    threeAxis: "y",
    userAxis: "Z",
    refA: { kind: "joint", id: "a" },
    refB: { kind: "joint", id: "b" },
    rackIds: [],
    visible: true,
  }],
});
const listed = m.list();
ok("既存保存寸法は削除しない", listed.length === 1 && listed[0].id === "keep-old");

twoSpan400();
const mixed = p.seriesBeam([400, 500, 600]);
ok("混在SKUでも図面有効長を加算", mixed && near(mixed.outer, (418.3 + 527.6 + 636.7) + 3 * 18.3 + 13));

const polesPar = [
  { id: "pp0", x: 0, y: 0, z: 0 },
  { id: "pp1", x: 0, y: 436, z: 0 },
  { id: "pp2", x: 800, y: 0, z: 0 },
  { id: "pp3", x: 800, y: 436, z: 0 },
];
sandbox.joints = polesPar;
sandbox.beams = [beam("link", 0, 2, 800)];
sandbox.poles = [pole("pa", 0, 1, 400), pole("pb", 2, 3, 400)];
p.invalidateGraph();
const poleA = { kind: "pole", index: 0, id: "pa", t: 0.5 };
const poleB = { kind: "pole", index: 1, id: "pb", t: 0.5 };
const infP = p.inferMeasureAxes(m.resolveRef(poleA), m.resolveRef(poleB));
ok("平行POLEは水平のみ", infP.length === 1 && infP[0] === "x", JSON.stringify(infP));
const poleOuter = m.makeDim("外々", "x", poleA, poleB);
ok("平行POLE外々は BEAM800+φ13", poleOuter && near(poleOuter.mm, (855.1 + 18.3) + 13), String(poleOuter && poleOuter.mm));

sandbox.joints = [
  { id: "c0", x: 0, y: 0, z: 0 },
  { id: "c1", x: 400, y: 0, z: 0 },
  { id: "c2", x: 800, y: 0, z: 0 },
  { id: "c3", x: 0, y: 0, z: 400 },
  { id: "c4", x: 800, y: 0, z: 400 },
];
sandbox.beams = [
  beam("back", 3, 4, 800),
  beam("z1", 2, 4, 400),
  beam("z0", 0, 3, 400),
  beam("f1", 1, 2, 400),
  beam("f0", 0, 1, 400),
];
sandbox.poles = [];
sandbox.legs = [];
p.invalidateGraph();
const loopRev = m.makeDim("芯々", "x", { kind: "joint", index: 0 }, { kind: "joint", index: 2 });
ok("部材配列を逆にしても 873.2", loopRev && !loopRev.invalid && near(loopRev.mm, 873.2), String(loopRev && loopRev.mm));
ok("逆順でも残差 0.2", near(p.graphs().x.residual, 0.2), String(p.graphs().x.residual));

const snapBeams = JSON.parse(JSON.stringify(sandbox.beams));
const snapJoints = JSON.parse(JSON.stringify(sandbox.joints));
sandbox.beams = snapBeams.slice().reverse();
sandbox.joints = snapJoints.slice();
p.invalidateGraph();
const loopSnap = m.makeDim("芯々", "x", { kind: "joint", index: 0 }, { kind: "joint", index: 2 });
ok("保存復元相当でも 873.2", loopSnap && !loopSnap.invalid && near(loopSnap.mm, 873.2), String(loopSnap && loopSnap.mm));

function mixed400200() {
  sandbox.joints = [
    { id: "m0", x: 0, y: 0, z: 0 },
    { id: "m1", x: 400, y: 0, z: 0 },
    { id: "m2", x: 600, y: 0, z: 0 },
    { id: "m3", x: 0, y: 0, z: 400 },
    { id: "m4", x: 400, y: 0, z: 400 },
    { id: "m5", x: 600, y: 0, z: 400 },
  ];
  sandbox.beams = [
    beam("mx400a", 0, 1, 400),
    beam("mx200a", 1, 2, 200),
    beam("mx400b", 3, 4, 400),
    beam("mx200b", 4, 5, 200),
    beam("mz0", 0, 3, 400),
    beam("mz1", 1, 4, 400),
    beam("mz2", 2, 5, 400),
  ];
  sandbox.poles = [];
  sandbox.legs = [];
  p.invalidateGraph();
}

mixed400200();
const smallA = { kind: "beam", index: 5, id: "mz1", t: 0.5 };
const smallB = { kind: "beam", index: 6, id: "mz2", t: 0.5 };
const smallLiveA = m.resolveRef(smallA);
const smallLiveB = m.resolveRef(smallB);
const graphX1 = p.graphs().x.coord[1];
const worldX1 = p.getJointWorld(1);
const worldX2 = p.getJointWorld(2);
ok("不整形はグラフ原点が小さいSKU側", near(graphX1, 0), String(graphX1));
ok("製品ワールドは CAD0 ピン", !!(worldX1 && worldX2 && near(worldX1.x, 436.6) && near(worldX2.x, 654.9)), JSON.stringify({ w1: worldX1 && worldX1.x, w2: worldX2 && worldX2.x }));

const smallC2c = m.makeDim("芯々", "x", smallA, smallB);
const smallInner = m.makeDim("内々", "x", smallA, smallB);
const smallOuter = m.makeDim("外々", "x", smallA, smallB);
ok("不整形 BEAM200 芯々 218.3", smallC2c && !smallC2c.invalid && near(smallC2c.mm, 218.3), String(smallC2c && smallC2c.mm));
ok("不整形 BEAM200 内々 205.3", smallInner && !smallInner.invalid && near(smallInner.mm, 205.3), String(smallInner && smallInner.mm));
ok("不整形 BEAM200 外々 231.3", smallOuter && !smallOuter.invalid && near(smallOuter.mm, 231.3), String(smallOuter && smallOuter.mm));

const innerLay = m.layoutLine(smallLiveA, smallLiveB, "x", smallInner.mm, "内々", 0);
const innerLo = Math.min(innerLay.d0.x, innerLay.d1.x);
const innerHi = Math.max(innerLay.d0.x, innerLay.d1.x);
ok("内々寸法線は製品ワールド基準面", !!(innerLay && near(innerLo, 443.1, 0.05) && near(innerHi, 648.4, 0.05)), JSON.stringify(innerLay && { d0: innerLay.d0, d1: innerLay.d1 }));
ok("内々寸法線スパンは 205.3", !!(innerLay && near(Math.abs(innerLay.d1.x - innerLay.d0.x), 205.3)), String(innerLay && Math.abs(innerLay.d1.x - innerLay.d0.x)));
ok("内々補助線はグラフ原点 6.5 に置かない", !!(innerLay && Math.abs(innerLo - 6.5) > 50));
ok("内々補助線は内側基準面から始まる", !!(innerLay && innerLay.path0 && near(innerLay.path0[0].x, innerLay.d0.x, 0.05) && near(innerLay.path1[0].x, innerLay.d1.x, 0.05)), JSON.stringify(innerLay && { p0: innerLay.path0[0], p1: innerLay.path1[0], d0: innerLay.d0, d1: innerLay.d1 }));
ok("平行BEAMの補助線は部材軸のみ", !!(innerLay && innerLay.path0 && innerLay.path0.length >= 2
  && near(innerLay.path0[0].x, innerLay.path0[innerLay.path0.length - 1].x, 0.05)
  && near(innerLay.path0[0].y, innerLay.path0[innerLay.path0.length - 1].y, 0.05)
  && Math.abs(innerLay.path0[innerLay.path0.length - 1].z - innerLay.path0[0].z) > 1), JSON.stringify(innerLay && innerLay.path0));
ok("寸法線は補助線に直交", !!(innerLay && m.isParallelToThreeAxis(innerLay.d0, innerLay.d1, "x")));
ok("寸法線は選択BEAMの平面に残る", !!(innerLay && near(innerLay.d0.y, 0, 0.05) && near(innerLay.d1.y, 0, 0.05)), JSON.stringify(innerLay && { d0: innerLay.d0, d1: innerLay.d1 }));
const innerBeamZ = Math.max(smallLiveA.a.z, smallLiveA.b.z, smallLiveB.a.z, smallLiveB.b.z);
ok("寸法線オフセットは選択BEAM端", !!(innerLay && near(innerLay.d0.z, innerBeamZ + 56, 0.2)), String(innerLay && innerLay.d0.z + " expect " + (innerBeamZ + 56)));

const c2cLay = m.layoutLine(smallLiveA, smallLiveB, "x", smallC2c.mm, "芯々", 0);
ok("芯々寸法線は部材中心", !!(c2cLay && near(Math.min(c2cLay.d0.x, c2cLay.d1.x), 436.6, 0.05) && near(Math.max(c2cLay.d0.x, c2cLay.d1.x), 654.9, 0.05)), JSON.stringify(c2cLay && { d0: c2cLay.d0, d1: c2cLay.d1 }));
ok("芯々スパンは 218.3", !!(c2cLay && near(Math.abs(c2cLay.d1.x - c2cLay.d0.x), 218.3)));

const outerLay = m.layoutLine(smallLiveA, smallLiveB, "x", smallOuter.mm, "外々", 0);
ok("外々寸法線は外側基準面", !!(outerLay && near(Math.min(outerLay.d0.x, outerLay.d1.x), 430.1, 0.05) && near(Math.max(outerLay.d0.x, outerLay.d1.x), 661.4, 0.05)), JSON.stringify(outerLay && { d0: outerLay.d0, d1: outerLay.d1 }));
ok("外々スパンは 231.3", !!(outerLay && near(Math.abs(outerLay.d1.x - outerLay.d0.x), 231.3)));

const geom = m.drawingGeom(smallInner);
ok("図面出力 geom もワールド基準", !!(geom && geom.a && near(Math.min(geom.a.x, geom.b.x), 443.1, 0.05) && near(Math.max(geom.a.x, geom.b.x), 648.4, 0.05)), JSON.stringify(geom));

const revInner = m.layoutLine(smallLiveB, smallLiveA, "x", 205.3, "内々", 0);
ok("始点終点を入れ替えてもスパン 205.3", !!(revInner && near(Math.abs(revInner.d1.x - revInner.d0.x), 205.3)));
ok("逆順でも各補助線は自部材基準面", !!(revInner && near(revInner.path0[0].x, revInner.d0.x, 0.05) && near(revInner.path1[0].x, revInner.d1.x, 0.05)));

sandbox.joints = [
  { id: "n0", x: 0, y: 0, z: 0 },
  { id: "n1", x: -200, y: 0, z: 0 },
  { id: "n2", x: 0, y: 0, z: 200 },
  { id: "n3", x: -200, y: 0, z: 200 },
];
sandbox.beams = [
  beam("nx0", 0, 1, 200),
  beam("nx1", 2, 3, 200),
  beam("nz0", 0, 2, 200),
  beam("nz1", 1, 3, 200),
];
sandbox.poles = [];
sandbox.legs = [];
p.invalidateGraph();
const negA = { kind: "beam", index: 2, id: "nz0", t: 0.5 };
const negB = { kind: "beam", index: 3, id: "nz1", t: 0.5 };
const negInner = m.makeDim("内々", "x", negA, negB);
const negLiveA = m.resolveRef(negA);
const negLiveB = m.resolveRef(negB);
const negLay = m.layoutLine(negLiveA, negLiveB, "x", negInner.mm, "内々", 0);
ok("負方向 BEAM200 内々 205.3", negInner && !negInner.invalid && near(negInner.mm, 205.3), String(negInner && negInner.mm));
ok("負方向の寸法線スパンも 205.3", !!(negLay && near(Math.abs(negLay.d1.x - negLay.d0.x), 205.3)), String(negLay && Math.abs(negLay.d1.x - negLay.d0.x)));
ok("負方向の補助線は部材ワールドに乗る", !!(negLay && Math.min(negLay.d0.x, negLay.d1.x) < 0), JSON.stringify(negLay && { d0: negLay.d0, d1: negLay.d1 }));

mixed400200();
sandbox.joints = sandbox.joints.map(function (j) {
  return { id: j.id, x: j.z, y: j.y, z: j.x };
});
p.invalidateGraph();
const rotSmallA = m.resolveRef(smallA);
const rotSmallB = m.resolveRef(smallB);
const rotInner = m.makeDim("内々", "z", smallA, smallB);
const rotLay = m.layoutLine(rotSmallA, rotSmallB, "z", rotInner.mm, "内々", 0);
ok("90度回転後も内々 205.3", rotInner && !rotInner.invalid && near(rotInner.mm, 205.3), String(rotInner && rotInner.mm));
ok("回転後の寸法線は Three z", !!(rotLay && m.isParallelToThreeAxis(rotLay.d0, rotLay.d1, "z")));
ok("回転後スパンは 205.3", !!(rotLay && near(Math.abs(rotLay.d1.z - rotLay.d0.z), 205.3)), String(rotLay && Math.abs(rotLay.d1.z - rotLay.d0.z)));

sandbox.joints = [
  { id: "s0", x: 0, y: 0, z: 0 },
  { id: "s1", x: 400, y: 0, z: 0 },
  { id: "s2", x: 600, y: 0, z: 0 },
  { id: "s3", x: 0, y: 0, z: 400 },
  { id: "s4", x: 400, y: 0, z: 400 },
  { id: "s5", x: 400, y: 0, z: 200 },
  { id: "s6", x: 600, y: 0, z: 200 },
];
sandbox.beams = [
  beam("sx400a", 0, 1, 400),
  beam("sx200a", 1, 2, 200),
  beam("sx400b", 3, 4, 400),
  beam("sz400a", 0, 3, 400),
  beam("sz400b", 1, 4, 400),
  beam("sz200a", 1, 5, 200),
  beam("sz200b", 2, 6, 200),
  beam("sx200b", 5, 6, 200),
];
sandbox.poles = [];
sandbox.legs = [];
p.invalidateGraph();
const shallowA = { kind: "beam", index: 5, id: "sz200a", t: 0.5 };
const shallowB = { kind: "beam", index: 6, id: "sz200b", t: 0.5 };
const shallowInner = m.makeDim("内々", "x", shallowA, shallowB);
const shallowLiveA = m.resolveRef(shallowA);
const shallowLiveB = m.resolveRef(shallowB);
const shallowLay = m.layoutLine(shallowLiveA, shallowLiveB, "x", shallowInner.mm, "内々", 0);
const shallowZ = Math.max(shallowLiveA.a.z, shallowLiveA.b.z, shallowLiveB.a.z, shallowLiveB.b.z);
const largeZ = Math.max.apply(null, sandbox.joints.map(function (j) { return j.z; }));
ok("浅い小ベイ内々 205.3", shallowInner && !shallowInner.invalid && near(shallowInner.mm, 205.3), String(shallowInner && shallowInner.mm));
ok("寸法線は小ベイBEAM端を基準", !!(shallowLay && near(shallowLay.d0.z, shallowZ + 56, 0.2)), String(shallowLay && shallowLay.d0.z + " expect " + (shallowZ + 56)));
ok("大ベイ外形には置かない", !!(shallowLay && shallowZ + 1 < largeZ && Math.abs(shallowLay.d0.z - (largeZ + 56)) > 50), String(shallowLay && { z: shallowLay.d0.z, large: largeZ + 56 }));

const measSrc = fs.readFileSync(path.join(root, "js/ui/v3-measure.js"), "utf8");
ok("描画は pairToLives で部材に割り当て", measSrc.indexOf("function pairToLives") >= 0);
ok("AABB は displayJoint を使う", measSrc.indexOf("function expandJointWorld") >= 0);
ok("平行BEAMは runAxis で描く", measSrc.indexOf("function parallelRunAxis") >= 0);
ok("ラック全体AABBを寸法線に使わない", measSrc.indexOf("want[j.rackId]") < 0);

const noScale = fs.readFileSync(path.join(root, "js/app/measure-product.js"), "utf8");
ok("一様倍率を掛けない", noScale.indexOf("* 1.0") < 0 && !/\*\s*0\.9/.test(noScale));
ok("閉ループ許容は 0.2 のまま", noScale.indexOf("LOOP_TABLE_EPS_MM = 0.2") >= 0);
ok("全域木は SKU/CAD 安定順", noScale.indexOf("treeEdges.sort") >= 0 && noScale.indexOf("a.sku !== b.sku") >= 0);
ok("測定基準は製品ワールド", noScale.indexOf("function worldAxisValue") >= 0 && noScale.indexOf("getJointWorld(index)") >= 0);

console.log("");
console.log("passed=" + passed + " failed=" + failed.length);
if (failed.length) {
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
