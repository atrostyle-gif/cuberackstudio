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
const mathSrc = read("js/app/drawing-math.js");
const drawHtml = read("drawing.html");
const indexSrc = read("index.html");
const mainSrc = read("main.js");

const rectDatums = {
  x0: -11.25,
  x1: 447.85,
  z0: -11.25,
  z1: 229.55,
  y0: -22,
  y1: 200,
};
const W = rectDatums.x1 - rectDatums.x0;
const D = rectDatums.z1 - rectDatums.z0;

function toXY(mode) {
  return function (x, y, z) {
    const uv = view.projectUv(x, y, z, mode);
    return { x: uv.u, y: uv.v };
  };
}

function oldBottomD(datums) {
  const to = toXY("bottom");
  const southA = to(datums.x0, datums.y0, datums.z1);
  const southB = to(datums.x1, datums.y0, datums.z1);
  const wR = southA.x <= southB.x ? southB : southA;
  const rightX = Math.abs(wR.x - southB.x) <= Math.abs(wR.x - southA.x) ? datums.x1 : datums.x0;
  const e0 = to(rightX, datums.y0, datums.z0);
  const e1 = to(rightX, datums.y0, datums.z1);
  const pT = e0.y <= e1.y ? e0 : e1;
  const pB = { x: (southA.x + southB.x) * 0.5, y: southA.y };
  return { pT: pT, pB: pB, span: Math.abs(pT.y - pB.y) };
}

ok("planDimPaperAnchors API", typeof math.planDimPaperAnchors === "function");

const old = oldBottomD(rectDatums);
ok("修正前の下面 D は一点に縮退", old.span < 1e-6, "span=" + old.span);

const topA = math.planDimPaperAnchors(rectDatums, toXY("top"));
const botA = math.planDimPaperAnchors(rectDatums, toXY("bottom"));
ok("上面 W は幅方向", Math.abs(Math.abs(topA.pR.x - topA.pL.x) - W) < 1e-6, String(Math.abs(topA.pR.x - topA.pL.x)));
ok("上面 D は奥行方向", Math.abs(Math.abs(topA.pDBottom.y - topA.pDTop.y) - D) < 1e-6, String(Math.abs(topA.pDBottom.y - topA.pDTop.y)));
ok("下面 W は幅方向", Math.abs(Math.abs(botA.pR.x - botA.pL.x) - W) < 1e-6);
ok("下面 D は奥行両端を結ぶ", Math.abs(Math.abs(botA.pDBottom.y - botA.pDTop.y) - D) < 1e-6, String(Math.abs(botA.pDBottom.y - botA.pDTop.y)));
ok("下面 D は縮退しない", Math.abs(botA.pDBottom.y - botA.pDTop.y) > 1);
ok("上面の南辺は z1 のまま", Math.abs(topA.southZ - rectDatums.z1) < 1e-6);
ok("下面の南辺は紙面下側の z0", Math.abs(botA.southZ - rectDatums.z0) < 1e-6);
ok("正方形でも下面 D は縮退しない", (function () {
  const sq = { x0: -11.25, x1: 447.85, z0: -11.25, z1: 447.85, y0: 0 };
  const a = math.planDimPaperAnchors(sq, toXY("bottom"));
  return Math.abs(a.pDBottom.y - a.pDTop.y) > 400;
})());

const rot = math.planDimPaperAnchors({
  x0: -11.25,
  x1: 229.55,
  z0: -11.25,
  z1: 447.85,
  y0: 0,
}, toXY("bottom"));
ok("90度回転後は W240.8 D459.1", Math.abs(Math.abs(rot.pR.x - rot.pL.x) - D) < 1e-6
  && Math.abs(Math.abs(rot.pDBottom.y - rot.pDTop.y) - W) < 1e-6);

ok("描画は pDTop/pDBottom を使う", drawSrc.indexOf("pDTop.y, dimLineRightX, pDTop.y") >= 0
  && drawSrc.indexOf("strokeDim(dimLineRightX, pDTop.y, dimLineRightX, pDBottom.y") >= 0);
ok("ヒットも D 両端を使う", drawSrc.indexOf("consider(lineX, pDTop.y, lineX, pDBottom.y") >= 0);
ok("下面投影軸は変えない", read("js/app/drawing-view.js").indexOf("case \"bottom\": return { u: { x: 1, y: 0, z: 0 }, v: { x: 0, y: 0, z: -1 }") >= 0);
ok("キャッシュ rod10", drawHtml.indexOf("drawing.js?v=20261203-v320") >= 0
  && drawHtml.indexOf("drawing-math.js?v=20261203-v320") >= 0
  && mainSrc.indexOf("drawing.html?v=20261203-v320") >= 0
  && indexSrc.indexOf("drawing-math.js?v=20261203-v320") >= 0);
ok("18.3 帳尻加算をしない", mathSrc.indexOf("planDimPaperAnchors") >= 0 && !/\bx0\s*[+\-]=\s*18\.3/.test(mathSrc));

if (failed.length) {
  console.log("\nFAILED " + failed.length + "/" + (passed + failed.length));
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("\nOK " + passed + "/" + passed);
