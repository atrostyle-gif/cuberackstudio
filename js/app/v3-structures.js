// =========================================================
// 外部構造物（直方体）— 製品実寸ワールド
// CAD joints / 見積 / 自動レイアウト計算には入れない。
// =========================================================
(function () {
  "use strict";

  const COLOR = 0x9ca3af;
  // JB 選択と同じ CAD 共通ハイライト（joints.js setSelectedJoint）
  const SELECT = 0xef4444;
  const SELECT_EMISSIVE = 1.2;
  const MIN_MM = 0.001;
  const GAP_MM = 100;

  let items = [];
  let selectedId = null;
  let seq = 1;
  let editEl = null;
  let lastClickAt = 0;
  let lastClickId = null;
  let hooked = false;

  function T() { return window.THREE; }
  function sceneParent() { return window.rackGroup || window.scene; }
  function list() { return items; }
  function productOn() {
    return !!(window.v3ProductDraw && typeof window.v3ProductDraw.isEnabled === "function" && window.v3ProductDraw.isEnabled());
  }

  function productFloorY() {
    if (typeof window.getProductFloorYMm === "function") {
      const n = Number(window.getProductFloorYMm());
      if (Number.isFinite(n)) return n;
    }
    if (typeof window.getFloorYFromBottomJointMm === "function") {
      const n = Number(window.getFloorYFromBottomJointMm(0));
      if (Number.isFinite(n)) return n;
    }
    if (typeof window.getFloorToBottomJbCenterMm === "function") {
      const n = Number(window.getFloorToBottomJbCenterMm());
      if (Number.isFinite(n)) return -n;
    }
    return -22;
  }

  function nid() {
    seq += 1;
    return "st-" + Date.now().toString(36) + "-" + seq;
  }

  function num(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }

  function validSize(n) {
    return Number.isFinite(n) && n > 0;
  }

  function parseSize(raw) {
    if (raw == null) return NaN;
    const s = String(raw).trim();
    if (!s) return NaN;
    return num(s);
  }

  function yawRad(deg) {
    return (Number(deg) || 0) * Math.PI / 180;
  }

  function wrapYaw(deg) {
    let n = ((Number(deg) || 0) % 360 + 360) % 360;
    if (Math.abs(n - 0) < 1e-6) n = 0;
    if (Math.abs(n - 90) < 1e-6) n = 90;
    if (Math.abs(n - 180) < 1e-6) n = 180;
    if (Math.abs(n - 270) < 1e-6) n = 270;
    return n;
  }

  function rotateY(x, z, deg) {
    const r = yawRad(deg);
    const c = Math.cos(r);
    const s = Math.sin(r);
    return { x: x * c - z * s, z: x * s + z * c };
  }

  function threeSize(item) {
    return { x: item.userX, y: item.userZ, z: item.userY };
  }

  function localCenter(item) {
    const s = threeSize(item);
    return { x: s.x / 2, y: s.y / 2, z: s.z / 2 };
  }

  function worldCenter(item) {
    const lc = localCenter(item);
    const p = rotateY(lc.x, lc.z, item.yawDeg);
    return {
      x: item.origin.x + p.x,
      y: item.origin.y + lc.y,
      z: item.origin.z + p.z,
    };
  }

  function bottomCenter(item) {
    const s = threeSize(item);
    const p = rotateY(s.x / 2, s.z / 2, item.yawDeg);
    return {
      x: item.origin.x + p.x,
      y: item.origin.y,
      z: item.origin.z + p.z,
    };
  }

  function worldAabb(item) {
    const s = threeSize(item);
    const corners = [
      [0, 0, 0], [s.x, 0, 0], [0, 0, s.z], [s.x, 0, s.z],
      [0, s.y, 0], [s.x, s.y, 0], [0, s.y, s.z], [s.x, s.y, s.z],
    ];
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < corners.length; i++) {
      const p = rotateY(corners[i][0], corners[i][2], item.yawDeg);
      const x = item.origin.x + p.x;
      const y = item.origin.y + corners[i][1];
      const z = item.origin.z + p.z;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    return {
      minX: minX, maxX: maxX, minY: minY, maxY: maxY, minZ: minZ, maxZ: maxZ,
      sizeX: maxX - minX, sizeY: maxY - minY, sizeZ: maxZ - minZ,
    };
  }

  function applyMesh(item) {
    const THREE = T();
    if (!item || !item.mesh || !THREE) return;
    const s = threeSize(item);
    const c = worldCenter(item);
    item.mesh.scale.set(s.x, s.y, s.z);
    item.mesh.position.set(c.x, c.y, c.z);
    item.mesh.rotation.set(0, yawRad(item.yawDeg), 0);
    item.mesh.updateMatrixWorld(true);
    setHighlight(item, item.id === selectedId);
  }

  function setHighlight(item, on) {
    const mesh = item && item.mesh;
    if (!mesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach(function (mat) {
      if (!mat || !mat.emissive) return;
      // base color は触らず emissive のみ（保存データ・通常色へ非反映）
      if (typeof mat.emissive.setHex === "function") mat.emissive.setHex(on ? SELECT : 0x000000);
      if (typeof mat.emissiveIntensity === "number") mat.emissiveIntensity = on ? SELECT_EMISSIVE : 0;
      mat.needsUpdate = true;
    });
  }

  function makeMesh(item) {
    const THREE = T();
    const parent = sceneParent();
    if (!THREE || !parent) return null;
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: COLOR,
      roughness: 0.72,
      metalness: 0.04,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.userData = { type: "structure", structureId: item.id, v3Structure: true };
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    item.mesh = mesh;
    applyMesh(item);
    return mesh;
  }

  function disposeMesh(item) {
    if (!item || !item.mesh) return;
    const mesh = item.mesh;
    if (mesh.parent) mesh.parent.remove(mesh);
    if (mesh.geometry && mesh.geometry.dispose) {
      try { mesh.geometry.dispose(); } catch (e) {}
    }
    if (mesh.material && mesh.material.dispose) {
      try { mesh.material.dispose(); } catch (e2) {}
    }
    item.mesh = null;
  }

  function clearAllMeshes() {
    for (let i = 0; i < items.length; i++) disposeMesh(items[i]);
  }

  function findById(id) {
    for (let i = 0; i < items.length; i++) {
      if (items[i] && items[i].id === id) return items[i];
    }
    return null;
  }

  function findIndex(id) {
    for (let i = 0; i < items.length; i++) {
      if (items[i] && items[i].id === id) return i;
    }
    return -1;
  }

  function attachGizmo(item) {
    if (!item || !window.isMoveModeOn || !window.v3MoveGizmo || typeof window.v3MoveGizmo.selectExternal !== "function") return;
    window.v3MoveGizmo.selectExternal({
      getPos: function () { return bottomCenter(item); },
      apply: function (dx, dy, dz) { moveBy(item.id, dx, dy, dz, true); },
      snap: false,
    });
  }

  function select(id) {
    if (selectedId) {
      const prev = findById(selectedId);
      if (prev) setHighlight(prev, false);
    }
    selectedId = id || null;
    if (selectedId) {
      const item = findById(selectedId);
      if (item) setHighlight(item, true);
      try { window.setSelectedJoint?.(null); } catch (e) {}
      attachGizmo(item);
      if (window.isRotateModeOn && window.v3RotateMode && typeof window.v3RotateMode.setStructureAxis === "function") {
        window.v3RotateMode.setStructureAxis(true);
      }
    } else if (window.v3MoveGizmo && typeof window.v3MoveGizmo.clearExternal === "function") {
      window.v3MoveGizmo.clearExternal();
    }
  }

  function nextOrigin() {
    const fy = productFloorY();
    if (!items.length) return { x: 0, y: fy, z: 0 };
    let maxX = -Infinity;
    for (let i = 0; i < items.length; i++) {
      const box = worldAabb(items[i]);
      if (box.maxX > maxX) maxX = box.maxX;
    }
    if (!Number.isFinite(maxX)) maxX = 0;
    return { x: maxX + GAP_MM, y: fy, z: 0 };
  }

  function add(userX, userY, userZ, opts) {
    if (!productOn()) return { ok: false, reason: "製品実寸描画が無効なため構造物は配置できません" };
    const x = num(userX);
    const y = num(userY);
    const z = num(userZ);
    if (!validSize(x) || !validSize(y) || !validSize(z)) {
      return { ok: false, reason: "X・Y・Zは正の有限数で入力してください" };
    }
    const origin = (opts && opts.origin) ? {
      x: Number.isFinite(num(opts.origin.x)) ? num(opts.origin.x) : 0,
      y: Number.isFinite(num(opts.origin.y)) ? num(opts.origin.y) : productFloorY(),
      z: Number.isFinite(num(opts.origin.z)) ? num(opts.origin.z) : 0,
    } : nextOrigin();
    const item = {
      id: (opts && opts.id) || nid(),
      userX: x,
      userY: y,
      userZ: z,
      yawDeg: wrapYaw(opts && opts.yawDeg),
      origin: origin,
      mesh: null,
    };
    items.push(item);
    makeMesh(item);
    // 追加直後は選択しない（通常色・ギズモ非表示）。クリック時のみ select。
    select(null);
    if (!(opts && opts.skipHistory)) {
      try { window.saveHistory?.("add structure"); } catch (e) {}
    }
    return { ok: true, item: item };
  }

  function remove(id, skipHistory) {
    const i = findIndex(id);
    if (i < 0) return false;
    disposeMesh(items[i]);
    items.splice(i, 1);
    if (selectedId === id) {
      selectedId = null;
      if (window.v3MoveGizmo && typeof window.v3MoveGizmo.clearExternal === "function") {
        window.v3MoveGizmo.clearExternal();
      }
    }
    if (!skipHistory) {
      try { window.saveHistory?.("delete structure"); } catch (e) {}
    }
    return true;
  }

  function removeSelected() {
    if (!selectedId) return false;
    return remove(selectedId);
  }

  function moveBy(id, dx, dy, dz, skipHistory) {
    const item = findById(id);
    if (!item) return false;
    item.origin.x += Number(dx) || 0;
    item.origin.y += Number(dy) || 0;
    item.origin.z += Number(dz) || 0;
    applyMesh(item);
    if (!skipHistory) {
      try { window.saveHistory?.("move structure"); } catch (e) {}
    }
    if (window.v3MoveGizmo && typeof window.v3MoveGizmo.place === "function") {
      window.v3MoveGizmo.place();
    }
    return true;
  }

  function rotateBy(deg) {
    const item = selectedId ? findById(selectedId) : null;
    if (!item) return false;
    const before = bottomCenter(item);
    item.yawDeg = wrapYaw(item.yawDeg + deg);
    const after = bottomCenter(item);
    item.origin.x += before.x - after.x;
    item.origin.z += before.z - after.z;
    applyMesh(item);
    try { window.saveHistory?.("rotate structure"); } catch (e) {}
    if (window.v3MoveGizmo && typeof window.v3MoveGizmo.place === "function") {
      window.v3MoveGizmo.place();
    }
    return true;
  }

  function resize(id, userX, userY, userZ) {
    const item = findById(id);
    if (!item) return { ok: false, reason: "構造物がありません" };
    const x = num(userX);
    const y = num(userY);
    const z = num(userZ);
    if (!validSize(x) || !validSize(y) || !validSize(z)) {
      return { ok: false, reason: "X・Y・Zは正の有限数で入力してください" };
    }
    item.userX = x;
    item.userY = y;
    item.userZ = z;
    applyMesh(item);
    try { window.saveHistory?.("resize structure"); } catch (e) {}
    return { ok: true, item: item };
  }

  function snapshotFields() {
    return items.map(function (item) {
      return {
        id: item.id,
        userX: item.userX,
        userY: item.userY,
        userZ: item.userZ,
        yawDeg: item.yawDeg,
        origin: { x: item.origin.x, y: item.origin.y, z: item.origin.z },
      };
    });
  }

  function loadFromSnapshot(data) {
    clearAllMeshes();
    items = [];
    selectedId = null;
    const raw = (data && Array.isArray(data.structures)) ? data.structures : [];
    for (let i = 0; i < raw.length; i++) {
      const s = raw[i];
      if (!s) continue;
      const x = num(s.userX);
      const y = num(s.userY);
      const z = num(s.userZ);
      if (!validSize(x) || !validSize(y) || !validSize(z)) continue;
      const origin = s.origin || {};
      const item = {
        id: (typeof s.id === "string" && s.id) ? s.id : nid(),
        userX: x,
        userY: y,
        userZ: z,
        yawDeg: wrapYaw(s.yawDeg),
        origin: {
          x: Number.isFinite(num(origin.x)) ? num(origin.x) : 0,
          y: Number.isFinite(num(origin.y)) ? num(origin.y) : 0,
          z: Number.isFinite(num(origin.z)) ? num(origin.z) : 0,
        },
        mesh: null,
      };
      items.push(item);
      makeMesh(item);
    }
  }

  function rebuildMeshes() {
    for (let i = 0; i < items.length; i++) {
      if (!items[i].mesh) makeMesh(items[i]);
      else applyMesh(items[i]);
    }
  }

  function pickAt(clientX, clientY) {
    const THREE = T();
    if (!THREE || !window.camera || !window.renderer) return null;
    const el = window.renderer.domElement;
    const rect = el.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(mouse, window.camera);
    const meshes = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i] && items[i].mesh && items[i].mesh.visible !== false) meshes.push(items[i].mesh);
    }
    if (!meshes.length) return null;
    const hits = ray.intersectObjects(meshes, false);
    if (!hits.length) return null;
    const mesh = hits[0].object;
    const id = mesh.userData && mesh.userData.structureId;
    const idx = findIndex(id);
    if (idx < 0) return null;
    return { kind: "structure", index: idx, id: id, mesh: mesh, data: items[idx], point: hits[0].point };
  }

  function meshesForPick() {
    const out = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i] && items[i].mesh && items[i].mesh.visible !== false) out.push(items[i].mesh);
    }
    return out;
  }

  function classifyMesh(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.v3Structure) {
        const id = cur.userData.structureId;
        const idx = findIndex(id);
        if (idx >= 0) return { kind: "structure", index: idx, id: id, mesh: items[idx].mesh, data: items[idx] };
      }
      cur = cur.parent;
    }
    return null;
  }

  function onPick(hit, ev) {
    if (!hit || hit.kind !== "structure") return false;
    if (ev && ev.altKey) {
      remove(hit.id);
      return true;
    }
    const now = Date.now();
    const isDbl = !!(ev && (ev.type === "dblclick" || ev.detail === 2))
      || (lastClickId === hit.id && (now - lastClickAt) < 400);
    lastClickAt = now;
    lastClickId = hit.id;
    select(hit.id);
    if (isDbl) openEdit(hit.id);
    return true;
  }

  function ensureEdit() {
    if (editEl || typeof document === "undefined") return editEl;
    const wrap = document.createElement("div");
    wrap.id = "v3-struct-edit";
    wrap.style.cssText = "display:none;position:fixed;inset:0;z-index:240;background:rgba(15,23,42,.45);align-items:center;justify-content:center;";
    wrap.innerHTML = '<div style="background:#0f172a;color:#e2e8f0;padding:16px 18px;border-radius:10px;min-width:260px;box-shadow:0 12px 40px rgba(0,0,0,.35);font:13px/1.45 sans-serif;">'
      + '<div style="font-weight:600;margin-bottom:10px;">構造物の寸法</div>'
      + '<label style="display:block;margin:6px 0;">X（幅 mm）<input id="v3-st-x" type="number" min="0.001" step="0.1" style="width:100%;margin-top:2px;"></label>'
      + '<label style="display:block;margin:6px 0;">Y（奥行 mm）<input id="v3-st-y" type="number" min="0.001" step="0.1" style="width:100%;margin-top:2px;"></label>'
      + '<label style="display:block;margin:6px 0;">Z（高さ mm）<input id="v3-st-z" type="number" min="0.001" step="0.1" style="width:100%;margin-top:2px;"></label>'
      + '<div id="v3-st-err" style="color:#fca5a5;min-height:1.2em;margin:6px 0;"></div>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;">'
      + '<button type="button" id="v3-st-cancel">キャンセル</button>'
      + '<button type="button" id="v3-st-ok">確定</button></div></div>';
    document.body.appendChild(wrap);
    wrap.querySelector("#v3-st-cancel").addEventListener("click", function () { hideEdit(); });
    wrap.querySelector("#v3-st-ok").addEventListener("click", function () { commitEdit(); });
    wrap.addEventListener("click", function (ev) {
      if (ev.target === wrap) hideEdit();
    });
    editEl = wrap;
    return wrap;
  }

  function openEdit(id) {
    const item = findById(id || selectedId);
    if (!item) return;
    const el = ensureEdit();
    if (!el) return;
    el.style.display = "flex";
    el.dataset.id = item.id;
    el.querySelector("#v3-st-x").value = String(item.userX);
    el.querySelector("#v3-st-y").value = String(item.userY);
    el.querySelector("#v3-st-z").value = String(item.userZ);
    el.querySelector("#v3-st-err").textContent = "";
    el.querySelector("#v3-st-x").focus();
  }

  function hideEdit() {
    if (editEl) editEl.style.display = "none";
  }

  function commitEdit() {
    if (!editEl) return;
    const id = editEl.dataset.id;
    const x = parseSize(editEl.querySelector("#v3-st-x").value);
    const y = parseSize(editEl.querySelector("#v3-st-y").value);
    const z = parseSize(editEl.querySelector("#v3-st-z").value);
    const r = resize(id, x, y, z);
    if (!r.ok) {
      editEl.querySelector("#v3-st-err").textContent = r.reason || "入力が不正です";
      return;
    }
    hideEdit();
  }

  function fillAddForm(root) {
    if (!root) return;
    const host = document.createElement("div");
    host.className = "v3-st-add";
    if (!productOn()) {
      const p = document.createElement("p");
      p.className = "v3-len-board-note";
      p.textContent = "製品実寸描画が無効なため、構造物は配置できません。";
      host.appendChild(p);
      root.appendChild(host);
      return;
    }
    const status = window.v3MeasureProduct && typeof window.v3MeasureProduct.getDrawStatus === "function"
      ? window.v3MeasureProduct.getDrawStatus()
      : (window.v3ProductDraw && typeof window.v3ProductDraw.lastStatus === "function" ? window.v3ProductDraw.lastStatus() : null);
    if (status && status.ok === false) {
      const warn = document.createElement("p");
      warn.className = "v3-len-board-note";
      warn.textContent = "一部のラックは製品実寸が未確定でCAD描画です。構造物との正確な位置関係は検証できません。";
      host.appendChild(warn);
    }
    function field(id, label) {
      const wrap = document.createElement("label");
      wrap.className = "v3-len-board-field";
      wrap.style.display = "block";
      wrap.style.margin = "8px 0";
      wrap.appendChild(document.createTextNode(label));
      const inp = document.createElement("input");
      inp.id = id;
      inp.type = "number";
      inp.min = String(MIN_MM);
      inp.step = "0.1";
      inp.inputMode = "decimal";
      inp.style.width = "100%";
      wrap.appendChild(inp);
      return wrap;
    }
    host.appendChild(field("v3-st-add-x", "X（幅 mm）"));
    host.appendChild(field("v3-st-add-y", "Y（奥行 mm）"));
    host.appendChild(field("v3-st-add-z", "Z（高さ mm）"));
    const err = document.createElement("div");
    err.id = "v3-st-add-err";
    err.style.color = "#b91c1c";
    err.style.minHeight = "1.2em";
    host.appendChild(err);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "追加";
    btn.className = "v3-len-mode is-on";
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      const x = parseSize((document.getElementById("v3-st-add-x") || {}).value);
      const y = parseSize((document.getElementById("v3-st-add-y") || {}).value);
      const z = parseSize((document.getElementById("v3-st-add-z") || {}).value);
      const r = add(x, y, z);
      err.textContent = r.ok ? "" : (r.reason || "追加できません");
    });
    host.appendChild(btn);
    root.appendChild(host);
  }

  function wrapFns() {
    if (hooked || typeof window === "undefined") return;
    hooked = true;
    const origSel = window.setSelectedJoint;
    if (typeof origSel === "function" && !origSel.__v3StWrapped) {
      window.setSelectedJoint = function (idx) {
        if (typeof idx === "number" && idx >= 0 && selectedId) select(null);
        return origSel.apply(this, arguments);
      };
      window.setSelectedJoint.__v3StWrapped = true;
    }
    const origMove = window.setMoveMode;
    if (typeof origMove === "function" && !origMove.__v3StWrapped) {
      window.setMoveMode = function (on) {
        const result = origMove.apply(this, arguments);
        if (on && selectedId) {
          const item = findById(selectedId);
          if (item) attachGizmo(item);
        }
        return result;
      };
      window.setMoveMode.__v3StWrapped = true;
    }
    const origRot = window.setRotateMode;
    if (typeof origRot === "function" && !origRot.__v3StWrapped) {
      window.setRotateMode = function (on) {
        const result = origRot.apply(this, arguments);
        if (on && selectedId && window.v3RotateMode && typeof window.v3RotateMode.setStructureAxis === "function") {
          window.v3RotateMode.setStructureAxis(true);
        }
        return result;
      };
      window.setRotateMode.__v3StWrapped = true;
    }
    if (typeof document !== "undefined") {
      document.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape") hideEdit();
      }, true);
      document.addEventListener("dblclick", function (ev) {
        if (ev.button != null && ev.button !== 0) return;
        const canvas = window.v3CadOps && typeof window.v3CadOps.canvas === "function"
          ? window.v3CadOps.canvas()
          : (window.renderer && window.renderer.domElement);
        if (!canvas || (ev.target !== canvas && !(canvas.contains && canvas.contains(ev.target)))) return;
        const hit = window.v3CadOps && typeof window.v3CadOps.pickAt === "function"
          ? window.v3CadOps.pickAt(ev.clientX, ev.clientY)
          : null;
        if (!hit || hit.kind !== "structure") return;
        ev.preventDefault();
        ev.stopPropagation();
        select(hit.id);
        openEdit(hit.id);
      }, true);
    }
  }

  window.v3Structures = {
    list: list,
    add: add,
    remove: remove,
    removeSelected: removeSelected,
    select: select,
    selectedId: function () { return selectedId; },
    hasSelection: function () { return !!selectedId; },
    moveBy: moveBy,
    rotateBy: rotateBy,
    resize: resize,
    worldAabb: worldAabb,
    worldCenter: worldCenter,
    bottomCenter: bottomCenter,
    snapshotFields: snapshotFields,
    loadFromSnapshot: loadFromSnapshot,
    rebuildMeshes: rebuildMeshes,
    clearAll: function () {
      clearAllMeshes();
      items = [];
      selectedId = null;
    },
    pickAt: pickAt,
    meshesForPick: meshesForPick,
    classifyMesh: classifyMesh,
    onPick: onPick,
    fillAddForm: fillAddForm,
    openEdit: openEdit,
    canPlace: productOn,
    productOn: productOn,
    productFloorY: productFloorY,
    inspect: function (id) {
      const item = findById(id || selectedId);
      if (!item) return null;
      const box = worldAabb(item);
      const mesh = item.mesh;
      return {
        id: item.id,
        userX: item.userX,
        userY: item.userY,
        userZ: item.userZ,
        yawDeg: item.yawDeg,
        origin: { x: item.origin.x, y: item.origin.y, z: item.origin.z },
        box: box,
        meshScale: mesh && mesh.scale ? { x: mesh.scale.x, y: mesh.scale.y, z: mesh.scale.z } : null,
        meshPos: mesh && mesh.position ? { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z } : null,
      };
    },
  };

  wrapFns();
  if (typeof window.addEventListener === "function") {
    window.addEventListener("load", wrapFns);
  }
})();
