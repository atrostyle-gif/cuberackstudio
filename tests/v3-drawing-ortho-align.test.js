"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const math = require(path.join(root, "js/app/drawing-math.js"));
const view = require(path.join(root, "js/app/drawing-view.js"));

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
const captureSrc = read("js/app/drawing-capture.js");
const previewSrc = read("js/app/drawing-preview.js");
const mathSrc = read("js/app/drawing-math.js");
const drawHtml = read("drawing.html");
const indexSrc = read("index.html");
const mainSrc = read("main.js");

const payload = {
  joints: [
    { x: 0, y: 0, z: 0 },
    { x: 418.3, y: 0, z: 0 },
    { x: 0, y: 0, z: 418.3 },
    { x: 418.3, y: 0, z: 418.3 },
    { x: 0, y: 218, z: 0 },
    { x: 418.3, y: 218, z: 0 },
    { x: 0, y: 218, z: 418.3 },
    { x: 418.3, y: 218, z: 418.3 },
  ],
  overall: { W: 459.1, D: 459.1, H: 308, Htext: "308.0〜338.0" },
  overallDatums: {
    y0: -22,
    y1: 286,
    y1Max: 316,
  },
};

ok("overallDatums API", typeof math.overallDatums === "function" && typeof math.compareOrthoDimAnchors === "function");

const d = math.overallDatums(payload);
ok("W 基準は正式外寸", Math.abs((d.x1 - d.x0) - 459.1) < 1e-6, String(d.x1 - d.x0));
ok("D 基準は正式外寸", Math.abs((d.z1 - d.z0) - 459.1) < 1e-6, String(d.z1 - d.z0));
ok("Hmin は接地面→最短パッド", Math.abs((d.y1 - d.y0) - 308) < 1e-6, String(d.y1 - d.y0));
ok("Hmax は正式 30mm", Math.abs((d.y1Max - d.y1) - 30) < 1e-6);

["front", "back", "left", "right", "top"].forEach(function (mode) {
  const cmp = math.compareOrthoDimAnchors(payload, mode, view.projectUv);
  ok("UV一致 " + mode, cmp.ok, JSON.stringify(cmp.rows.map(function (r) {
    return r.name + " d=" + r.delta;
  })));
  cmp.rows.forEach(function (r) {
    ok(mode + " " + r.name + " 投影スパン=世界距離", r.delta < 1e-6, r.uv + " vs " + r.world);
  });
});

const front = math.compareOrthoDimAnchors(payload, "front", view.projectUv);
const wRow = front.rows.filter(function (r) { return r.name === "W"; })[0];
ok("正面 W 補助線は x0/x1", wRow && Math.abs(wRow.a.u - d.x0) < 1e-6 && Math.abs(wRow.b.u - d.x1) < 1e-6);
const hRow = front.rows.filter(function (r) { return r.name === "Hmin"; })[0];
ok("正面 H 下端は接地面", hRow && Math.abs(Math.max(hRow.a.v, hRow.b.v) - (-d.y0)) < 1e-6);
ok("正面 H 上端は最短パッド", hRow && Math.abs(Math.min(hRow.a.v, hRow.b.v) - (-d.y1)) < 1e-6);

const top = math.compareOrthoDimAnchors(payload, "top", view.projectUv);
const topW = top.rows.filter(function (r) { return r.name === "W"; })[0];
ok("平面 W は外形 x0/x1", topW && Math.abs(topW.a.u - d.x0) < 1e-6 && Math.abs(topW.b.u - d.x1) < 1e-6);

ok("CAD extras に overallDatums", captureSrc.indexOf("overallDatums: computeOverallDatums()") >= 0);
ok("handoff が datums を保持", drawSrc.indexOf("overallDatums:") >= 0);
ok("寸法線は overallDimCanvas", drawSrc.indexOf("function overallDimCanvas") >= 0);
ok("AABBの minU を寸法基準にしない", drawSrc.indexOf("if (dimAnchors && dimAnchors.ok)") >= 0);
ok("Pushrodパッドを球で描かない", drawSrc.indexOf('g.kind === "pushrodPad" ? Math.max(beamR') < 0);
ok("Pushrodは円筒として描く", drawSrc.indexOf("pushrodPad") >= 0 && drawSrc.indexOf("radMm = 16") >= 0);
ok("2DとWebGLを同時に重ねない", sheetSrc.indexOf("_skipOrthoMembers = !printing") >= 0
  && sheetSrc.indexOf("hasMeshes()") >= 0
  && sheetSrc.indexOf("overlayReady()") < 0);
ok("正投影カメラは Orthographic", previewSrc.indexOf("OrthographicCamera") >= 0);
ok("3D完成図の Perspective を残す", previewSrc.indexOf("PerspectiveCamera") >= 0);
ok("キャッシュ rod10 drawing-math", drawHtml.indexOf("drawing-math.js?v=20261203-v320") >= 0
  && indexSrc.indexOf("drawing-math.js?v=20261203-v320") >= 0);
ok("キャッシュ rod10 図面本体", drawHtml.indexOf("drawing.js?v=20261203-v320") >= 0
  && mainSrc.indexOf("drawing.html?v=20261203-v320") >= 0);
ok("寸法は独立レイヤー", drawSrc.indexOf("beginDimLayer") >= 0 && drawSrc.indexOf("dimTargets") >= 0);
ok("ortho-nav が dim canvas を持つ", read("js/app/drawing-ortho-nav.js").indexOf("draw-ortho-dims") >= 0
  && drawHtml.indexOf(".draw-ortho-dims") >= 0);
ok("gate 非表示で pointer-events を切る", drawSrc.indexOf("el.style.pointerEvents = \"none\"") >= 0);
ok("用紙キャンバスはイベントを奪わない", drawHtml.indexOf(".draw-page") >= 0 && / \.draw-page\{[^}]*pointer-events:none/.test(drawHtml.replace(/\s+/g, " ")));

if (failed.length) {
  console.log("\nFAILED " + failed.length + "/" + (passed + failed.length));
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("\nOK " + passed + "/" + passed);
