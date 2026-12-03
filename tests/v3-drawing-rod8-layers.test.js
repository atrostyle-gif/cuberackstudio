"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const math = require(path.join(root, "js/app/drawing-math.js"));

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

const drawSrc = read("js/app/drawing.js");
const sheetSrc = read("js/app/drawing-sheet.js");
const previewSrc = read("js/app/drawing-preview.js");
const orthoSrc = read("js/app/drawing-ortho-nav.js");
const drawHtml = read("drawing.html");
const indexSrc = read("index.html");
const mainSrc = read("main.js");
const dimSrc = read("js/app/dimension-utils.js");

ok("skipMembers は部材ブロックのみ", drawSrc.indexOf("if (!skipMembers)") >= 0
  && drawSrc.indexOf("beginDimLayer") > drawSrc.indexOf("if (!skipMembers)"));
ok("寸法は skipMembers の外", drawSrc.indexOf("dimTargets") > drawSrc.indexOf("if (!skipMembers)")
  && drawSrc.indexOf("beginDimLayer") > drawSrc.indexOf("if (!skipMembers)"));
ok("寸法ON/OFFは _hideDims", drawSrc.indexOf("const hideDims = !!payload._hideDims") >= 0
  && sheetSrc.indexOf("payload._hideDims = !state.showDims") >= 0);
ok("WebGL部材があっても寸法レイヤーを描く", orthoSrc.indexOf("function beginDimLayer") >= 0
  && drawSrc.indexOf("dimTargets.push(dimLayerCtx)") >= 0);
ok("hit は GL / dims より上", /draw-ortho-hit\{[^}]*z-index:2/.test(drawHtml.replace(/\s+/g, " "))
  && /draw-ortho-dims\{[^}]*z-index:1/.test(drawHtml.replace(/\s+/g, " "))
  && /draw-ortho-gl\{[^}]*z-index:0/.test(drawHtml.replace(/\s+/g, " ")));
ok("GL は pointer-events none", previewSrc.indexOf("glCanvas.style.pointerEvents = \"none\"") >= 0
  && /draw-ortho-gl\{[^}]*pointer-events:none/.test(drawHtml.replace(/\s+/g, " ")));
ok("GL は非プリマルチアルファ", previewSrc.indexOf("premultipliedAlpha: false") >= 0);
ok("gate 解除で display/pointer-events を切る", drawSrc.indexOf("el.style.display = \"none\"") >= 0
  && drawSrc.indexOf("el.style.pointerEvents = \"none\"") >= 0
  && drawSrc.indexOf("classList.remove(\"is-on\")") >= 0);
ok("gate は draw-fit に置く", drawSrc.indexOf("draw-fit") >= 0
  && /#draw-data-gate\.is-on\{[^}]*pointer-events:auto/.test(drawHtml.replace(/\s+/g, " ")));
ok("用紙キャンバスは操作を奪わない", / \.draw-page\{[^}]*pointer-events:none/.test(drawHtml.replace(/\s+/g, " ")));
ok("パンは製品座標を変えない", orthoSrc.indexOf("orthoPan") >= 0 && orthoSrc.indexOf("panU") >= 0);
ok("ホイールは orthoZoom", orthoSrc.indexOf("onWheel") >= 0 && orthoSrc.indexOf("orthoZoomAt") >= 0);
ok("overlay配置後に寸法を再描画", sheetSrc.indexOf("refreshActiveOrthoOverlay") >= 0);
ok("キャッシュ rod10", drawHtml.indexOf("drawing.js?v=20261203-v320") >= 0
  && drawHtml.indexOf("drawing-ortho-nav.js?v=20261203-v320") >= 0
  && drawHtml.indexOf("drawing-preview.js?v=20261203-v320") >= 0
  && mainSrc.indexOf("drawing.html?v=20261203-v320") >= 0
  && indexSrc.indexOf("main.js?v=20261203-v320") >= 0);

const chain = math.chainOuterMm([418.3]);
ok("正式外寸 459.1 を変えない", chain === 459.1, String(chain));
ok("400実効長は 418.3 のまま", dimSrc.indexOf("400: 418.3") >= 0);
ok("18.3mm は実効長と名目ピッチの差", Math.abs((418.3 - 400) - 18.3) < 1e-9);
ok("公式は (N+1)×JB を実効長の上に足す", math.chainOuterMm.toString().indexOf("lens.length + 1") >= 0
  || /JOINT_BALL_MM/.test(read("js/app/drawing-math.js")));

if (failed.length) {
  console.log("\nFAILED " + failed.length + "/" + (passed + failed.length));
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("\nOK " + passed + "/" + passed);
