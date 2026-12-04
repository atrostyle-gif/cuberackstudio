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
const footSrc = fs.readFileSync(path.join(root, "js/app/v3-leveling-foot.js"), "utf8");
const catSrc = fs.readFileSync(path.join(root, "js/data/parts-catalog.js"), "utf8");
const loaderSrc = fs.readFileSync(path.join(root, "js/data/price-loader.js"), "utf8");
const estSrc = fs.readFileSync(path.join(root, "js/features/estimate.js"), "utf8");
const fileSrc = fs.readFileSync(path.join(root, "js/features/file.js"), "utf8");
const drawSrc = fs.readFileSync(path.join(root, "js/app/v3-product-draw.js"), "utf8");
const dimSrc = fs.readFileSync(path.join(root, "js/app/dimension-utils.js"), "utf8");
const measSrc = fs.readFileSync(path.join(root, "js/app/measure-product.js"), "utf8");
const estHtml = fs.readFileSync(path.join(root, "estimate.html"), "utf8");
const adminHtml = fs.readFileSync(path.join(root, "admin-pricing-9fd83.html"), "utf8");

ok("部材キーは camelCase", footSrc.indexOf('KEY_A = "levelingFootA"') >= 0 && footSrc.indexOf('KEY_B = "levelingFootB"') >= 0);
ok("snake_case キーは使わない", footSrc.indexOf("leveling_foot_a") < 0 && catSrc.indexOf("leveling_foot_a") < 0);
ok("index が leveling-foot を読む", indexSrc.indexOf("js/app/v3-leveling-foot.js?v=20261204-v321") >= 0);
ok("脚エディタは preferLeg しない", footSrc.indexOf("preferLeg: false") >= 0 && footSrc.indexOf("preferLeg: true") < 0);
ok("脚付きJBを脚編集へ奪わない", footSrc.indexOf("hasLegAtJoint") < 0 || !/tryOpenAtClient[\s\S]*hasLegAtJoint/.test(footSrc));
ok("図面用 exportSnapshot", footSrc.indexOf("function exportSnapshot") >= 0 && footSrc.indexOf('"footABase"') >= 0 && footSrc.indexOf('"footB"') >= 0);
ok("図面用 expandBox", footSrc.indexOf("function expandBox") >= 0);
ok("専用ツールバーを追加しない", indexSrc.indexOf("id=\"v3-foot-toolbar\"") < 0 && footSrc.indexOf("v3-foot-edit") >= 0);
ok("脚部CSSはダイアログ内限定", indexSrc.indexOf("#v3-foot-edit input[type=\"radio\"]") >= 0);
ok("ラジオは16px", /#v3-foot-edit input\[type="radio"\]\{[\s\S]{0,180}width:16px/.test(indexSrc));
ok("汎用input指定は残す", /input, select\{\s*width:100%;\s*height:var\(--control-h\)/.test(indexSrc));
ok("閉じるは既存×ボタン", footSrc.indexOf('class="v3-cmd-pop-x"') >= 0 && footSrc.indexOf("v3-foot-close") >= 0);
ok("Extension 連結数", footSrc.indexOf("Extension 連結数") >= 0 && footSrc.indexOf("Bパーツ連結数") < 0);
ok("B数量はステッパー", footSrc.indexOf("v3-foot-b-minus") >= 0 && footSrc.indexOf("v3-foot-b-plus") >= 0);
ok("即時反映を維持", footSrc.indexOf("addEventListener(\"change\", onEditChange)") >= 0 && footSrc.indexOf("addEventListener(\"input\", onEditChange)") >= 0);
ok("CAD joints を書き換えない", !/joints\s*\[/.test(footSrc));
ok("LOOP_TABLE_EPS を変えない", /const LOOP_TABLE_EPS_MM = 0\.2/.test(measSrc));
ok("getProductFloorYMm を変えない", dimSrc.indexOf("return window.getFloorYFromBottomJointMm(0)") >= 0);
ok("見積は LEG を置き換える", estSrc.indexOf('pushItem("levelingFootA"') >= 0 && estSrc.indexOf('pushItem("leg"') >= 0);
ok("LegBoss は残す", estSrc.indexOf("legBoss は脚の組付け小物") >= 0);
ok("単価未設定を明示", estSrc.indexOf('"単価未設定"') >= 0 && estHtml.indexOf("単価未設定") >= 0);
ok("価格管理のコアキーに A/B", loaderSrc.indexOf('"levelingFootA", "levelingFootB"') >= 0);
ok("価格管理画面がコアキーを出す", adminHtml.indexOf("CORE_PRICE_PART_KEYS") >= 0);
ok("保存に footKind を書く", fileSrc.indexOf("out.footKind = \"leveling\"") >= 0);
ok("復元で applyFields", fileSrc.indexOf("v3LevelingFoot.applyFields") >= 0);
ok("製品描画はレベリング group をスキップ再マップ", drawSrc.indexOf("v3Leveling") >= 0 && drawSrc.indexOf("placeAtJoint") >= 0);
ok("仮の単価を正本にしない", /levelingFootA: \{[\s\S]*?priceUnregistered: true/.test(catSrc));
ok("A 確定重量 40g", /levelingFootA: \{[\s\S]*?unitWeightG: 40[\s\S]*?unitWeightByMaterial: \{ IRON: 40 \}/.test(catSrc));
ok("B 確定重量 55g", /levelingFootB: \{[\s\S]*?unitWeightG: 55[\s\S]*?unitWeightByMaterial: \{ IRON: 55 \}/.test(catSrc));
ok("ローダーは確定重量を保護", loaderSrc.indexOf("preserveBundledOfficialLevelingFootWeights") >= 0);
ok("キャッシュ footw", indexSrc.indexOf("parts-catalog.js?v=20261203-footw") >= 0 && indexSrc.indexOf("price-loader.js?v=20261203-footw") >= 0);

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
        querySelector: function () { return { addEventListener: function () {}, value: "0" }; },
        querySelectorAll: function () { return []; },
        setAttribute: function () {},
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
};
sandbox.window = sandbox;
sandbox.global = sandbox;

load("js/utils/common.js", sandbox);
load("js/app/dimension-utils.js", sandbox);
load("js/data/parts-catalog.js", sandbox);
load("js/app/order-pricing.js", sandbox);
load("js/data/price-loader.js", sandbox);
load("js/app/v3-leveling-foot.js", sandbox);
load("js/app/measure-product.js", sandbox);

const F = sandbox.v3LevelingFoot;
ok("API がある", !!(F && typeof F.extensionMm === "function"));
ok("グリッド床面は -22", near(sandbox.getProductFloorYMm(), -22));
ok("標準接地面 22", near(sandbox.getFloorToBottomJbCenterMm(), 22));

const std = {};
const a0 = { footKind: "leveling", footBCount: 0 };
const a1 = { footKind: "leveling", footBCount: 1 };
const a2 = { footKind: "leveling", footBCount: 2 };
const a3 = { footKind: "leveling", footBCount: 3 };

ok("標準 延長0", F.extensionMm(std) === 0);
ok("Aのみ 延長5", F.extensionMm(a0) === 5);
ok("A+B1 延長20", F.extensionMm(a1) === 20);
ok("A+B2 延長35", F.extensionMm(a2) === 35);
ok("A+B3 延長50", F.extensionMm(a3) === 50);

ok("標準 接地面22", F.contactFromJbCenterMm(std) === 22);
ok("Aのみ 接地面27", F.contactFromJbCenterMm(a0) === 27);
ok("A+B1 接地面42", F.contactFromJbCenterMm(a1) === 42);
ok("A+B2 接地面57", F.contactFromJbCenterMm(a2) === 57);
ok("A+B3 接地面72", F.contactFromJbCenterMm(a3) === 72);

ok("B負数は0", F.bCount({ footKind: "leveling", footBCount: -3 }) === 0);
ok("標準に戻すと A/B 削除", (function () {
  const leg = { footKind: "leveling", footBCount: 2, material: "IRON" };
  F.applyFields(leg, { footKind: "standard", footBCount: 0 });
  return leg.footKind == null && leg.footBCount == null;
})());

const mixed = [
  {}, {}, {}, {},
  { footKind: "leveling", footBCount: 2 },
  { footKind: "leveling", footBCount: 2 },
];
const counted = F.countParts(mixed);
ok("6本脚 LEG4 / A2 / B4", counted.leg === 4 && counted.levelingFootA === 2 && counted.levelingFootB === 4, JSON.stringify(counted));
ok("LegBoss は6", counted.legBoss === 6);
ok("最大延長35", F.maxExtensionMm(mixed) === 35);
ok("最大接地面57", F.maxContactMm(mixed) === 57);

const old = F.fieldsFromRaw({ jointIndex: 0, material: "IRON" });
ok("旧保存は標準LEG", old.footKind === "standard" && old.footBCount === 0);

const snapStd = F.snapshotFields({ jointIndex: 1 });
ok("標準は保存フィールド無し", snapStd == null);
const snapLv = F.snapshotFields({ footKind: "leveling", footBCount: 2 });
ok("レベリングは保存する", snapLv && snapLv.footKind === "leveling" && snapLv.footBCount === 2);

const infoA = sandbox.getPartInfo("levelingFootA", "IRON");
const infoB = sandbox.getPartInfo("levelingFootB", "IRON");
ok("A 表示名は LevelingFoot_Base", infoA && infoA.label === "LevelingFoot_Base");
ok("B 表示名は LevelingFoot_Extension", infoB && infoB.label === "LevelingFoot_Extension");
ok("見積の表示名も正式名称", estSrc.indexOf('pushItem("levelingFootA", "LevelingFoot_Base"') >= 0 && estSrc.indexOf('pushItem("levelingFootB", "LevelingFoot_Extension"') >= 0);
ok("部品表の表示名も正式名称", fs.readFileSync(path.join(root, "js/app/drawing-capture.js"), "utf8").indexOf('name: "LevelingFoot_Base"') >= 0);
ok("A は IRON only", !!(infoA && infoA.ironOnly));
ok("B は IRON only", !!(infoB && infoB.ironOnly));
ok("A 単価は null", infoA.unitPrice == null);
ok("A 重量は 40", infoA.unitWeightG === 40);
ok("B 重量は 55", infoB.unitWeightG === 55);
ok("A 重量未設定ではない", infoA.weightUnregistered !== true);
ok("B 重量未設定ではない", infoB.weightUnregistered !== true);
ok("A は 0円商品ではない", infoA.unitPrice !== 0);
ok("BS に IRON 重量を使わない", sandbox.getPartInfo("levelingFootA", "BS").unitWeightG == null);

function footWeightG(list) {
  const c = F.countParts(list);
  const a = sandbox.getPartInfo("levelingFootA", "IRON").unitWeightG;
  const b = sandbox.getPartInfo("levelingFootB", "IRON").unitWeightG;
  return c.levelingFootA * a + c.levelingFootB * b;
}
ok("Baseのみ 40g", footWeightG([{ footKind: "leveling", footBCount: 0 }]) === 40);
ok("Base+Ext1 95g", footWeightG([{ footKind: "leveling", footBCount: 1 }]) === 95);
ok("Base+Ext2 150g", footWeightG([{ footKind: "leveling", footBCount: 2 }]) === 150);
ok("Base+Ext3 205g", footWeightG([{ footKind: "leveling", footBCount: 3 }]) === 205);
ok("複数脚 Base×2+Ext×3 = 245g", footWeightG([
  { footKind: "leveling", footBCount: 1 },
  { footKind: "leveling", footBCount: 2 },
]) === 40 * 2 + 55 * 3);
ok("標準LEG混在では LEG 重量をフット側に足さない", (function () {
  const c = F.countParts([{}, { footKind: "leveling", footBCount: 1 }]);
  return c.leg === 1 && c.levelingFootA === 1 && c.levelingFootB === 1
    && footWeightG([{}, { footKind: "leveling", footBCount: 1 }]) === 95;
})());

const pricedA = sandbox.pricePartForEstimate("levelingFootA", "IRON", 1, "retail");
ok("A は未登録価格", pricedA && pricedA.registered === false && pricedA.unitPrice == null && pricedA.sub == null);
ok("A を 0円で確定しない", pricedA.sub !== 0);
ok("単価未登録でも重量は使える", infoA.unitPrice == null && infoA.unitWeightG === 40);

const pricedLeg = sandbox.pricePartForEstimate("leg", "IRON", 1, "retail");
ok("標準LEG は登録価格のまま", pricedLeg && pricedLeg.registered === true && pricedLeg.unitPrice > 0);

const pricedBs = sandbox.pricePartForEstimate("levelingFootA", "BS", 1, "retail");
ok("IRON以外を誤適用しない", pricedBs && pricedBs.registered === false);

sandbox.applyPriceCatalog({
  partsCatalog: {
    levelingFootA: { label: "LevelingFoot_Base", priceUnregistered: true, unitWeightG: 0 },
    levelingFootB: { label: "LevelingFoot_Extension", priceUnregistered: true },
  },
  partPriceByMaterial: { levelingFootA: {}, levelingFootB: {} },
  _source: "remote",
});
const afterRemoteA = sandbox.getPartInfo("levelingFootA", "IRON");
const afterRemoteB = sandbox.getPartInfo("levelingFootB", "IRON");
ok("リモートstubでも A 重量40を残す", afterRemoteA && afterRemoteA.unitWeightG === 40 && afterRemoteA.unitPrice == null);
ok("リモートstubでも B 重量55を残す", afterRemoteB && afterRemoteB.unitWeightG === 55 && afterRemoteB.unitPrice == null);

sandbox.legs = mixed;
ok("混在時の最大延長ヘルパ", sandbox.getRackFootExtensionMaxMm() === 35);

sandbox.joints = [
  { id: "j0", x: 0, y: 0, z: 0 },
  { id: "j1", x: 400, y: 0, z: 0 },
];
sandbox.beams = [{ id: "b0", a: 0, b: 1, lengthMm: 400 }];
sandbox.poles = [];
const P = sandbox.v3MeasureProduct;
ok("測定API", !!(P && typeof P.productExtent === "function"));

function legLive(jointIndex, data) {
  return { kind: "leg", jointIndex: jointIndex, data: data, index: 0 };
}
const extStd = P.productExtent(legLive(0, {}), "y");
ok("測定 標準LEG 接地面22", extStd && extStd.ok && near(extStd.min, 0 - 22), JSON.stringify(extStd));
const extA2 = P.productExtent(legLive(0, a2), "y");
ok("測定 A+B2 接地面57", extA2 && extA2.ok && near(extA2.min, 0 - 57), JSON.stringify(extA2));

const cols = sandbox.collectVerticalPoleSkuColumns(
  [{ x: 0, y: 0, z: 0 }, { x: 0, y: 654, z: 0 }],
  [{ a: 0, b: 1, lengthMm: 600 }]
);
sandbox.legs = [{}];
const sumStd = sandbox.summarizeRackProductHeightMm(cols, true, true);
ok("標準列の外寸は既存688", sumStd && sumStd.unique && near(sumStd.value, 688), JSON.stringify(sumStd));

sandbox.legs = mixed;
const sumMix = sandbox.summarizeRackProductHeightMm(cols, true, true);
ok("混在列は最大+35", sumMix && !sumMix.unique && near(sumMix.max, 688 + 35) && near(sumMix.min, 688), JSON.stringify(sumMix));

ok("A本体 17.5", F.A_BODY_H === 17.5);
ok("B本体 15", F.B_BODY_H === 15);
ok("外径 25", F.OD_MM === 25);
ok("UI B上限は安全上限であり製品仕様ではない", F.UI_B_MAX === 20 && footSrc.indexOf("UI_B_MAX") >= 0);

sandbox.legs = [{ jointIndex: 0, footKind: "leveling", footBCount: 2 }];
sandbox.hasLegAtJoint = function () { return true; };
let lastPickOpts = null;
sandbox.v3CadOps = {
  pickAt: function (_x, _y, opts) {
    lastPickOpts = opts;
    return { kind: "joint", index: 0 };
  },
};
ok("JBヒットでは脚エディタを開かない", F.tryOpenAtClient(10, 10) === false);
ok("脚ピックは preferLeg なし", lastPickOpts && lastPickOpts.includeLeg === true && lastPickOpts.preferLeg === false);

if (failed.length) {
  console.log("\nFAILED " + failed.length + "/" + (passed + failed.length));
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("\nAll " + passed + " checks passed.");
