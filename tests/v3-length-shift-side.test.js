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

const autoSrc = fs.readFileSync(path.join(root, "js/features/autolayout.js"), "utf8");
const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
const indexSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");

ok("shift は anchorPref を受ける", /function shiftClusterJointsOnSide\([^)]*anchorPref/.test(autoSrc));
ok("a固定・大きい側のみ移動の旧ロジックを廃した", autoSrc.indexOf("a側を固定、aの座標を境界にする") < 0);
ok("MIN/MAX で固定面を決める", autoSrc.indexOf("preferMin") >= 0 && autoSrc.indexOf("fixedCoord") >= 0 && autoSrc.indexOf("moveDelta") >= 0);
ok("main が anchor を shift へ渡す", /shiftClusterJointsOnSide\([^)]*anchorPref\)/.test(mainSrc));
ok("fallback も符号付き移動", mainSrc.indexOf("signedDelta") >= 0);
ok("長さ変更後に製品ワールド invalidate", mainSrc.indexOf("v3MeasureProduct?.invalidateGraph") >= 0 || mainSrc.indexOf("v3MeasureProduct.invalidateGraph") >= 0);
ok("autolayout キャッシュ len1", indexSrc.indexOf("autolayout.js?v=20261204-v321") >= 0);
ok("main キャッシュ len1", indexSrc.indexOf("main.js?v=20261204-v321") >= 0);

// --- runtime: reversed a/b must face-shift, not single-endpoint ---
const sandbox = {
  console,
  joints: null,
  jointClusterId: null,
  syncJointMeshesFromData: function () {},
  syncConnectorMeshesFromData: function () {},
  syncLegMeshesFromData: function () {},
  window: {},
};
sandbox.window = sandbox;
vm.createContext(sandbox);
const autoLines = autoSrc.split(/\r?\n/);
const start = autoLines.findIndex((l) => l.indexOf("function shiftClusterJointsOnSide(") >= 0);
let end = -1;
if (start >= 0) {
  let depth = 0;
  for (let i = start; i < autoLines.length; i++) {
    const line = autoLines[i];
    for (let c = 0; c < line.length; c++) {
      if (line[c] === "{") depth += 1;
      if (line[c] === "}") {
        depth -= 1;
        if (depth === 0) { end = i; break; }
      }
    }
    if (end >= 0) break;
  }
}
ok("shift 関数本体を抽出できる", start >= 0 && end > start);
if (start >= 0 && end > start) {
  const body = autoLines.slice(start, end + 1).join("\n") + "\nwindow.shiftClusterJointsOnSide = shiftClusterJointsOnSide;";
  vm.runInContext(body, sandbox);
}

const shift = sandbox.window.shiftClusterJointsOnSide;
ok("shiftClusterJointsOnSide が公開される", typeof shift === "function");

function runCase(name, aIndex, bIndex, anchor, expectMoved) {
  sandbox.joints = [
    { x: 0, y: 0, z: 0 },
    { x: 200, y: 0, z: 0 },
    { x: 0, y: 0, z: 200 },
    { x: 200, y: 0, z: 200 },
  ];
  sandbox.jointClusterId = [0, 0, 0, 0];
  shift(aIndex, bIndex, "x", 200, 0, anchor);
  const xs = sandbox.joints.map((j) => j.x);
  const skewed =
    Math.hypot(sandbox.joints[1].x - sandbox.joints[0].x, sandbox.joints[1].z - sandbox.joints[0].z) > 0 &&
    Math.abs(sandbox.joints[1].z - sandbox.joints[0].z) > 1e-6;
  const parallel =
    Math.abs(sandbox.joints[1].x - sandbox.joints[0].x - 400) < 1e-6 &&
    Math.abs(sandbox.joints[3].x - sandbox.joints[2].x - 400) < 1e-6;
  const ortho =
    Math.abs(sandbox.joints[2].x - sandbox.joints[0].x) < 1e-6 &&
    Math.abs(sandbox.joints[3].x - sandbox.joints[1].x) < 1e-6;
  ok(name + " 平行連動", parallel, "xs=" + JSON.stringify(xs));
  ok(name + " 直交維持", ortho && !skewed);
  ok(name + " 期待移動面", expectMoved.every((i) => Math.abs(xs[i] - 400) < 1e-6));
}

// normal a=min
runCase("MIN/a=min", 0, 1, "MIN", [1, 3]);
// reversed a=max (user repro)
runCase("MIN/a=max", 3, 2, "MIN", [1, 3]);
// MAX anchor moves the lesser face
sandbox.joints = [
  { x: 0, y: 0, z: 0 },
  { x: 200, y: 0, z: 0 },
  { x: 0, y: 0, z: 200 },
  { x: 200, y: 0, z: 200 },
];
sandbox.jointClusterId = [0, 0, 0, 0];
shift(0, 1, "x", 200, 0, "MAX");
ok(
  "MAX固定でMIN面が -200",
  Math.abs(sandbox.joints[0].x + 200) < 1e-6 &&
    Math.abs(sandbox.joints[1].x - 200) < 1e-6 &&
    Math.abs(sandbox.joints[2].x + 200) < 1e-6 &&
    Math.abs(sandbox.joints[3].x - 200) < 1e-6
);

console.log("");
console.log("passed=" + passed + " failed=" + failed.length);
if (failed.length) {
  failed.forEach((f) => console.log(" - " + f));
  process.exit(1);
}
