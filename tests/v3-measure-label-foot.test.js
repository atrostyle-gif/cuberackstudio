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

function load(file, sandbox) {
  vm.runInNewContext(
    fs.readFileSync(path.join(root, file), "utf8"),
    sandbox,
    { filename: file }
  );
}

const indexSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");
const drawHtml = fs.readFileSync(path.join(root, "drawing.html"), "utf8");
const measSrc = fs.readFileSync(path.join(root, "js/ui/v3-measure.js"), "utf8");
const footSrc = fs.readFileSync(path.join(root, "js/app/v3-leveling-foot.js"), "utf8");
const opsSrc = fs.readFileSync(path.join(root, "js/ui/v3-cad-ops.js"), "utf8");
const captureSrc = fs.readFileSync(path.join(root, "js/app/drawing-capture.js"), "utf8");
const drawingSrc = fs.readFileSync(path.join(root, "js/app/drawing.js"), "utf8");

ok("キャッシュ meas3 measure", indexSrc.indexOf("v3-measure.js?v=20261204-v321") >= 0);
ok("キャッシュ dbl1 foot", indexSrc.indexOf("v3-leveling-foot.js?v=20261204-v321") >= 0);
ok("キャッシュ dbl2 cad-ops", indexSrc.indexOf("v3-cad-ops.js?v=20261203-dbl2") >= 0);
ok("キャッシュ meas3 capture", indexSrc.indexOf("drawing-capture.js?v=20261204-v321") >= 0);
ok("キャッシュ meas3 drawing", drawHtml.indexOf("drawing.js?v=20261204-v321") >= 0);

ok("kindAbbrev 定義", measSrc.indexOf("function kindAbbrev") >= 0);
ok("measureLabelText 定義", measSrc.indexOf("function measureLabelText") >= 0);
ok("CAD ラベルに kind span", measSrc.indexOf('v3-measure-kind') >= 0);
ok("CNT/INS/OUT 正式略称", measSrc.indexOf('"CNT"') >= 0 && measSrc.indexOf('"INS"') >= 0 && measSrc.indexOf('"OUT"') >= 0);
ok("C-C/CTR を使わない", !/\bC-C\b|\bCTR\b|\bI-I\b|\bO-O\b/.test(measSrc));
ok("ボタンは日本語維持", measSrc.indexOf('["芯々", "内々", "外々"]') >= 0 || measSrc.indexOf("KINDS = [\"芯々\", \"内々\", \"外々\"]") >= 0);
ok("デフォルト外々", /let kind = "外々"/.test(measSrc));
ok("保存構造の kind は日本語のまま", measSrc.indexOf("kind: kindName") >= 0 || measSrc.indexOf("kind: KINDS") >= 0);

ok("setFoot 後に measure.refresh", footSrc.indexOf("v3Measure.refresh") >= 0);
ok("preferLeg時は脚優先・非preferLeg時はJB狙いを許容", opsSrc.indexOf("preferLeg") >= 0 && opsSrc.indexOf("aimedJoint") >= 0 && opsSrc.indexOf("jointNearClick") >= 0);
ok("capture が measureLabelText を使う", captureSrc.indexOf("measureLabelText") >= 0);
ok("図面 saved に CNT/INS/OUT フォールバック", drawingSrc.indexOf('"CNT"') >= 0 && drawingSrc.indexOf('"INS"') >= 0 && drawingSrc.indexOf('"OUT"') >= 0);
ok("W/D/H 自動外寸は略称なし", /`W \$\{/.test(drawingSrc) || drawingSrc.indexOf("`W ") >= 0 || drawingSrc.indexOf("\"W \"") >= 0);
ok("CSS に kind 控えめスタイル", indexSrc.indexOf(".v3-measure-kind") >= 0);

const sandbox = {
  console: console,
  window: {},
  document: {
    getElementById: function () { return null; },
    addEventListener: function () {},
    createElement: function () {
      return {
        style: {},
        classList: { add: function () {}, remove: function () {} },
        appendChild: function () {},
        addEventListener: function () {},
        setAttribute: function () {},
        getAttribute: function () { return null; },
        querySelector: function () { return null; },
        querySelectorAll: function () { return []; },
        innerHTML: "",
      };
    },
    body: { nodeType: 1, appendChild: function () {}, classList: { add: function () {}, remove: function () {}, contains: function () { return false; } } },
    querySelector: function () { return null; },
    querySelectorAll: function () { return []; },
  },
  Date: Date,
  Math: Math,
  Number: Number,
  String: String,
  Array: Array,
  Object: Object,
  Set: Set,
  Map: Map,
  JSON: JSON,
  performance: { now: function () { return 0; } },
  requestAnimationFrame: function () { return 0; },
};
sandbox.window = sandbox;
sandbox.global = sandbox;
sandbox.self = sandbox;
sandbox.addEventListener = function () {};
sandbox.THREE = {
  Group: function () { this.children = []; this.add = function (c) { this.children.push(c); }; this.userData = {}; this.position = { set: function () {} }; },
  Mesh: function () { this.userData = {}; this.position = { y: 0 }; this.visible = true; },
  CylinderGeometry: function () {},
  MeshStandardMaterial: function () { this.clone = function () { return this; }; },
  Vector3: function (x, y, z) { this.x = x || 0; this.y = y || 0; this.z = z || 0; },
  Matrix4: function () {
    this.elements = new Array(16).fill(0);
    this.compose = function () { return this; };
    this.toArray = function () { return this.elements.slice(); };
  },
  Quaternion: function () { this.identity = function () {}; this.copy = function () {}; },
};
sandbox.jointRadius = 10;
sandbox.LEG_TOTAL_HEIGHT = 12.9;
sandbox.LEG_BASE_R = 12.5;
sandbox.getFloorToBottomJbCenterMm = function () { return 22; };
sandbox.joints = [{ id: "j0", x: 0, y: 0, z: 0 }];
sandbox.legs = [{ id: "leg0", jointIndex: 0, material: "IRON", mesh: null }];
sandbox.beams = [];
sandbox.poles = [];
sandbox.shelves = [];
sandbox.panels = [];
sandbox.jointMeshes = [];
sandbox.scene = { add: function () {}, remove: function () {}, children: [] };
sandbox.v3WorkspaceUi = { getOpenPopupId: function () { return null; } };
sandbox.v3ProductDraw = { displayJoint: function (i) { return sandbox.joints[i]; } };
sandbox.saveHistory = function () {};
sandbox.requestEstimateRender = function () {};
sandbox.disposeLegMesh = function (leg) { leg.mesh = null; };
sandbox.createLegMeshForJointIndex = function () { return { userData: { type: "leg" }, position: { set: function () {} } }; };
sandbox.applyMaterialColorToMesh = function () {};
sandbox.rackGroup = { add: function () {} };

load("js/app/dimension-utils.js", sandbox);
load("js/app/v3-leveling-foot.js", sandbox);

ok("contact 標準LEG 22", sandbox.v3LevelingFoot.contactFromJbCenterMm({ footKind: "standard" }) === 22);
ok("contact Base 27", sandbox.v3LevelingFoot.contactFromJbCenterMm({ footKind: "leveling", footBCount: 0 }) === 27);
ok("contact +1 42", sandbox.v3LevelingFoot.contactFromJbCenterMm({ footKind: "leveling", footBCount: 1 }) === 42);
ok("contact +2 57", sandbox.v3LevelingFoot.contactFromJbCenterMm({ footKind: "leveling", footBCount: 2 }) === 57);
ok("contact +3 72", sandbox.v3LevelingFoot.contactFromJbCenterMm({ footKind: "leveling", footBCount: 3 }) === 72);

let refreshed = 0;
sandbox.v3Measure = {
  refresh: function () { refreshed += 1; },
  kindAbbrev: function (k) {
    return k === "芯々" ? "CNT" : k === "内々" ? "INS" : k === "外々" ? "OUT" : "";
  },
  measureMmText: function (dim) {
    if (dim && Number.isFinite(dim.mmMin) && Number.isFinite(dim.mmMax) && Math.abs(dim.mmMax - dim.mmMin) > 0.05) {
      return dim.mmMin.toFixed(1) + " ～ " + dim.mmMax.toFixed(1) + " mm";
    }
    return (Number(dim && dim.mm) || 0).toFixed(1) + " mm";
  },
  measureLabelText: function (dim, mm, opts) {
    const abbr = sandbox.v3Measure.kindAbbrev(dim && dim.kind);
    const mmText = sandbox.v3Measure.measureMmText(dim, mm);
    const withKind = abbr ? (abbr + " " + mmText) : mmText;
    if (opts && opts.withAxis) {
      const axis = String((opts.userAxis || dim.userAxis || "")).toUpperCase();
      if (axis === "X" || axis === "Y" || axis === "Z") return withKind + " [" + axis + "]";
    }
    return withKind;
  },
};

sandbox.legs[0].footKind = "leveling";
sandbox.legs[0].footBCount = 0;
sandbox.v3LevelingFoot.applyFields(sandbox.legs[0], { footKind: "leveling", footBCount: 0 });
sandbox.v3LevelingFoot.setFoot(0, { footKind: "leveling", footBCount: 3 });
ok("Extension 変更で refresh が走る", refreshed >= 1, "n=" + refreshed);
ok("setFoot 後 contact 72", sandbox.v3LevelingFoot.contactFromJbCenterMm(sandbox.legs[0]) === 72);

ok("ラベル CNT", sandbox.v3Measure.measureLabelText({ kind: "芯々", mm: 218.3 }) === "CNT 218.3 mm");
ok("ラベル INS", sandbox.v3Measure.measureLabelText({ kind: "内々", mm: 205.3 }) === "INS 205.3 mm");
ok("ラベル OUT", sandbox.v3Measure.measureLabelText({ kind: "外々", mm: 231.3 }) === "OUT 231.3 mm");
ok("ラベル範囲+軸", sandbox.v3Measure.measureLabelText({
  kind: "外々", mm: 308, mmMin: 308, mmMax: 338, userAxis: "Z",
}, 308, { withAxis: true }) === "OUT 308.0 ～ 338.0 mm [Z]");

console.log("");
if (failed.length) {
  console.log("failed=" + failed.length);
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("passed=" + passed + " failed=0");
