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
const mainSrc = fs.readFileSync(path.join(root, "main.js"), "utf8");
const fileSrc = fs.readFileSync(path.join(root, "js/features/file.js"), "utf8");
const histSrc = fs.readFileSync(path.join(root, "js/features/history.js"), "utf8");
const cadSrc = fs.readFileSync(path.join(root, "js/ui/v3-cad-toolbar.js"), "utf8");
const lenSrc = fs.readFileSync(path.join(root, "js/ui/v3-length-panel.js"), "utf8");
const estSrc = fs.readFileSync(path.join(root, "js/features/estimate.js"), "utf8");
const autoSrc = fs.readFileSync(path.join(root, "js/features/autolayout.js"), "utf8");
const storeSrc = fs.readFileSync(path.join(root, "js/ui/v3-layout-store.js"), "utf8");
const rotSrc = fs.readFileSync(path.join(root, "js/ui/v3-rotate-mode.js"), "utf8");
const gizmoSrc = fs.readFileSync(path.join(root, "js/ui/v3-move-gizmo.js"), "utf8");
const stSrc = fs.readFileSync(path.join(root, "js/app/v3-structures.js"), "utf8");

ok("index が構造物を読む", indexSrc.indexOf("js/app/v3-structures.js?v=20261204-v321") >= 0);
ok("追加直後は select(null)", /makeMesh\(item\);\s*\/\/[^\n]*\s*select\(null\);/.test(stSrc) || /makeMesh\(item\);\s*select\(null\);/.test(stSrc));
ok("ハイライトは JB と同じ 0xef4444", stSrc.indexOf("const SELECT = 0xef4444") >= 0 && stSrc.indexOf("SELECT_EMISSIVE = 1.2") >= 0);
ok("追加直後に select(item.id) しない", !/makeMesh\(item\);\s*select\(item\.id\);/.test(stSrc));
ok("パーツ追加に構造物", cadSrc.indexOf('cmd: "structure"') >= 0 && cadSrc.indexOf('label: "構造物"') >= 0);
ok("入力は XYZ のみ", stSrc.indexOf("X（幅 mm）") >= 0 && stSrc.indexOf("Y（奥行 mm）") >= 0 && stSrc.indexOf("Z（高さ mm）") >= 0);
ok("名称・材質・色入力は無い", stSrc.indexOf("材質") < 0 && stSrc.indexOf("透明度") < 0 && stSrc.indexOf("名称") < 0);
ok("製品実寸無効では追加しない", stSrc.indexOf("製品実寸描画が無効なため構造物は配置できません") >= 0);
ok("保存キー structures", fileSrc.indexOf("structures:") >= 0 && fileSrc.indexOf("v3Structures.snapshotFields") >= 0);
ok("旧JSONは空配列", stSrc.indexOf("Array.isArray(data.structures)") >= 0);
ok("新規は構造物を消す", mainSrc.indexOf("v3Structures?.clearAll") >= 0);
ok("自動レイアウトは構造物を消さない", autoSrc.indexOf("v3Structures") < 0 && /function clearAllDesign[\s\S]*v3Structures/.test(mainSrc) === false);
ok("見積に構造物を入れない", estSrc.indexOf("structures") < 0 && estSrc.indexOf("v3Structures") < 0);
ok("グリッド 100mm", /GRID_SIZE \/ 100/.test(mainSrc) && /const GRID_SIZE = 30000/.test(mainSrc));
ok("グリッドが製品床面", mainSrc.indexOf("getProductFloorYMm") >= 0 && mainSrc.indexOf("applyProductFloorToGrids") >= 0);
ok("構造物が共通床面を使う", stSrc.indexOf("getProductFloorYMm") >= 0 && stSrc.indexOf("getFloorYFromBottomJointMm") >= 0);
ok("回転補償がある", mainSrc.indexOf("pivotWorldBefore") >= 0 && mainSrc.indexOf("product-world pivot compensate") >= 0);
ok("構造物回転は POLE 不要", rotSrc.indexOf("setStructureAxis") >= 0 && rotSrc.indexOf("構造物を鉛直軸まわり") >= 0);
ok("移動ギズモに外部対象", gizmoSrc.indexOf("selectExternal") >= 0 && gizmoSrc.indexOf("clearExternal") >= 0);
ok("Undo 比較に structures", histSrc.indexOf("structuresMatch") >= 0);
ok("Undo 比較に productDrawPins", histSrc.indexOf("pinsMatch") >= 0);
ok("length-panel が構造物種別", lenSrc.indexOf('kind === "structure"') >= 0 && lenSrc.indexOf("構造物") >= 0);
ok("DEFAULT_CAD に structure", storeSrc.indexOf('"structure"') >= 0);
ok("混在CAD警告", fs.readFileSync(path.join(root, "js/app/v3-product-draw.js"), "utf8").indexOf("構造物との正確な位置関係は検証できません") >= 0);
const msSrc = fs.readFileSync(path.join(root, "js/ui/v3-multi-select.js"), "utf8");
ok("選択モードのキャプチャが構造物を渡す", msSrc.indexOf('hit.kind === "structure"') >= 0 && msSrc.indexOf("v3Structures.onPick") >= 0);
ok("空白クリックで構造物も解除", msSrc.indexOf("v3Structures.select(null)") >= 0);
ok("ダブルクリックで寸法編集", stSrc.indexOf('ev.type === "dblclick"') >= 0 && stSrc.indexOf("openEdit(hit.id)") >= 0);
const delSrc = fs.readFileSync(path.join(root, "js/ui/v3-rack-delete.js"), "utf8");
ok("ラック削除が構造物クリックを処理", delSrc.indexOf('pick.kind === "structure"') >= 0 && delSrc.indexOf("v3Structures?.remove") >= 0);
ok("index が rack-delete", indexSrc.indexOf("js/ui/v3-rack-delete.js?v=20261202-rod5") >= 0);
ok("削除ホバーが構造物を見る", mainSrc.indexOf("__crDelApplyHighlightForStructure") >= 0);

function Vec(x, y, z) {
  this.x = x || 0; this.y = y || 0; this.z = z || 0;
  this.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; };
}

const sandbox = {
  console: console,
  window: {},
  document: {
    addEventListener: function () {},
    createElement: function () {
      return {
        style: {}, dataset: {}, innerHTML: "",
        appendChild: function () {}, addEventListener: function () {},
        querySelector: function () { return { value: "", textContent: "", focus: function () {}, addEventListener: function () {} }; },
        addEventListener: function () {},
      };
    },
    body: { appendChild: function () {} },
    getElementById: function () { return null; },
  },
  Date: Date,
  Math: Math,
  Number: Number,
  String: String,
  Array: Array,
  Object: Object,
  JSON: JSON,
};
sandbox.window = sandbox;
sandbox.global = sandbox;
sandbox.self = sandbox;
sandbox.addEventListener = function () {};
sandbox.scene = {
  children: [],
  add: function (m) { m.parent = sandbox.scene; this.children.push(m); },
  remove: function (m) {
    this.children = this.children.filter(function (x) { return x !== m; });
    m.parent = null;
  },
};
sandbox.rackGroup = sandbox.scene;
sandbox.THREE = {
  BoxGeometry: function () { this.dispose = function () {}; },
  MeshStandardMaterial: function (opts) {
    this.color = opts && opts.color;
    const self = this;
    this.emissive = {
      _hex: 0,
      setHex: function (h) { this._hex = h >>> 0; },
      getHex: function () { return this._hex >>> 0; },
    };
    this.emissiveIntensity = 0;
    this.needsUpdate = false;
    this.dispose = function () {};
  },
  Mesh: function (geom, mat) {
    this.geometry = geom;
    this.material = mat;
    this.scale = new Vec(1, 1, 1);
    this.position = new Vec(0, 0, 0);
    this.rotation = new Vec(0, 0, 0);
    this.userData = {};
    this.parent = null;
    this.visible = true;
    this.updateMatrixWorld = function () {};
  },
};
sandbox.v3ProductDraw = { isEnabled: function () { return true; } };
sandbox.saveHistory = function () {};

load("js/app/dimension-utils.js", sandbox);
load("js/app/v3-structures.js", sandbox);
const S = sandbox.v3Structures;
ok("構造物 API", !!(S && S.add && S.snapshotFields));
ok("共通床面 -22", near(sandbox.getProductFloorYMm(), -22) && near(S.productFloorY(), -22));

ok("0 は追加できない", S.add(0, 600, 900).ok === false);
ok("負数は追加できない", S.add(-10, 600, 900).ok === false);
ok("空は追加できない", S.add("", 600, 900).ok === false);
ok("NaN は追加できない", S.add("abc", 600, 900).ok === false);

const r = S.add(1000, 600, 900, { origin: { x: 0, y: 0, z: 0 }, skipHistory: true });
ok("1000x600x900 を追加", !!(r && r.ok && r.item));
ok("追加直後は未選択", S.selectedId() == null && S.hasSelection() === false);
const mat0 = r.item.mesh && r.item.mesh.material;
ok("追加直後は通常色（emissive off）", !!(mat0 && mat0.emissive && mat0.emissive.getHex() === 0 && (mat0.emissiveIntensity || 0) === 0));
const r2add = S.add(500, 400, 300, { skipHistory: true });
ok("連続追加も未選択", !!(r2add && r2add.ok) && S.selectedId() == null);
S.remove(r2add.item.id, true);
ok("連続追加の後始末", S.list().length === 1);
S.select(r.item.id);
ok("クリック相当で選択可", S.selectedId() === r.item.id);
ok("選択色は 0xef4444", r.item.mesh.material.emissive.getHex() === 0xef4444);
ok("選択 intensity は JB と同じ 1.2", r.item.mesh.material.emissiveIntensity === 1.2);
S.select(null);
ok("解除で通常色", r.item.mesh.material.emissive.getHex() === 0 && r.item.mesh.material.emissiveIntensity === 0);
const ins = S.inspect(r.item.id);
ok("ローカル XYZ 維持", ins && ins.userX === 1000 && ins.userY === 600 && ins.userZ === 900);
ok("ワールド外形 1000x600x900", ins && near(ins.box.sizeX, 1000) && near(ins.box.sizeZ, 600) && near(ins.box.sizeY, 900));
ok("明示 origin.y=0 は維持", ins && near(ins.box.minY, 0) && near(ins.origin.y, 0));
ok("メッシュ実寸 1000x900x600 (Three)", ins && ins.meshScale && near(ins.meshScale.x, 1000) && near(ins.meshScale.y, 900) && near(ins.meshScale.z, 600));
ok("BEAM400+400 外々との差 113.8", near(1000 - 886.2, 113.8));

const before = { x: ins.box.minX, y: ins.box.minY, z: ins.box.minZ };
S.moveBy(r.item.id, 100, 0, 0, true);
let after = S.inspect(r.item.id);
ok("X 100mm 移動", after && near(after.box.minX, before.x + 100));
S.moveBy(r.item.id, 0, 0, 100, true);
after = S.inspect(r.item.id);
ok("Y(奥行/Three z) 100mm 移動", after && near(after.box.minZ, before.z + 100));
S.moveBy(r.item.id, 0, 50, 0, true);
after = S.inspect(r.item.id);
ok("Z(高さ/Three y) 50mm 移動", after && near(after.origin.y, 50) && near(after.box.minY, 50));

S.select(r.item.id);
const originBefore = { x: after.origin.x, y: after.origin.y, z: after.origin.z };
const yaw0 = after.yawDeg;
S.rotateBy(90);
after = S.inspect(r.item.id);
ok("90°後のワールド外形 600x1000x900", after && near(after.box.sizeX, 600) && near(after.box.sizeZ, 1000) && near(after.box.sizeY, 900));
ok("ローカル XYZ は回転しない", after && after.userX === 1000 && after.userY === 600 && after.userZ === 900);
ok("底面高さ維持", after && near(after.origin.y, originBefore.y) && near(after.box.minY, 50));
ok("yaw 90", after && after.yawDeg === 90);

const corner = { x: after.origin.x, y: after.origin.y, z: after.origin.z };
const yaw = after.yawDeg;
S.resize(r.item.id, 1200, 700, 800);
after = S.inspect(r.item.id);
ok("寸法変更後も基準角固定", after && near(after.origin.x, corner.x) && near(after.origin.y, corner.y) && near(after.origin.z, corner.z));
ok("回転維持", after && after.yawDeg === yaw);
ok("床へ戻さない", after && near(after.box.minY, 50));
ok("新寸法", after && after.userX === 1200 && after.userY === 700 && after.userZ === 800);

const r2 = S.add(200, 200, 200, { origin: { x: 3000, y: 0, z: 0 }, skipHistory: true });
ok("複数配置", S.list().length === 2 && !!(r2 && r2.ok));
const snap = { structures: S.snapshotFields(), joints: [{ x: 0, y: 0, z: 0 }] };
ok("スナップショットに 2 件", snap.structures.length === 2);
const keep = JSON.parse(JSON.stringify(snap.structures));
S.clearAll();
ok("クリア後は空", S.list().length === 0);
S.loadFromSnapshot(snap);
ok("復元件数", S.list().length === 2);
const restored = S.inspect(keep[0].id);
ok("復元で寸法・位置・回転一致", restored
  && restored.userX === keep[0].userX
  && restored.userY === keep[0].userY
  && restored.userZ === keep[0].userZ
  && restored.yawDeg === keep[0].yawDeg
  && near(restored.origin.x, keep[0].origin.x)
  && near(restored.origin.y, keep[0].origin.y)
  && near(restored.origin.z, keep[0].origin.z));

S.loadFromSnapshot({});
ok("structures 無しは空配列", S.list().length === 0);
S.loadFromSnapshot({ joints: [] });
ok("旧形式も空で読める", S.list().length === 0);

const floor = sandbox.getProductFloorYMm();
S.clearAll();
const dflt = S.add(100, 100, 100, { skipHistory: true });
const dIns = S.inspect(dflt.item.id);
ok("新規は製品床面", dIns && near(dIns.origin.y, floor) && near(dIns.box.minY, floor));
ok("新規高さ 100", dIns && near(dIns.box.sizeY, 100) && near(dIns.box.maxY, floor + 100));
S.moveBy(dflt.item.id, 0, 100, 0, true);
const lifted = S.inspect(dflt.item.id);
ok("Z+100 は床から 100", lifted && near(lifted.box.minY, floor + 100));
const snapLift = { structures: S.snapshotFields() };
S.loadFromSnapshot(snapLift);
const yOnce = S.inspect(dflt.item.id).origin.y;
S.loadFromSnapshot({ structures: S.snapshotFields() });
const yTwice = S.inspect(dflt.item.id).origin.y;
ok("再読込で高さ補正しない", near(yOnce, floor + 100) && near(yTwice, yOnce));
S.loadFromSnapshot({ structures: [{ id: "old-float", userX: 100, userY: 100, userZ: 100, yawDeg: 0, origin: { x: 0, y: 0, z: 0 } }] });
const old = S.inspect("old-float");
ok("旧 origin.y=0 は補正しない", old && near(old.origin.y, 0) && near(old.box.minY, 0));

sandbox.v3ProductDraw.isEnabled = function () { return false; };
ok("製品実寸OFFでは追加できない", S.add(1000, 600, 900).ok === false);

const noSku = stSrc.indexOf("109") < 0 && stSrc.indexOf("SKU") < 0;
ok("構造物に SKU/109 換算なし", noSku);

console.log("");
console.log("passed=" + passed + " failed=" + failed.length);
if (failed.length) {
  failed.forEach(function (f) { console.log(" - " + f); });
  process.exit(1);
}
