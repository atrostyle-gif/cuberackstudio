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
const orthoSrc = read("js/app/drawing-ortho-nav.js");
const isoSrc = read("js/app/drawing-iso-nav.js");
const captureSrc = read("js/app/drawing-capture.js");
const mathSrc = read("js/app/drawing-math.js");
const drawHtml = read("drawing.html");
const indexSrc = read("index.html");
const mainSrc = read("main.js");

ok("正面Hヒットが未定義 pBottom3D を参照しない", drawSrc.indexOf("pBottom3D") < 0 && drawSrc.indexOf("pTop3D") < 0);
ok("寸法ヒット例外でパンを落とさない", drawSrc.indexOf("catch (eHit)") >= 0 && orthoSrc.indexOf("catch (eHit)") >= 0);
ok("製品ワールド関節を extras に入れる", captureSrc.indexOf("function exportWorldJoints") >= 0
  && captureSrc.indexOf("worldJoints: exportWorldJoints()") >= 0
  && captureSrc.indexOf("worldJoints: worldJs") >= 0);
ok("図面は worldJoints を優先投影", drawSrc.indexOf("function drawingJoints") >= 0
  && mathSrc.indexOf("p.worldJoints") >= 0);
ok("18.3mm の帳尻加算をしない", !/\bx0\s*[+\-]=\s*18\.3/.test(mathSrc)
  && !/\+ MEASURE_JB_HORZ/.test(mathSrc)
  && captureSrc.indexOf("exportWorldJoints") >= 0);

const cad400 = {
  joints: [{ x: 0, y: 0, z: 0 }, { x: 400, y: 0, z: 0 }, { x: 0, y: 0, z: 400 }, { x: 400, y: 0, z: 400 }],
  overall: { W: 459.1, D: 459.1 },
  overallDatums: { y0: -22, y1: 200 },
};
const old = math.overallDatums(cad400);
ok("名目0-400の旧配置は中心ずれ", Math.abs(old.x0 - (-29.55)) < 1e-6 && Math.abs(old.x1 - 429.55) < 1e-6, String(old.x0) + ".." + String(old.x1));

const beam400 = math.overallDatums({
  joints: cad400.joints,
  worldJoints: [{ x: 0, y: 0, z: 0 }, { x: 436.6, y: 0, z: 0 }, { x: 0, y: 0, z: 436.6 }, { x: 436.6, y: 0, z: 436.6 }],
  overall: { W: 459.1, D: 459.1 },
  overallDatums: { y0: -22, y1: 200 },
});
const beam200x2 = math.overallDatums({
  joints: [{ x: 0, y: 0, z: 0 }, { x: 200, y: 0, z: 0 }, { x: 400, y: 0, z: 0 }, { x: 0, y: 0, z: 400 }],
  worldJoints: [{ x: 0, y: 0, z: 0 }, { x: 218.3, y: 0, z: 0 }, { x: 436.6, y: 0, z: 0 }, { x: 0, y: 0, z: 436.6 }],
  overall: { W: 459.1, D: 459.1 },
  overallDatums: { y0: -22, y1: 200 },
});
ok("BEAM400×1 正式外寸は 459.1", Math.abs((beam400.x1 - beam400.x0) - 459.1) < 1e-6, String(beam400.x1 - beam400.x0));
ok("BEAM200×2 正式外寸は同じ 459.1", Math.abs((beam200x2.x1 - beam200x2.x0) - 459.1) < 1e-6);
ok("BEAM400 と BEAM200×2 の基準点が一致", Math.abs(beam400.x0 - beam200x2.x0) < 1e-6 && Math.abs(beam400.x1 - beam200x2.x1) < 1e-6);
ok("製品実寸中心に正式外寸を置く", Math.abs(beam400.x0 - (-11.25)) < 1e-6 && Math.abs(beam400.x1 - 447.85) < 1e-6, String(beam400.x0) + ".." + String(beam400.x1));
ok("名目中心のずれを採用しない", Math.abs(beam400.x0 - old.x0) > 10);
ok("公式外寸計算は変えない", Math.abs(math.chainOuterMm([418.3]) - 459.1) < 1e-9 && Math.abs(math.chainOuterMm([200, 200]) - 459.1) < 1e-9);

ok("3Dズームは deltaMode を正規化", isoSrc.indexOf("function wheelDeltaY") >= 0 && isoSrc.indexOf("deltaMode") >= 0);
ok("3Dズームは rAF にまとめる", isoSrc.indexOf("requestAnimationFrame(flushWheel)") >= 0);
ok("ローカルWebGL中は CAD再キャプチャしない", isoSrc.indexOf("if (!canLocal()) scheduleHigh()") >= 0);
ok("ローカル中は CAD view で上書きしない", isoSrc.indexOf("if (nextView && !canLocal()) view = nextView") >= 0);
ok("正投影ズーム処理は残す", orthoSrc.indexOf("orthoZoomAt") >= 0 && orthoSrc.indexOf("onWheel") >= 0);
ok("キャッシュ rod10 drawing", drawHtml.indexOf("drawing.js?v=20261203-v320") >= 0
  && drawHtml.indexOf("drawing-iso-nav.js?v=20261203-v320") >= 0
  && drawHtml.indexOf("drawing-ortho-nav.js?v=20261203-v320") >= 0
  && drawHtml.indexOf("drawing-math.js?v=20261203-v320") >= 0
  && mainSrc.indexOf("drawing.html?v=20261203-v320") >= 0
  && indexSrc.indexOf("main.js?v=20261203-v320") >= 0
  && indexSrc.indexOf("drawing-capture.js?v=20261203-v320") >= 0);

if (failed.length) {
  console.log("\nFAILED " + failed.length + "/" + (passed + failed.length));
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("\nOK " + passed + "/" + passed);
