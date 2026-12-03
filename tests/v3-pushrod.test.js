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
const rodSrc = fs.readFileSync(path.join(root, "js/app/v3-pushrod.js"), "utf8");
const catSrc = fs.readFileSync(path.join(root, "js/data/parts-catalog.js"), "utf8");
const loaderSrc = fs.readFileSync(path.join(root, "js/data/price-loader.js"), "utf8");
const estSrc = fs.readFileSync(path.join(root, "js/features/estimate.js"), "utf8");
const fileSrc = fs.readFileSync(path.join(root, "js/features/file.js"), "utf8");
const measSrc = fs.readFileSync(path.join(root, "js/ui/v3-measure.js"), "utf8");
const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
const estHtml = fs.readFileSync(path.join(root, "estimate.html"), "utf8");
const adminHtml = fs.readFileSync(path.join(root, "admin-pricing-9fd83.html"), "utf8");
const panelSrc = fs.readFileSync(path.join(root, "js/ui/v3-estimate-panel.js"), "utf8");
const delSrc = fs.readFileSync(path.join(root, "js/ui/v3-rack-delete.js"), "utf8");
const cadOpsSrc = fs.readFileSync(path.join(root, "js/ui/v3-cad-ops.js"), "utf8");
const previewSrc = fs.readFileSync(path.join(root, "js/app/drawing-preview.js"), "utf8");
const captureSrc = fs.readFileSync(path.join(root, "js/app/drawing-capture.js"), "utf8");
const mathSrc = fs.readFileSync(path.join(root, "js/app/drawing-math.js"), "utf8");
const drawingSrc = fs.readFileSync(path.join(root, "js/app/drawing.js"), "utf8");
const sheetSrc = fs.readFileSync(path.join(root, "js/app/drawing-sheet.js"), "utf8");
const orthoSrc = fs.readFileSync(path.join(root, "js/app/drawing-ortho-nav.js"), "utf8");
const drawHtml = fs.readFileSync(path.join(root, "drawing.html"), "utf8");
const poleFitSrc = fs.readFileSync(
  "C:/Users/cypress3/Desktop/cuberack-fit/beam-app/cuberack-beam-app/src/config/pole.ts",
  "utf8"
);
const dimFitSrc = fs.readFileSync(
  "C:/Users/cypress3/Desktop/cuberack-fit/beam-app/cuberack-beam-app/src/dimensionEngine.ts",
  "utf8"
);

ok("CUBERACKFIT は未変更 S 76〜95", /PUSHROD_S_MIN_MM = 76/.test(poleFitSrc) && /PUSHROD_S_MAX_MM = 95/.test(poleFitSrc));
ok("CUBERACKFIT は未変更 L 106〜125", /PUSHROD_L_MIN_MM = 106/.test(poleFitSrc) && /PUSHROD_L_MAX_MM = 125/.test(poleFitSrc));
ok("FIT は TopEnd を Pushrod と排他", dimFitSrc.indexOf("const base = eff + POLE_BOTTOM") >= 0 && dimFitSrc.indexOf("outerHMin = base + pushrodMin") >= 0);
ok("Studio 正本は組立寸法 90/120", rodSrc.indexOf("S: { min: 90, max: 120 }") >= 0 && rodSrc.indexOf("L: { min: 120, max: 150 }") >= 0);
ok("FIT の 76〜95 を Studio 正本にしない", rodSrc.indexOf("S: { min: 76, max: 95 }") < 0);
ok("部材キーは camelCase", rodSrc.indexOf('KEY_S = "pushrodS"') >= 0 && rodSrc.indexOf('KEY_L = "pushrodL"') >= 0);
ok("index が pushrod を読む", indexSrc.indexOf("js/app/v3-pushrod.js?v=20261203-v320") >= 0);
ok("ダイアログ主表示は接地面基準", rodSrc.indexOf('（組立 " + fmt(cMin)') >= 0 && rodSrc.indexOf('"最小高さ " + fmt(cMin) + " mm"') >= 0);
ok("ダイアログは共通床面を補足に残す", rodSrc.indexOf("共通床面基準 最小") >= 0);
ok("ダイアログに脚部構成を出す", rodSrc.indexOf("footDialogSummary") >= 0 && rodSrc.indexOf("標準LEGから +") >= 0);
ok("一般向けから描画長・取付基準の説明を省く", rodSrc.indexOf("描画長（最短）") < 0 && rodSrc.indexOf("取付基準面は TopCap") < 0);
ok("列の脚だけを見る", rodSrc.indexOf("columnLegForDialog") >= 0 && rodSrc.indexOf("lowestInColumn") >= 0);
ok("専用ツールバーを追加しない", indexSrc.indexOf("id=\"v3-pushrod-toolbar\"") < 0 && rodSrc.indexOf("v3-pushrod-edit") >= 0);
ok("上部設定ダイアログ", rodSrc.indexOf("上部設定") >= 0 && rodSrc.indexOf("標準 TopCap") >= 0);
ok("脚部ダイアログとラジオ16px", /#v3-pushrod-edit input\[type="radio"\]\{[\s\S]{0,180}width:16px/.test(indexSrc));
ok("汎用input指定は残す", /input, select\{\s*width:100%;\s*height:var\(--control-h\)/.test(indexSrc));
ok("閉じるは既存×ボタン", rodSrc.indexOf('class="v3-cmd-pop-x"') >= 0 && rodSrc.indexOf("v3-pushrod-close") >= 0);
ok("dblclick は Pushrod を脚部より先に見る", /v3Pushrod[\s\S]{0,180}tryOpenAtClient[\s\S]{0,400}v3LevelingFoot/.test(mainSrc));
ok("CAD joints 座標を直接足し算しない", rodSrc.indexOf("製品ワールド") >= 0 || rodSrc.indexOf("displayJoint") >= 0);
ok("有効長テーブルを変えない", !/POLE_EFFECTIVE_LENGTH_TABLE\s*=/.test(rodSrc));
ok("見積は S/L を分ける", estSrc.indexOf('pushItem("pushrodS", "Pushrod S"') >= 0 && estSrc.indexOf('pushItem("pushrodL", "Pushrod L"') >= 0);
ok("TopCap 重複計上しない", estSrc.indexOf("Pushrod 装着面は TopCap を計上しない") >= 0);
ok("単価未設定を明示", estSrc.indexOf("pushrodS") >= 0 && estHtml.indexOf("pushrodS") >= 0);
ok("価格管理のコアキーに S/L", loaderSrc.indexOf('"pushrodS", "pushrodL"') >= 0);
ok("価格管理画面がコアキーを出す", adminHtml.indexOf("CORE_PRICE_PART_KEYS") >= 0);
ok("保存に pushrodType を書く", fileSrc.indexOf("out.pushrodType = j.pushrodType") >= 0);
ok("復元で pushrodType を読む", fileSrc.indexOf("next.pushrodType = j.pushrodType") >= 0);
ok("IRON 単価 4400 をカタログに持つ", /pushrodS: \{[\s\S]*?unitPrice: 4400/.test(catSrc));
ok("IRON 重量は材質別（SUS にコピーしない）", catSrc.indexOf("unitWeightByMaterial: { IRON: 100 }") >= 0 && catSrc.indexOf("unitWeightByMaterial: { IRON: 120 }") >= 0);
ok("BS を Pushrod 材質に登録しない", /pushrodS:\s*\{\s*IRON:\s*4400,\s*SUS:\s*5750\s*\}/.test(catSrc));
ok("測定初期値は外々", /let kind = "外々"/.test(measSrc));
ok("測定開始で kind を戻さない", !/kind = "芯々"/.test(measSrc.replace(/let kind = "外々"/, "")));
ok("保存済み寸法の欠落は芯々のまま", measSrc.indexOf('KINDS.indexOf(raw.kind) >= 0 ? raw.kind : "芯々"') >= 0);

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
sandbox.joints = [];
sandbox.poles = [];
sandbox.beams = [];
sandbox.legs = [];

load("js/utils/common.js", sandbox);
load("js/app/dimension-utils.js", sandbox);
load("js/data/parts-catalog.js", sandbox);
load("js/app/order-pricing.js", sandbox);
load("js/data/price-loader.js", sandbox);
load("js/app/v3-leveling-foot.js", sandbox);
load("js/app/v3-pushrod.js", sandbox);
load("js/app/measure-product.js", sandbox);

const R = sandbox.v3Pushrod;
ok("API がある", !!(R && typeof R.geomOf === "function"));
ok("組立 S 90-120", R.ASSEMBLY.S.min === 90 && R.ASSEMBLY.S.max === 120);
ok("組立 L 120-150", R.ASSEMBLY.L.min === 120 && R.ASSEMBLY.L.max === 150);
ok("内部 RANGE S 77.1-107.1", R.RANGE.S.min === 77.1 && R.RANGE.S.max === 107.1);
ok("内部 RANGE L 107.1-137.1", R.RANGE.L.min === 107.1 && R.RANGE.L.max === 137.1);
ok("調整範囲 30", R.RANGE.S.max - R.RANGE.S.min === 30 && R.RANGE.L.max - R.RANGE.L.min === 30);

sandbox.v3ProductDraw = {
  displayJoint: function (i) { return sandbox.joints[i]; },
  mountFaceFromCenter: function () {
    const half = sandbox.getVerticalJbHalfMm();
    return Math.sqrt(half * half - 6.5 * 6.5);
  },
};

sandbox.joints = [
  { id: "j0", x: 0, y: 0, z: 0 },
  { id: "j1", x: 0, y: 218, z: 0 },
];
sandbox.poles = [{ a: 0, b: 1, lengthMm: 200 }];
sandbox.legs = [{}];

ok("上面POLEありは装着不可", R.canAttach(0) === false);
ok("最上段は装着可", R.canAttach(1) === true);

sandbox.joints[1].pushrodType = "S";
const gS = R.geomOf(1, "S");
ok("POLE200 S 最小高さ 308", gS && near(gS.hMinFloor, 308), JSON.stringify(gS && { hMin: gS.hMinFloor, hMax: gS.hMaxFloor }));
ok("POLE200 S 最大高さ 338", gS && near(gS.hMaxFloor, 338));
const fitS = R.fitOuterH(200, 1, "S");
ok("公式 POLE200 S 308〜338", fitS && near(fitS.min, 308) && near(fitS.max, 338));
ok("製品ワールドと組立式の POLE200 S が一致", gS && fitS && near(gS.hMinFloor, fitS.min) && near(gS.hMaxFloor, fitS.max));

sandbox.joints[1].pushrodType = "L";
const gL = R.geomOf(1, "L");
const fitL = R.fitOuterH(200, 1, "L");
ok("POLE200 L 最小 338", gL && near(gL.hMinFloor, 338));
ok("POLE200 L 最大 368", gL && near(gL.hMaxFloor, 368));
ok("製品ワールドと組立式の POLE200 L が一致", gL && fitL && near(gL.hMinFloor, fitL.min) && near(gL.hMaxFloor, fitL.max));

const p400S = R.fitOuterH(418.3, 1, "S");
const p400L = R.fitOuterH(418.3, 1, "L");
ok("POLE400 S 526.3〜556.3", p400S && near(p400S.min, 526.3) && near(p400S.max, 556.3));
ok("POLE400 L 556.3〜586.3", p400L && near(p400L.min, 556.3) && near(p400L.max, 586.3));

sandbox.joints = [
  { id: "j0", x: 0, y: 0, z: 0 },
  { id: "j1", x: 0, y: 218, z: 0 },
  { id: "j2", x: 0, y: 436, z: 0, pushrodType: "S" },
];
sandbox.poles = [{ a: 0, b: 1, lengthMm: 200 }, { a: 1, b: 2, lengthMm: 200 }];
const gChain = R.geomOf(2, "S");
const fitChain = R.fitOuterH(400, 2, "S");
ok("POLE200×2 S 526〜556", fitChain && near(fitChain.min, 526) && near(fitChain.max, 556));
ok("Studio 2本は製品ワールド 526", gChain && near(gChain.hMinFloor, 526), String(gChain && gChain.hMinFloor));
ok("2本 L 556〜586", (function () {
  const h = R.fitOuterH(400, 2, "L");
  return h && near(h.min, 556) && near(h.max, 586);
})());

ok("開口は φ13", R.PIPE_OD === 13);
ok("取付面から描画", gS && gS.shaftMin > 0 && gS.mountY > gS.world.y);
ok("描画長と全高を区別", gS && !near(gS.drawLen, gS.hMinFloor));

const counted = R.countParts([
  {}, { pushrodType: "S" }, { pushrodType: "S" }, { pushrodType: "L" },
]);
ok("S2 L1 集計", counted.pushrodS === 2 && counted.pushrodL === 1, JSON.stringify(counted));
ok("TopCap 判定は Pushrod で false", R.jointHasTopCap(2, function () { return true; }) === false);

const infoS = sandbox.getPartInfo("pushrodS", "IRON");
const infoL = sandbox.getPartInfo("pushrodL", "IRON");
ok("S 表示名 Pushrod S", infoS && infoS.label === "Pushrod S");
ok("L 表示名 Pushrod L", infoL && infoL.label === "Pushrod L");
ok("S IRON 単価 4400", infoS.unitPrice === 4400);
ok("L IRON 重量 120", infoL.unitWeightG === 120);
ok("S IRON 重量 100", infoS.unitWeightG === 100);
ok("0円商品にしない", infoS.unitPrice !== 0);

const infoSsus = sandbox.getPartInfo("pushrodS", "SUS");
const infoLsus = sandbox.getPartInfo("pushrodL", "SUS");
ok("S SUS 単価 5750", infoSsus && infoSsus.unitPrice === 5750);
ok("L SUS 単価 5750", infoLsus && infoLsus.unitPrice === 5750);
ok("SUS 重量は未設定", infoSsus.unitWeightG == null && infoLsus.unitWeightG == null);
ok("SUS に IRON 重量を使わない", infoSsus.unitWeightG !== 100 && infoLsus.unitWeightG !== 120);
ok("SUS 重量未設定フラグ", infoSsus.weightUnregistered === true);

const infoSbs = sandbox.getPartInfo("pushrodS", "BS");
ok("BS は選択対象外", infoSbs && infoSbs.priceUnregistered === true && infoSbs.unitPrice == null);

const pricedS = sandbox.pricePartForEstimate("pushrodS", "IRON", 1, "retail");
ok("S IRON は登録価格", pricedS && pricedS.registered === true && pricedS.unitPrice === 4400 && pricedS.sub === 4400);
const pricedSus = sandbox.pricePartForEstimate("pushrodS", "SUS", 2, "retail");
ok("S SUS は 5750×2", pricedSus && pricedSus.registered === true && pricedSus.unitPrice === 5750 && pricedSus.sub === 11500);
const pricedBs = sandbox.pricePartForEstimate("pushrodS", "BS", 1, "retail");
ok("BS を IRON 単価で確定しない", pricedBs && pricedBs.registered === false && pricedBs.unitPrice == null);

sandbox.applyPriceCatalog({
  partsCatalog: {
    pushrodS: { label: "Pushrod S", priceUnregistered: true },
    pushrodL: { label: "Pushrod L", priceUnregistered: true },
  },
  partPriceByMaterial: { pushrodS: {}, pushrodL: {} },
  _source: "remote",
});
const afterRemote = sandbox.getPartInfo("pushrodS", "IRON");
ok("Supabase 未登録はローカル公式単価を残す", afterRemote && afterRemote.unitPrice === 4400 && afterRemote.unitWeightG === 100);

sandbox.joints = [
  { id: "j0", x: 0, y: 0, z: 0 },
  { id: "j1", x: 200, y: 0, z: 0 },
  { id: "j2", x: 0, y: 218, z: 0, pushrodType: "S" },
  { id: "j3", x: 200, y: 218, z: 0, pushrodType: "S" },
];
sandbox.poles = [{ a: 0, b: 2, lengthMm: 200 }, { a: 1, b: 3, lengthMm: 200 }];
sandbox.legs = [
  { jointIndex: 0, footKind: "leveling", footBCount: 2 },
  { jointIndex: 1 },
];
sandbox.v3LevelingFoot.applyFields(sandbox.legs[0], sandbox.legs[0]);
const gFoot = R.geomOf(2, "S");
const gOther = R.geomOf(3, "S");
ok("共通床面の高さは脚延長で変わらない", gFoot && gOther && near(gFoot.hMinFloor, gOther.hMinFloor));
ok("延長脚の接地面高さだけ増える", gFoot && gFoot.hMinContact - gFoot.hMinFloor > 30);
ok("無関係な脚の延長を加算しない", gOther && near(gOther.hMinContact, gOther.hMinFloor));

// 上部設定ダイアログが参照する接地面組立高さ（既存 geom を再利用）
function expectContact(label, jointIndex, type, minH, maxH) {
  const g = R.geomOf(jointIndex, type);
  ok(label + " 最小", g && near(g.hMinContact, minH), g && g.hMinContact);
  ok(label + " 最大", g && near(g.hMaxContact, maxH), g && g.hMaxContact);
}
sandbox.joints = [{ id: "j0", x: 0, y: 0, z: 0 }];
sandbox.poles = [];
sandbox.beams = [];
sandbox.legs = [{ jointIndex: 0 }];
expectContact("JB単体 標準LEG S", 0, "S", 90, 120);
expectContact("JB単体 標準LEG L", 0, "L", 120, 150);
[[0, 95, 125, 125, 155], [1, 110, 140, 140, 170], [2, 125, 155, 155, 185], [3, 140, 170, 170, 200]].forEach(function (row) {
  sandbox.legs = [{ jointIndex: 0, footKind: "leveling", footBCount: row[0] }];
  sandbox.v3LevelingFoot.applyFields(sandbox.legs[0], sandbox.legs[0]);
  expectContact("JB単体 Base+Ext×" + row[0] + " S", 0, "S", row[1], row[2]);
  expectContact("JB単体 Base+Ext×" + row[0] + " L", 0, "L", row[3], row[4]);
});
sandbox.joints = [
  { id: "j0", x: 0, y: 0, z: 0 },
  { id: "j1", x: 0, y: 218, z: 0 },
];
sandbox.poles = [{ a: 0, b: 1, lengthMm: 200 }];
sandbox.legs = [{ jointIndex: 0 }];
expectContact("POLE200 標準LEG S", 1, "S", 308, 338);
[[0, 313, 343], [1, 328, 358], [2, 343, 373], [3, 358, 388]].forEach(function (row) {
  sandbox.legs = [{ jointIndex: 0, footKind: "leveling", footBCount: row[0] }];
  sandbox.v3LevelingFoot.applyFields(sandbox.legs[0], sandbox.legs[0]);
  expectContact("POLE200 Base+Ext×" + row[0] + " S", 1, "S", row[1], row[2]);
});

ok("旧データは TopCap", R.typeOf({}) == null);
ok("標準復帰はフィールド削除", (function () {
  const j = { pushrodType: "S" };
  R.applyFields(j, { pushrodType: null });
  return j.pushrodType == null;
})());

ok("POLE接続面はセット拒否", (function () {
  sandbox.joints = [
    { id: "a", x: 0, y: 0, z: 0 },
    { id: "b", x: 0, y: 218, z: 0 },
  ];
  sandbox.poles = [{ a: 0, b: 1, lengthMm: 200 }];
  return R.setPushrod(0, { pushrodType: "S" }, { skipHistory: true }) === false;
})());

sandbox.joints = [
  { id: "j0", x: 0, y: 0, z: 0 },
  { id: "j1", x: 0, y: 218, z: 0, pushrodType: "S" },
];
sandbox.poles = [{ a: 0, b: 1, lengthMm: 200 }];
sandbox.legs = [{ jointIndex: 0 }];
const ovS = R.overallOuterHeight();
ok("全体外寸 S は 308〜338", ovS && near(ovS.min, 308) && near(ovS.max, 338), JSON.stringify(ovS));
sandbox.joints[1].pushrodType = "L";
const ovL = R.overallOuterHeight();
ok("全体外寸 L は 338〜368", ovL && near(ovL.min, 338) && near(ovL.max, 368), JSON.stringify(ovL));
ok("Pushrodなしは範囲を出さない", (function () {
  sandbox.joints[1].pushrodType = null;
  return R.overallOuterHeight() == null;
})());

ok("見積は即再集計", rodSrc.indexOf("calcAndRenderEstimate") >= 0);
ok("見積パネルは開くたび再計算", panelSrc.indexOf("if (lines().length) return") < 0);
ok("未設定でも印刷用見積を開く", estSrc.indexOf("if (payload && payload.incomplete) return false") < 0);
ok("パネルは単価未設定と書く", panelSrc.indexOf("単価未設定") >= 0);
ok("図面スナップショットに調整帯を入れない", rodSrc.indexOf("if (range) out.push(range)") < 0 && previewSrc.indexOf('g.kind === "pushrodRange"') >= 0);
ok("図面はシャフトとパッドを出す", rodSrc.indexOf('dump("pushrodShaft"') >= 0 && rodSrc.indexOf('dump("pushrodPad"') >= 0);
ok("キャプチャは実メッシュで箱を拡げる", captureSrc.indexOf("expandBox") >= 0 && captureSrc.indexOf("setRangeVisible(false)") >= 0);
ok("図面外寸も Pushrod 範囲を使う", mathSrc.indexOf("overallOuterHeight") >= 0);
ok("図面ウィンドウは CAD の Htext を落とさない", mathSrc.indexOf("hasPushrod") >= 0 && mathSrc.indexOf("p.overall.Htext") >= 0);
ok("図面 payload に pushrodType を載せる", mainSrc.indexOf("out.pushrodType = j.pushrodType") >= 0);
ok("図面UVは preview.box を含む", drawingSrc.indexOf("payload.preview && payload.preview.box") >= 0);
ok("正投影の印刷パスに Pushrod を描く", drawingSrc.indexOf('g.kind.indexOf("pushrod")') >= 0);
ok("図面HTMLキャッシュ rod10", drawHtml.indexOf("drawing-sheet.js?v=20261203-v320") >= 0 && drawHtml.indexOf("drawing.js?v=20261203-v320") >= 0);
ok("preview meshes がある画面は 2D 部材を重ねない", sheetSrc.indexOf("hasMeshes") >= 0 && orthoSrc.indexOf("function overlayReady") >= 0);
ok("見積は未設定重量を0g確定しない", estHtml.indexOf("算出不可（未設定あり）") >= 0);
ok("ローダーは公式 Pushrod を保護", loaderSrc.indexOf("preserveBundledOfficialPushrod") >= 0);
ok("pickAt が Pushrod を拾う", cadOpsSrc.indexOf("meshesForPick") >= 0 && cadOpsSrc.indexOf("classifyMesh") >= 0);
ok("ラック削除は本体と Pushrod を同一ラックに解決", delSrc.indexOf("jointIndexFromPick") >= 0 && delSrc.indexOf("groupsForJoints") >= 0);
ok("削除ハイライトに Pushrod を含める", mainSrc.indexOf("groupsForJoints") >= 0);

if (failed.length) {
  console.log("\nFAILED " + failed.length + "/" + (passed + failed.length));
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("\nAll " + passed + " checks passed.");
