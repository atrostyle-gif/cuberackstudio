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

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

const indexSrc = read("index.html");
const drawHtml = read("drawing.html");
const mainSrc = read("main.js");
const drawSrc = read("js/app/drawing.js");
const captureSrc = read("js/app/drawing-capture.js");
const previewSrc = read("js/app/drawing-preview.js");
const sheetSrc = read("js/app/drawing-sheet.js");
const handoffSrc = read("js/app/drawing-handoff.js");
const footSrc = read("js/app/v3-leveling-foot.js");
const measSrc = read("js/ui/v3-measure.js");
const rodSrc = read("js/app/v3-pushrod.js");
const poolSrc = read("js/core/v3-instance-pool.js");
const prodSrc = read("js/app/v3-product-draw.js");
const estSrc = read("js/features/estimate.js");
const boardsSrc = read("js/parts/boards.js");
const structSrc = fs.existsSync(path.join(root, "js/app/v3-structures.js"))
  ? read("js/app/v3-structures.js")
  : "";

ok("キャッシュ shelf2 drawing", drawHtml.indexOf("drawing.js?v=20261204-v321") >= 0
  && drawHtml.indexOf("drawing-handoff.js?v=20261204-v321") >= 0
  && drawHtml.indexOf("drawing-preview.js?v=20261204-v321") >= 0
  && drawHtml.indexOf("drawing-sheet.js?v=20261204-v321") >= 0);
ok("キャッシュ shelf2 CAD", indexSrc.indexOf("main.js?v=20261204-v321") >= 0
  && indexSrc.indexOf("drawing-capture.js?v=20261204-v321") >= 0
  && indexSrc.indexOf("v3-measure.js?v=20261204-v321") >= 0
  && indexSrc.indexOf("v3-leveling-foot.js?v=20261204-v321") >= 0);

ok("初回は named window を replace", mainSrc.indexOf("location.replace") >= 0 && mainSrc.indexOf("navigateDrawingWindow") >= 0);
ok("BroadcastChannel RELOAD", mainSrc.indexOf("CUBERACK_DRAWING_RELOAD") >= 0 && drawSrc.indexOf("CUBERACK_DRAWING_RELOAD") >= 0);
ok("opener 新payloadをURL不一致でも受理", drawSrc.indexOf("fromOpener") >= 0);
ok("capture 前に製品実寸同期", captureSrc.indexOf("function syncDrawingSource") >= 0
  && captureSrc.indexOf("applyNow") >= 0
  && mainSrc.indexOf("syncDrawingSource") >= 0);
ok("handoff envelope を維持", handoffSrc.indexOf("__cr_drawing_handoff") >= 0
  && handoffSrc.indexOf("requestId") >= 0
  && handoffSrc.indexOf("generatedAt") >= 0);
ok("meshes がある画面は 2D 部材を重ねない", sheetSrc.indexOf("hasMeshes") >= 0 && previewSrc.indexOf("hasMeshes") >= 0
  && sheetSrc.indexOf("_skipOrthoMembers = !printing") >= 0);

ok("範囲寸法 geom を extras に入れる", captureSrc.indexOf("drawingGeom") >= 0 && captureSrc.indexOf("geom: geom") >= 0);
ok("CAD drawingGeom", measSrc.indexOf("function drawingGeom") >= 0 && measSrc.indexOf("drawingGeom: drawingGeom") >= 0);
ok("図面が保存寸法線を描く", drawSrc.indexOf("savedMeasures") >= 0 && drawSrc.indexOf("measureAxisVisible") >= 0);
ok("範囲は破線補足", drawSrc.indexOf("dashed: true") >= 0 && drawSrc.indexOf("308.0") < 0);
ok("非表示寸法は描かない", /savedMeasures[\s\S]{0,400}visible === false/.test(drawSrc));
ok("単一寸法の drawDimLine を再利用", drawSrc.indexOf("function drawDimLine") >= 0);
ok("寸法パネルも維持", sheetSrc.indexOf("payload.measures") >= 0);

ok("フット snapshot を preview に入れる", captureSrc.indexOf("v3LevelingFoot.exportSnapshot") >= 0);
ok("フット expandBox", captureSrc.indexOf("v3LevelingFoot.expandBox") >= 0 && footSrc.indexOf("function expandBox") >= 0);
ok("preview geom に Base/Extension", previewSrc.indexOf('kind === "footABase"') >= 0
  && previewSrc.indexOf('kind === "footACone"') >= 0
  && previewSrc.indexOf('kind === "footB"') >= 0);
ok("正投影で leveling 標準LEGを重ねない", drawSrc.indexOf('lg.footKind === "leveling"') >= 0
  && drawSrc.indexOf("continue") >= 0);
ok("正投影で foot グループを描く", drawSrc.indexOf('g.kind !== "footABase"') >= 0 && drawSrc.indexOf("footSegs") >= 0);
ok("正式寸法を変えない", footSrc.indexOf("A_EXTEND_MM = 5") >= 0
  && footSrc.indexOf("B_BODY_H = 15") >= 0
  && rodSrc.indexOf("S: { min: 90, max: 120 }") >= 0);

ok("監査 JB: pool joint + 図面 joint", poolSrc.indexOf('kind === "joint"') >= 0 && drawSrc.indexOf('kind: "joint"') >= 0);
ok("監査 BEAM/POLE: pool + 図面 seg", poolSrc.indexOf('kind === "pole"') >= 0 && drawSrc.indexOf('pushSeg("beam"') >= 0 && drawSrc.indexOf('pushSeg("pole"') >= 0);
ok("監査 LEG: pool legBase/Cone", poolSrc.indexOf("legBase") >= 0 && previewSrc.indexOf('kind === "legBase"') >= 0);
ok("監査 SideCap/TopCap: exportCapSnapshot", prodSrc.indexOf("function exportCapSnapshot") >= 0 && captureSrc.indexOf("exportCapSnapshot") >= 0);
ok("監査 Pushrod: exportSnapshot", rodSrc.indexOf("function exportSnapshot") >= 0 && captureSrc.indexOf("v3Pushrod.exportSnapshot") >= 0);
ok("監査 棚板: exportSnapshot + capture + preview + 2D", boardsSrc.indexOf("function exportSnapshot") >= 0
  && boardsSrc.indexOf('kind: "shelfBoard"') >= 0
  && captureSrc.indexOf("v3ShelfProduct.exportSnapshot") >= 0
  && previewSrc.indexOf('kind === "shelfBoard"') >= 0
  && drawSrc.indexOf('g.kind !== "shelfBoard"') >= 0
  && estSrc.indexOf("shelfBoard_") >= 0);
ok("監査 壁面パネルは見積BOMのみ", captureSrc.indexOf("wallPanel") < 0
  && boardsSrc.indexOf("window.panels") >= 0
  && !/exportSnapshot[\s\S]{0,800}window\.panels/.test(boardsSrc)
  && estSrc.indexOf("wallPanel_") >= 0);
ok("監査 外部構造物を図面に勝手に出さない", captureSrc.indexOf("v3Structures") < 0 && (!structSrc || structSrc.indexOf("exportSnapshot") < 0));
ok("監査 部材一覧に Base/Extension", estSrc.indexOf("LevelingFoot_Base") >= 0 && estSrc.indexOf("LevelingFoot_Extension") >= 0);

const sandbox = { console: console, window: {}, globalThis: null };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.runInNewContext(handoffSrc, sandbox, { filename: "drawing-handoff.js" });
const H = sandbox.v3DrawingHandoff;
const now = 1_800_000_000_000;
const env = {
  requestId: "drw-new",
  generatedAt: now - 500,
  payload: { joints: [{ x: 1, y: 2, z: 3 }], beams: [], poles: [], legs: [] },
};
ok("URL一致は引き続き受理", H.shouldAcceptHandoff(env, { urlRequestId: "drw-new", now: now }) === true);
ok("URL不一致の LS は拒否（boot）", H.shouldAcceptHandoff(env, { urlRequestId: "drw-old", now: now }) === false);
ok("KEY を変えない", H.KEY === "__cr_drawing_handoff");

if (failed.length) {
  console.log("\nFAILED " + failed.length + "/" + (passed + failed.length));
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("\nAll " + passed + " checks passed.");
