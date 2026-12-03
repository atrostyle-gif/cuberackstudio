const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const indexSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");
const bulkSrc = fs.readFileSync(path.join(root, "js/app/v3-leg-bulk.js"), "utf8");
const toolbarSrc = fs.readFileSync(path.join(root, "js/ui/v3-cad-toolbar.js"), "utf8");
const footSrc = fs.readFileSync(path.join(root, "js/app/v3-leveling-foot.js"), "utf8");
const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
const poolSrc = fs.readFileSync(path.join(root, "js/core/v3-instance-pool.js"), "utf8");

let passed = 0;
let failed = [];
function ok(name, cond, extra) {
  if (cond) {
    console.log("PASS  " + name);
    passed += 1;
  } else {
    console.log("FAIL  " + name + (extra != null ? " :: " + extra : ""));
    failed.push(name + (extra != null ? " :: " + extra : ""));
  }
}

function load(rel, sandbox) {
  const code = fs.readFileSync(path.join(root, rel), "utf8");
  vm.runInNewContext(code, sandbox, { filename: rel });
}

ok("index が leg-bulk を読む", indexSrc.indexOf("js/app/v3-leg-bulk.js?v=20261203-v320") >= 0);
ok("toolbar キャッシュ bulk3", indexSrc.indexOf("v3-cad-toolbar.js?v=20261203-v320") >= 0);
ok("main キャッシュ bulk3", indexSrc.indexOf("main.js?v=20261203-v320") >= 0);
ok("pool キャッシュ bulk3", indexSrc.indexOf("v3-instance-pool.js?v=20261203-v320") >= 0);
ok("LEG分割caretを廃止", toolbarSrc.indexOf("v3-cad-leg-menu") < 0 && toolbarSrc.indexOf("v3-cad-split-caret") < 0 && toolbarSrc.indexOf('data-v3-cad-split') < 0);
ok("LEGアイコンからメニュー", toolbarSrc.indexOf("openLegMenu") >= 0 && bulkSrc.indexOf("toggleMenu") >= 0);
ok("メニューは2項目のみ", bulkSrc.indexOf("LEG ON/OFF") >= 0 && bulkSrc.indexOf("LEG設定") >= 0 && bulkSrc.indexOf('data-v3-leg-bulk-action="bulk"') < 0);
ok("メニューに旧LEG選択がない", bulkSrc.indexOf(">LEG選択<") < 0);
ok("HUDは一括設定", bulkSrc.indexOf('id="v3-leg-select-bulk">一括設定<') >= 0);
ok("setFoot を skipHistory で再利用", bulkSrc.indexOf("skipHistory: true") >= 0 && bulkSrc.indexOf('saveHistory("leg bulk")') >= 0);
ok("脚なしJBを追加しない", bulkSrc.indexOf("collectTargetLegIndexes") >= 0 && bulkSrc.indexOf("既に脚がある") >= 0);
ok("未選択時は選択LEGを拒否", bulkSrc.indexOf("no-selection") >= 0 && bulkSrc.indexOf("hasSelectedLegs") >= 0);
ok("LEG選択モードを main が捕捉", mainSrc.indexOf('__V3_TOOL_MODE__ === "legSelect"') >= 0 && mainSrc.indexOf("handlePickAtClient") >= 0);
ok("個別 setFoot 経路を維持", footSrc.indexOf("function setFoot") >= 0);
ok("スコープ文言がLEG単位", bulkSrc.indexOf("選択したLEG") >= 0 && bulkSrc.indexOf("すべてのLEG") >= 0);
ok("ラック単位スコープを廃止", bulkSrc.indexOf("選択したラック") < 0 && bulkSrc.indexOf("すべてのラック") < 0);
ok("ハイライトは InstancePool ハンドル対象", bulkSrc.indexOf("v3LegBase") >= 0 && bulkSrc.indexOf("v3LegCone") >= 0 && bulkSrc.indexOf("_v3LegSelHL") >= 0);
ok("pool が LEG選択色を読む", poolSrc.indexOf("_v3LegSelHL") >= 0);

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
        classList: { add: function () {}, remove: function () {}, toggle: function () {}, contains: function () { return false; } },
        appendChild: function () {},
        addEventListener: function () {},
        querySelector: function () { return { addEventListener: function () {}, value: "0", checked: false, disabled: false, closest: function () { return null; }, classList: { toggle: function () {} }, setAttribute: function () {}, removeAttribute: function () {}, textContent: "" }; },
        querySelectorAll: function () { return []; },
        setAttribute: function () {},
        removeAttribute: function () {},
        hasAttribute: function () { return false; },
      };
    },
    body: { nodeType: 1, appendChild: function () {} },
  },
  location: { search: "" },
  localStorage: { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} },
  Date: Date,
  Math: Math,
  Number: Number,
  String: String,
  Array: Array,
  Object: Object,
  Set: Set,
  JSON: JSON,
  requestAnimationFrame: function (fn) { fn(); },
};
sandbox.window = sandbox;
sandbox.global = sandbox;
sandbox.joints = [];
sandbox.poles = [];
sandbox.beams = [];
sandbox.legs = [];
sandbox.history = [];
sandbox.historyIndex = -1;
sandbox.saveHistory = function (reason) {
  sandbox.__lastHistory = reason;
  sandbox.__historyCount = (sandbox.__historyCount || 0) + 1;
};
sandbox.requestEstimateRender = function () { sandbox.__estimate = true; };
sandbox.getPartInfo = function (key) {
  if (key === "levelingFootA") return { unitWeightG: 40 };
  if (key === "levelingFootB") return { unitWeightG: 55 };
  if (key === "leg") return { unitWeightG: 80 };
  return null;
};
sandbox.v3ProductDraw = { applyNow: function () { sandbox.__draw = true; } };
sandbox.v3Measure = { refresh: function () { sandbox.__measure = true; } };
sandbox.v3Pushrod = { syncMeshes: function () { sandbox.__rod = true; } };

load("js/utils/common.js", sandbox);
load("js/app/dimension-utils.js", sandbox);
load("js/data/parts-catalog.js", sandbox);
load("js/app/v3-leveling-foot.js", sandbox);
load("js/app/v3-leg-bulk.js", sandbox);

const B = sandbox.v3LegBulk;
const L = sandbox.v3LevelingFoot;
ok("API がある", !!(B && typeof B.applyBulk === "function" && typeof B.collectTargetLegIndexes === "function" && typeof B.toggleLegSelection === "function"));

sandbox.joints = [
  { id: "j0", x: 0, y: 0, z: 0, rackId: "r1" },
  { id: "j1", x: 200, y: 0, z: 0, rackId: "r1" },
  { id: "j2", x: 0, y: 0, z: 200, rackId: "r1" },
  { id: "j3", x: 200, y: 0, z: 200, rackId: "r1" },
  { id: "j4", x: 600, y: 0, z: 0, rackId: "r2" },
  { id: "j5", x: 800, y: 0, z: 0, rackId: "r2" },
  { id: "j6", x: 0, y: 218, z: 0, rackId: "r1" },
];
sandbox.legs = [
  { jointIndex: 0, material: "IRON" },
  { jointIndex: 1, material: "IRON" },
  { jointIndex: 2, material: "IRON" },
  { jointIndex: 3, material: "IRON" },
  { jointIndex: 4, material: "IRON" },
  { jointIndex: 5, material: "IRON" },
];

ok("未選択では選択スコープ空", B.collectTargetLegIndexes("selected").length === 0);
ok("全LEG対象は6脚", B.collectTargetLegIndexes("all").length === 6);
ok("脚なし上部JBは対象外", B.collectTargetLegIndexes("all").indexOf(6) < 0);

B.toggleLegSelection(0);
B.toggleLegSelection(2);
ok("選択脚は2", B.selectedCount() === 2);
ok("選択スコープは選んだ脚だけ", B.collectTargetLegIndexes("selected").join(",") === "0,2");
B.toggleLegSelection(0);
ok("再クリックで解除", B.selectedCount() === 1 && B.selectedLegIndexes().join(",") === "2");
B.toggleLegSelection(0);
B.toggleLegSelection(4);

sandbox.__historyCount = 0;
const r1 = B.applyBulk({ scope: "selected", footKind: "leveling", footBCount: 0 });
ok("選択LEGへ Base一括", r1 && r1.ok && r1.count === 3);
ok("選んだ脚だけ Base", L.isLeveling(sandbox.legs[0]) && L.isLeveling(sandbox.legs[2]) && L.isLeveling(sandbox.legs[4]));
ok("未選択脚は標準のまま", !L.isLeveling(sandbox.legs[1]) && !L.isLeveling(sandbox.legs[3]) && !L.isLeveling(sandbox.legs[5]));
ok("履歴は1回", sandbox.__historyCount === 1 && sandbox.__lastHistory === "leg bulk");
ok("Pushrod設定フィールドを触らない", sandbox.joints.every(function (j) { return j.pushrodType == null; }));

sandbox.__historyCount = 0;
const r2 = B.applyBulk({ scope: "selected", footKind: "leveling", footBCount: 2 });
ok("選択LEGへ Ext×2", r2 && r2.ok && L.bCount(sandbox.legs[0]) === 2 && L.bCount(sandbox.legs[2]) === 2 && L.bCount(sandbox.legs[4]) === 2);
ok("未選択は変わらない", !L.isLeveling(sandbox.legs[1]) && !L.isLeveling(sandbox.legs[5]));
ok("延長35", L.extensionMm(sandbox.legs[0]) === 35);
ok("1脚重量150", B.weightPerLegG({ footKind: "leveling", footBCount: 2 }) === 150);
ok("履歴また1回", sandbox.__historyCount === 1);

const r3 = B.applyBulk({ scope: "selected", footKind: "standard", footBCount: 9 });
ok("標準へ一括復元", r3 && r3.ok && !L.isLeveling(sandbox.legs[0]) && !L.isLeveling(sandbox.legs[2]) && !L.isLeveling(sandbox.legs[4]));

sandbox.legs[0].footKind = "leveling";
sandbox.legs[0].footBCount = 1;
sandbox.legs[2].footKind = "leveling";
sandbox.legs[2].footBCount = 3;
B.applyBulk({ scope: "selected", footKind: "leveling", footBCount: 2 });
ok("混在を統一 Ext2", L.bCount(sandbox.legs[0]) === 2 && L.bCount(sandbox.legs[2]) === 2 && L.bCount(sandbox.legs[4]) === 2);

B.clearSelection();
const blocked = B.applyBulk({ scope: "selected", footKind: "leveling", footBCount: 0 });
ok("未選択は選択スコープ拒否", blocked && blocked.ok === false && blocked.reason === "no-selection");

sandbox.joints[6].pushrodType = "S";
B.applyBulk({ scope: "all", footKind: "leveling", footBCount: 0 });
ok("Pushrodを維持", sandbox.joints[6].pushrodType === "S");
ok("全LEG適用後すべて Base", sandbox.legs.every(function (leg) { return L.isLeveling(leg) && L.bCount(leg) === 0; }));

B.toggleLegSelection(1);
B.toggleLegSelection(5);
B.applyBulk({ scope: "selected", footKind: "leveling", footBCount: 1 });
ok("複数ラックまたぎ変更", L.bCount(sandbox.legs[1]) === 1 && L.bCount(sandbox.legs[5]) === 1);
ok("他脚は維持", L.bCount(sandbox.legs[0]) === 0 && L.bCount(sandbox.legs[2]) === 0);

if (failed.length) {
  console.log("\nFAILED " + failed.length + "/" + (passed + failed.length));
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("\nAll " + passed + " checks passed.");
