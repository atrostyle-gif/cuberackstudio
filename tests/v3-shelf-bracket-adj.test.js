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
const brSrc = fs.readFileSync(path.join(root, "js/utils/shelf-brackets.js"), "utf8");

ok("キャッシュ br2", indexSrc.indexOf("shelf-brackets.js?v=20261203-v320") >= 0);
ok("取付BEAM共有で隣接判定", brSrc.indexOf("hasBeamBetween") >= 0 && brSrc.indexOf("getPerimeterBeamEdges") >= 0);
ok("AABB近接のEPS_Z隣接を使わない", brSrc.indexOf("EPS_Z") < 0 && brSrc.indexOf("isRightNeighbor") < 0);
ok("角JBだけでは隣接にしないコメント", brSrc.indexOf("角のJB共有") >= 0);

const sandbox = {
  console: { log: function () {}, warn: function () {} },
  window: {},
  Math: Math,
  Number: Number,
  String: String,
  Array: Array,
  Object: Object,
  Map: Map,
  Set: Set,
  JSON: JSON,
};
sandbox.window = sandbox;

function J(x, y, z) { return { x: x, y: y, z: z }; }
function beam(a, b) { return { a: a, b: b, type: "beam" }; }

function shapesOf() {
  const map = sandbox.resolveShelfBracketShapes(sandbox.shelves);
  return sandbox.shelves.map(function (_, i) {
    const r = map.get(i);
    return r ? { L: r.leftShape, R: r.rightShape, w: r.widthKey } : null;
  });
}

function countOf() {
  return sandbox.countShelfBracketsForEstimate();
}

load("js/utils/shelf-brackets.js", sandbox);

// --- 1枚 ---
sandbox.joints = [J(0,0,0), J(400,0,0), J(400,0,400), J(0,0,400)];
sandbox.beams = [beam(0,1), beam(1,2), beam(2,3), beam(3,0)];
sandbox.shelves = [{ j4: [0,1,2,3] }];
ok("1枚は両側STD", shapesOf()[0].L === "STD" && shapesOf()[0].R === "STD");
ok("1枚は標準×2", countOf()["400"] && countOf()["400"].STD === 2 && countOf()["400"].CONVEX === 0);

// --- 独立2枚（離れた位置） ---
sandbox.joints = [
  J(0,0,0), J(400,0,0), J(400,0,400), J(0,0,400),
  J(800,0,0), J(1000,0,0), J(1000,0,200), J(800,0,200),
];
sandbox.beams = [
  beam(0,1), beam(1,2), beam(2,3), beam(3,0),
  beam(4,5), beam(5,6), beam(6,7), beam(7,4),
];
sandbox.shelves = [{ j4: [0,1,2,3] }, { j4: [4,5,6,7] }];
{
  const s = shapesOf();
  const c = countOf();
  ok("独立2枚はすべてSTD", s[0].L === "STD" && s[0].R === "STD" && s[1].L === "STD" && s[1].R === "STD");
  ok("独立2枚 400標準2 + 200標準2", c["400"].STD === 2 && c["200"].STD === 2 && (c["400"].CONVEX || 0) === 0 && (c["200"].CONCAVE || 0) === 0);
}

// --- 角のJBのみ共有（再現構成 400×400 と 200×200） ---
// 400: (0,0)-(400,0)-(400,400)-(0,400)
// 200: (400,400)-(600,400)-(600,600)-(400,600)  共有JBは index2=(400,0,400) のみ
sandbox.joints = [
  J(0,0,0), J(400,0,0), J(400,0,400), J(0,0,400),
  J(600,0,400), J(600,0,600), J(400,0,600),
];
sandbox.beams = [
  beam(0,1), beam(1,2), beam(2,3), beam(3,0),
  beam(2,4), beam(4,5), beam(5,6), beam(6,2),
];
sandbox.shelves = [{ j4: [0,1,2,3] }, { j4: [2,4,5,6] }];
{
  const s = shapesOf();
  const c = countOf();
  ok("角JB共有でもSTD/STD", s[0].L === "STD" && s[0].R === "STD" && s[1].L === "STD" && s[1].R === "STD", JSON.stringify(s));
  ok("角JB共有は凹凸なし", (c["400"].CONVEX || 0) === 0 && (c["400"].CONCAVE || 0) === 0 && (c["200"].CONVEX || 0) === 0 && (c["200"].CONCAVE || 0) === 0, JSON.stringify(c));
  ok("角JB共有の正しい数量 400×2STD + 200×2STD", c["400"].STD === 2 && c["200"].STD === 2 && c["400"].qty === 2 && c["200"].qty === 2);
}

// --- BEAMを共有する隣接（Z方向に並ぶ） ---
// A: z=0..400, B: z=400..800, 共有辺 (0,400)-(400,400) = joints 3-2
sandbox.joints = [
  J(0,0,0), J(400,0,0), J(400,0,400), J(0,0,400),
  J(400,0,800), J(0,0,800),
];
sandbox.beams = [
  beam(0,1), beam(1,2), beam(2,3), beam(3,0),
  beam(2,4), beam(4,5), beam(5,3),
];
sandbox.shelves = [{ j4: [0,1,2,3] }, { j4: [3,2,4,5] }];
{
  const s = shapesOf();
  const c = countOf();
  ok("BEAM共有で右=凸・左=凹", s[0].R === "CONVEX" && s[1].L === "CONCAVE", JSON.stringify(s));
  ok("BEAM共有の外側はSTD", s[0].L === "STD" && s[1].R === "STD");
  ok("BEAM共有は凸1凹1標準2", c["400"].CONVEX === 1 && c["400"].CONCAVE === 1 && c["400"].STD === 2, JSON.stringify(c));
}

// --- 上下段は隣接しない ---
sandbox.joints = [
  J(0,0,0), J(400,0,0), J(400,0,400), J(0,0,400),
  J(0,300,0), J(400,300,0), J(400,300,400), J(0,300,400),
];
sandbox.beams = [
  beam(0,1), beam(1,2), beam(2,3), beam(3,0),
  beam(4,5), beam(5,6), beam(6,7), beam(7,4),
];
sandbox.shelves = [{ j4: [0,1,2,3] }, { j4: [4,5,6,7] }];
{
  const s = shapesOf();
  ok("上下段はすべてSTD", s.every(function (x) { return x.L === "STD" && x.R === "STD"; }), JSON.stringify(s));
}

// --- 3枚連続 ---
sandbox.joints = [
  J(0,0,0), J(200,0,0), J(200,0,200), J(0,0,200),
  J(200,0,400), J(0,0,400),
  J(200,0,600), J(0,0,600),
];
sandbox.beams = [
  beam(0,1), beam(1,2), beam(2,3), beam(3,0),
  beam(2,4), beam(4,5), beam(5,3),
  beam(4,6), beam(6,7), beam(7,5),
];
sandbox.shelves = [
  { j4: [0,1,2,3] },
  { j4: [3,2,4,5] },
  { j4: [5,4,6,7] },
];
{
  const s = shapesOf();
  const c = countOf();
  ok("3枚連続 端は片側STD", s[0].L === "STD" && s[2].R === "STD", JSON.stringify(s));
  ok("3枚連続 連結は凸凹", s[0].R === "CONVEX" && s[1].L === "CONCAVE" && s[1].R === "CONVEX" && s[2].L === "CONCAVE", JSON.stringify(s));
  ok("3枚連続 数量", c["200"].STD === 2 && c["200"].CONVEX === 2 && c["200"].CONCAVE === 2 && c["200"].qty === 6, JSON.stringify(c));
}

// --- 90度回転後も共有BEAM隣接を維持（ワールドZ固定に依存しない） ---
sandbox.joints = [
  J(0,0,0), J(0,0,400), J(-400,0,400), J(-400,0,0),
  J(0,0,800), J(-400,0,800),
];
sandbox.beams = [
  beam(0,1), beam(1,2), beam(2,3), beam(3,0),
  beam(1,4), beam(4,5), beam(5,2),
];
sandbox.shelves = [{ j4: [0,1,2,3] }, { j4: [1,4,5,2] }];
{
  const s = shapesOf();
  const c = countOf();
  ok("回転相当でも凹凸を維持", (s[0].R === "CONVEX" && s[1].L === "CONCAVE") || (s[0].L === "CONCAVE" && s[1].R === "CONVEX"), JSON.stringify(s));
  ok("回転相当でも凸1凹1", (c["400"].CONVEX === 1 && c["400"].CONCAVE === 1), JSON.stringify(c));
}

console.log("");
if (failed.length) {
  console.log("failed=" + failed.length);
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("passed=" + passed + " failed=0");
