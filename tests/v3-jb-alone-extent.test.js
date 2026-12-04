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
const drawHtml = fs.readFileSync(path.join(root, "drawing.html"), "utf8");
const dimSrc = fs.readFileSync(path.join(root, "js/app/dimension-utils.js"), "utf8");
const mathSrc = fs.readFileSync(path.join(root, "js/app/drawing-math.js"), "utf8");
const capSrc = fs.readFileSync(path.join(root, "js/app/drawing-capture.js"), "utf8");

ok("キャッシュ jbext dim", indexSrc.indexOf("dimension-utils.js?v=20261204-v321") >= 0);
ok("キャッシュ jbext math", indexSrc.indexOf("drawing-math.js?v=20261204-v321") >= 0 && drawHtml.indexOf("drawing-math.js?v=20261204-v321") >= 0);
ok("キャッシュ jbext capture", indexSrc.indexOf("drawing-capture.js?v=20261204-v321") >= 0);
ok("キャッシュ jbext estimate", indexSrc.indexOf("estimate.js?v=20261204-v321") >= 0);
ok("キャッシュ jbext drawing", drawHtml.indexOf("drawing.js?v=20261204-v321") >= 0);
ok("N=0 単独JBスタックを返す", dimSrc.indexOf("N=0: 単独JB段") >= 0 || dimSrc.indexOf("N === 0") >= 0);
ok("空sku列も集計対象", dimSrc.indexOf("skus.length || pts.length >= 1") >= 0);
ok("planOuterMm がある", mathSrc.indexOf("function planOuterMm") >= 0);
ok("脚φ25を正式外径として使う", mathSrc.indexOf("FOOT_OD_MM = 25") >= 0);
ok("Pushrodパッドは外寸に入れない", mathSrc.indexOf("Pushrod パッドは公式外径が未確定") >= 0);
ok("capture は span を外寸初期値にしない", capSrc.indexOf("span 芯々を外寸の初期値にしない") >= 0);

const sandbox = {
  console: console,
  window: {},
  module: { exports: {} },
  exports: {},
  document: {
    getElementById: function () { return null; },
    addEventListener: function () {},
    createElement: function () { return { style: {}, dataset: {}, appendChild: function () {}, addEventListener: function () {} }; },
    body: { appendChild: function () {} },
  },
  Math: Math,
  Number: Number,
  String: String,
  Array: Array,
  Object: Object,
  JSON: JSON,
  Set: Set,
  Map: Map,
  isFinite: isFinite,
  parseInt: parseInt,
  parseFloat: parseFloat,
};
sandbox.window = sandbox;
sandbox.global = sandbox;
sandbox.globalThis = sandbox;
sandbox.root = sandbox;

load("js/utils/common.js", sandbox);
load("js/app/dimension-utils.js", sandbox);
load("js/app/drawing-math.js", sandbox);
load("js/app/v3-leveling-foot.js", sandbox);

const math = sandbox.v3DrawingMath || sandbox.module.exports;
ok("drawing-math API", !!(math && math.computeRackOverall && math.planOuterMm));

ok("空ポール列の高さは 33.3", near(sandbox.calcPoleOuterHeightMm([]), 33.3));

const cols = sandbox.collectVerticalPoleSkuColumns([{ x: 0, y: 0, z: 0 }], []);
ok("単独JB列を収集", Array.isArray(cols) && cols.length === 1 && cols[0].length === 0, JSON.stringify(cols));

function overallFor(footKind, footBCount) {
  const joints = [{ id: "j0", x: 0, y: 0, z: 0 }];
  const legs = [{ jointIndex: 0, footKind: footKind, footBCount: footBCount }];
  if (footKind === "leveling") {
    sandbox.v3LevelingFoot.applyFields(legs[0], legs[0]);
  } else {
    delete legs[0].footKind;
    delete legs[0].footBCount;
  }
  sandbox.joints = joints;
  sandbox.legs = legs;
  sandbox.poles = [];
  sandbox.beams = [];
  return math.computeRackOverall({
    joints: joints,
    beams: [],
    poles: [],
    legs: legs,
  }, { hasLeg: true });
}

const std = overallFor("standard", 0);
ok("標準LEG H=33.3", near(std.H, 33.3), JSON.stringify(std));
ok("標準LEG W=25 (φ25)", near(std.W, 25), JSON.stringify(std));
ok("標準LEG D=25", near(std.D, 25), JSON.stringify(std));

const a0 = overallFor("leveling", 0);
ok("Base H=38.3", near(a0.H, 38.3), JSON.stringify(a0));
ok("Base W/D=25", near(a0.W, 25) && near(a0.D, 25), JSON.stringify(a0));

const a1 = overallFor("leveling", 1);
ok("Base+Ext1 H=53.3", near(a1.H, 53.3), JSON.stringify(a1));
const a2 = overallFor("leveling", 2);
ok("Base+Ext2 H=68.3", near(a2.H, 68.3), JSON.stringify(a2));
const a3 = overallFor("leveling", 3);
ok("Base+Ext3 H=83.3", near(a3.H, 83.3), JSON.stringify(a3));

const noLeg = math.computeRackOverall({
  joints: [{ x: 0, y: 0, z: 0 }],
  beams: [],
  poles: [],
  legs: [],
}, { hasLeg: false });
ok("脚なし単独JBは W/D=22.5", near(noLeg.W, 22.5) && near(noLeg.D, 22.5), JSON.stringify(noLeg));
ok("脚なし単独JB H=20.4", near(noLeg.H, 20.4), JSON.stringify(noLeg));
sandbox.legs = [];
const noLegDat = math.overallDatums({
  joints: [{ x: 0, y: 0, z: 0 }],
  legs: [],
  overall: noLeg,
});
ok("脚なし寸法線Hはラベルと一致20.4", near(noLegDat.y1 - noLegDat.y0, 20.4), JSON.stringify(noLegDat));
ok("脚なし下端はJB半高(-9.1)", near(noLegDat.y0, -9.1), JSON.stringify(noLegDat));

const beamChain = math.chainOuterMm([200]);
sandbox.legs = [{ jointIndex: 0 }, { jointIndex: 1 }];
sandbox.joints = [{ x: 0, y: 0, z: 0 }, { x: 218, y: 0, z: 0 }];
const withBeam = math.computeRackOverall({
  joints: sandbox.joints,
  beams: [{ a: 0, b: 1, lengthMm: 200 }],
  poles: [],
  legs: sandbox.legs,
}, {
  hasLeg: true,
  beamEffective: function () { return 200; },
});
ok("BEAMあり公式チェーンを維持しつつ脚突出を加算", near(withBeam.W, beamChain + 2.5), JSON.stringify(withBeam) + " chain=" + beamChain);
ok("BEAM水平ラック H は標準脚 33.3", near(withBeam.H, 33.3), JSON.stringify(withBeam));
ok("BEAM水平ラック D は脚φ25", near(withBeam.D, 25), JSON.stringify(withBeam));

const dat = math.overallDatums({
  joints: [{ x: 0, y: 0, z: 0 }],
  legs: [{ jointIndex: 0, footKind: "leveling", footBCount: 2 }],
  overall: a2,
});
ok("寸法基準 W が 0 でない", near(dat.x1 - dat.x0, 25), JSON.stringify(dat));
ok("寸法基準 D が 0 でない", near(dat.z1 - dat.z0, 25), JSON.stringify(dat));

if (failed.length) {
  console.log("\nFAILED " + failed.length + "/" + (passed + failed.length));
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("\nAll " + passed + " checks passed.");
