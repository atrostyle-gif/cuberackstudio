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

const sandbox = { console: console, window: {}, globalThis: null };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.runInNewContext(
  fs.readFileSync(path.join(root, "js/app/drawing-handoff.js"), "utf8"),
  sandbox,
  { filename: "drawing-handoff.js" }
);

const H = sandbox.v3DrawingHandoff;
ok("handoff API", !!(H && typeof H.shouldAcceptHandoff === "function"));

const now = 1_700_000_000_000;
const payload = { joints: [{ x: 0, y: 0, z: 0 }], beams: [], poles: [], legs: [] };
const env = {
  requestId: "drw-1",
  generatedAt: now - 1000,
  payload: payload,
};

ok("URL req 一致は受理", H.shouldAcceptHandoff(env, { urlRequestId: "drw-1", now: now }) === true);
ok("URL req 不一致は拒否", H.shouldAcceptHandoff(env, { urlRequestId: "drw-2", now: now }) === false);

const stale = { requestId: "drw-1", generatedAt: now - 40000, payload: payload };
ok("30秒超の handoff は拒否", H.shouldAcceptHandoff(stale, { urlRequestId: "drw-1", now: now }) === false);

ok("opener なし・req なしは拒否", H.shouldAcceptHandoff(env, { hasOpener: false, now: now }) === false);
ok("opener ありの直後は受理", H.shouldAcceptHandoff(env, { hasOpener: true, now: now }) === true);

const openerStale = { requestId: "drw-1", generatedAt: now - 9000, payload: payload };
ok("opener でも 8秒超は拒否", H.shouldAcceptHandoff(openerStale, { hasOpener: true, now: now }) === false);

ok("新しい生成時刻を受理", H.isNewerThan(200, 100) === true);
ok("古い生成時刻を拒否", H.isNewerThan(100, 200) === false);
ok("同じ生成時刻は再適用可", H.isNewerThan(100, 100) === true);

const store = {
  data: { __cr_drawing_payload: JSON.stringify({ joints: [{ x: 9, y: 9, z: 9 }] }) },
  setItem: function (k, v) { this.data[k] = v; },
  getItem: function (k) { return this.data[k] || null; },
  removeItem: function (k) { delete this.data[k]; },
};
H.writeHandoff(store, { joints: [{ x: 1, y: 2, z: 3 }] }, "drw-9", now);
ok("handoff を書く", !!(store.data[H.KEY] && JSON.parse(store.data[H.KEY]).requestId === "drw-9"));
ok("旧 __cr_drawing_payload を消す", store.data.__cr_drawing_payload == null);

const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
const drawSrc = fs.readFileSync(path.join(root, "js/app/drawing.js"), "utf8");
const drawHtml = fs.readFileSync(path.join(root, "drawing.html"), "utf8");
const indexSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");

ok("CAD は req 付きで開く", mainSrc.indexOf("req=") >= 0 && mainSrc.indexOf("pendingRequestId") >= 0);
ok("CAD は APPLIED を待つ", mainSrc.indexOf("CUBERACK_DRAWING_APPLIED") >= 0);
ok("ポップアップブロック案内", mainSrc.indexOf("ポップアップがブロックされています") >= 0 && mainSrc.indexOf("古い図面は表示しません") >= 0);
ok("図面は旧 payload を自動読込しない", !/localStorage\.getItem\("__cr_drawing_payload"\)/.test(drawSrc));
ok("図面は requestId 不一致を無視", drawSrc.indexOf("ignored mismatched drawing request") >= 0);
ok("図面は古い payload を無視", drawSrc.indexOf("ignored stale drawing payload") >= 0);
ok("最新取得失敗を明示", drawSrc.indexOf("最新の図面データを取得できませんでした") >= 0);
ok("handoff スクリプト", drawHtml.indexOf("drawing-handoff.js?v=20261203-v320") >= 0 && indexSrc.indexOf("drawing-handoff.js?v=20261203-v320") >= 0);
ok("drawing.js キャッシュ rod10", drawHtml.indexOf("drawing.js?v=20261203-v320") >= 0);
ok("main.js キャッシュ rod9", indexSrc.indexOf("main.js?v=20261203-v320") >= 0);
ok("named window を replace で再読込", mainSrc.indexOf("location.replace") >= 0 && mainSrc.indexOf("CUBERACK_DRAWING_RELOAD") >= 0);
ok("図面は opener の新 payload を受理", drawSrc.indexOf("fromOpener") >= 0 && drawSrc.indexOf("CUBERACK_DRAWING_RELOAD") >= 0);
ok("capture 前に applyNow", fs.readFileSync(path.join(root, "js/app/drawing-capture.js"), "utf8").indexOf("syncDrawingSource") >= 0);
ok("寸法計算ファイルを変えない", !/computeRackOverall/.test(fs.readFileSync(path.join(root, "js/app/drawing-handoff.js"), "utf8")));

if (failed.length) {
  console.log("\nFAILED " + failed.length + "/" + (passed + failed.length));
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
console.log("\nAll " + passed + " checks passed.");
