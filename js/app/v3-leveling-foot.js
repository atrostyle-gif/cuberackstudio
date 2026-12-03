// =========================================================
// レベリングフット A / B
// - 既存 LEG と交換。ラック本体・グリッド床面は動かさない
// - 延長は理論値: 5 + 15×B数量。接地面 = 22 + 延長
// - 単価は未登録（仮値を正本にしない）。重量は IRON 確定値を parts-catalog に持つ
// =========================================================
(function () {
  "use strict";

  const KEY_A = "levelingFootA";
  const KEY_B = "levelingFootB";
  const KIND_STANDARD = "standard";
  const KIND_LEVELING = "leveling";
  const OD_MM = 25;
  const RADIUS_MM = OD_MM / 2;
  const A_BODY_H = 17.5;
  const B_BODY_H = 15;
  const A_EXTEND_MM = 5;
  const STANDARD_CONTACT_MM = 22;
  const A_BASE_H = 5;
  const A_CONE_H = A_BODY_H - A_BASE_H;
  const A_CONE_R_TOP = 7.5;
  const UI_B_MAX = 20;

  function T() { return window.THREE; }
  function legs() { return window.legs || []; }

  function jbHalf() {
    if (typeof window.getVerticalJbHalfMm === "function") {
      const n = Number(window.getVerticalJbHalfMm());
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 9.1;
  }

  function standardContact() {
    if (typeof window.getFloorToBottomJbCenterMm === "function") {
      const n = Number(window.getFloorToBottomJbCenterMm());
      if (Number.isFinite(n) && n > 0) return n;
    }
    return STANDARD_CONTACT_MM;
  }

  function clampBCount(v) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < 0) return 0;
    if (n > UI_B_MAX) return UI_B_MAX;
    return n;
  }

  function normalizeKind(kind) {
    return kind === KIND_LEVELING ? KIND_LEVELING : KIND_STANDARD;
  }

  function isLeveling(legOrKind) {
    if (!legOrKind) return false;
    if (typeof legOrKind === "string") return normalizeKind(legOrKind) === KIND_LEVELING;
    return normalizeKind(legOrKind.footKind) === KIND_LEVELING;
  }

  function bCount(leg) {
    if (!isLeveling(leg)) return 0;
    return clampBCount(leg && leg.footBCount);
  }

  function extensionMm(leg) {
    if (!isLeveling(leg)) return 0;
    return A_EXTEND_MM + B_BODY_H * bCount(leg);
  }

  function contactFromJbCenterMm(leg) {
    return standardContact() + extensionMm(leg);
  }

  function fieldsFromRaw(raw) {
    const kind = normalizeKind(raw && raw.footKind);
    const count = kind === KIND_LEVELING ? clampBCount(raw && raw.footBCount) : 0;
    return { footKind: kind, footBCount: count };
  }

  function applyFields(leg, raw) {
    if (!leg) return leg;
    const next = fieldsFromRaw(raw);
    if (next.footKind === KIND_STANDARD) {
      delete leg.footKind;
      delete leg.footBCount;
    } else {
      leg.footKind = KIND_LEVELING;
      leg.footBCount = next.footBCount;
      leg.material = "IRON";
    }
    return leg;
  }

  function snapshotFields(leg) {
    if (!isLeveling(leg)) return null;
    return { footKind: KIND_LEVELING, footBCount: bCount(leg) };
  }

  function countParts(list) {
    const src = Array.isArray(list) ? list : legs();
    let leg = 0;
    let a = 0;
    let b = 0;
    let boss = 0;
    for (let i = 0; i < src.length; i++) {
      const item = src[i];
      if (!item) continue;
      boss += 1;
      if (isLeveling(item)) {
        a += 1;
        b += bCount(item);
      } else {
        leg += 1;
      }
    }
    return { leg: leg, levelingFootA: a, levelingFootB: b, legBoss: boss };
  }

  function maxExtensionMm(list) {
    const src = Array.isArray(list) ? list : legs();
    let max = 0;
    for (let i = 0; i < src.length; i++) {
      const n = extensionMm(src[i]);
      if (n > max) max = n;
    }
    return max;
  }

  function maxContactMm(list) {
    const src = Array.isArray(list) ? list : legs();
    if (!src.length) return standardContact();
    let max = 0;
    for (let i = 0; i < src.length; i++) {
      const n = contactFromJbCenterMm(src[i]);
      if (n > max) max = n;
    }
    return max || standardContact();
  }

  function jointOf(leg, jointIndex) {
    const idx = Number.isFinite(jointIndex) ? jointIndex
      : (typeof window.resolveLegJointIndex === "function" ? window.resolveLegJointIndex(leg) : (leg && leg.jointIndex));
    const js = window.joints || [];
    return { idx: idx, joint: js[idx] || null };
  }

  function displayJoint(idx, fallback) {
    if (window.v3ProductDraw && typeof window.v3ProductDraw.displayJoint === "function") {
      const w = window.v3ProductDraw.displayJoint(idx);
      if (w) return w;
    }
    return fallback;
  }

  function footMaterial() {
    if (window.legMaterial && window.legMaterial.clone) return window.legMaterial.clone();
    const THREE = T();
    if (!THREE) return null;
    return new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.35, roughness: 0.55 });
  }

  function makeAMesh(mat) {
    const THREE = T();
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(RADIUS_MM, RADIUS_MM, A_BASE_H, 32),
      mat
    );
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(A_CONE_R_TOP, RADIUS_MM, A_CONE_H, 32),
      mat.clone ? mat.clone() : mat
    );
    base.position.y = -A_BODY_H / 2 + A_BASE_H / 2;
    cone.position.y = base.position.y + A_BASE_H / 2 + A_CONE_H / 2;
    base.userData.v3FootPart = "footABase";
    cone.userData.v3FootPart = "footACone";
    g.add(base);
    g.add(cone);
    g.userData.v3FootA = true;
    return g;
  }

  function makeBMesh(mat) {
    const THREE = T();
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(RADIUS_MM, RADIUS_MM, B_BODY_H, 32),
      mat
    );
    mesh.userData.v3FootB = true;
    mesh.userData.v3FootPart = "footB";
    return mesh;
  }

  function layoutLocal(group, count) {
    const n = clampBCount(count);
    const contact = standardContact() + A_EXTEND_MM + B_BODY_H * n;
    const a = group.userData.v3FootAMesh;
    const bs = group.userData.v3FootBMeshes || [];
    if (a) {
      const aBottom = -contact + B_BODY_H * n;
      a.position.y = aBottom + A_BODY_H / 2;
    }
    for (let i = 0; i < bs.length; i++) {
      bs[i].position.y = -contact + B_BODY_H * i + B_BODY_H / 2;
      bs[i].visible = i < n;
    }
    group.userData.v3FootContact = contact;
    group.userData.v3FootBCount = n;
  }

  function createMesh(jointIndex, opts) {
    const THREE = T();
    const js = window.joints || [];
    const j = js[jointIndex];
    if (!THREE || !j) return null;
    const fields = fieldsFromRaw(opts);
    const mat = footMaterial();
    const group = new THREE.Group();
    const a = makeAMesh(mat);
    group.add(a);
    const bMeshes = [];
    for (let i = 0; i < UI_B_MAX; i++) {
      const b = makeBMesh(mat.clone ? mat.clone() : mat);
      b.visible = false;
      group.add(b);
      bMeshes.push(b);
    }
    group.userData = {
      type: "leg",
      jointIndex: jointIndex,
      jointId: (j && typeof j.id === "string") ? j.id : null,
      v3Leveling: true,
      v3FootAMesh: a,
      v3FootBMeshes: bMeshes,
    };
    layoutLocal(group, fields.footBCount);
    const w = displayJoint(jointIndex, j);
    group.position.set(w.x, w.y, w.z);
    if (typeof rackGroup !== "undefined" && rackGroup) rackGroup.add(group);
    else if (window.rackGroup) window.rackGroup.add(group);
    return group;
  }

  function placeAtJoint(leg, jointIndex) {
    if (!leg || !leg.mesh) return;
    const found = jointOf(leg, jointIndex);
    if (!found.joint) return;
    const w = displayJoint(found.idx, found.joint);
    if (leg.mesh.userData) {
      leg.mesh.userData.type = "leg";
      leg.mesh.userData.jointIndex = found.idx;
      if (leg.jointId) leg.mesh.userData.jointId = leg.jointId;
    }
    if (leg.mesh.userData && leg.mesh.userData.v3Leveling) {
      layoutLocal(leg.mesh, bCount(leg));
      leg.mesh.position.set(w.x, w.y, w.z);
      return;
    }
    const offsetY = (Number(window.LEG_TOTAL_HEIGHT) || 12.9) / 2 + jbHalf();
    leg.mesh.position.set(w.x, w.y - offsetY, w.z);
  }

  function rebuildMesh(leg) {
    if (!leg) return null;
    const idx = typeof window.resolveLegJointIndex === "function"
      ? window.resolveLegJointIndex(leg)
      : leg.jointIndex;
    if (typeof idx !== "number" || idx < 0) return null;
    if (typeof window.disposeLegMesh === "function") window.disposeLegMesh(leg);
    const mesh = isLeveling(leg)
      ? createMesh(idx, leg)
      : (typeof window.createLegMeshForJointIndex === "function" ? window.createLegMeshForJointIndex(idx) : null);
    leg.mesh = mesh;
    if (mesh && typeof window.applyMaterialColorToMesh === "function") {
      window.applyMaterialColorToMesh(mesh, isLeveling(leg) ? "IRON" : (leg.material || "IRON"));
    }
    return mesh;
  }

  function bounds(leg) {
    const found = jointOf(leg);
    const j = found.joint;
    if (!j) return null;
    const w = displayJoint(found.idx, j);
    const contact = contactFromJbCenterMm(leg);
    const top = w.y - jbHalf();
    const bottom = w.y - contact;
    const r = isLeveling(leg) ? RADIUS_MM : (Number(window.LEG_BASE_R) || 12.5);
    return {
      minX: w.x - r,
      maxX: w.x + r,
      minY: bottom,
      maxY: top,
      minZ: w.z - r,
      maxZ: w.z + r,
      cx: w.x,
      cy: (bottom + top) / 2,
      cz: w.z,
    };
  }

  function setFoot(legIndex, raw, opts) {
    const list = legs();
    const leg = list[legIndex];
    if (!leg) return false;
    const prev = snapshotFields(leg) || { footKind: KIND_STANDARD, footBCount: 0 };
    applyFields(leg, raw);
    const next = snapshotFields(leg) || { footKind: KIND_STANDARD, footBCount: 0 };
    const changed = prev.footKind !== next.footKind || prev.footBCount !== next.footBCount;
    if (changed || (leg.mesh && !!leg.mesh.userData.v3Leveling !== isLeveling(leg))) {
      rebuildMesh(leg);
    } else if (leg.mesh && leg.mesh.userData && leg.mesh.userData.v3Leveling) {
      placeAtJoint(leg, leg.jointIndex);
    }
    if (opts && opts.skipHistory) return true;
    if (changed) {
      if (typeof window.saveHistory === "function") window.saveHistory("leveling foot");
      if (typeof window.requestEstimateRender === "function") window.requestEstimateRender("leveling foot");
      if (window.v3ProductDraw && typeof window.v3ProductDraw.applyNow === "function") {
        window.v3ProductDraw.applyNow();
      }
      // Extension 個数変更に保存済み寸法を追従させる（Pushrod onPushrodChanged と同経路）
      if (window.v3Measure && typeof window.v3Measure.refresh === "function") {
        try { window.v3Measure.refresh(); } catch (eRefresh) {}
      }
    }
    return true;
  }

  let editEl = null;

  function ensureEdit() {
    if (editEl || typeof document === "undefined") return editEl;
    const wrap = document.createElement("div");
    wrap.id = "v3-foot-edit";
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = ''
      + '<div class="v3-foot-dialog" role="dialog" aria-modal="true" aria-labelledby="v3-foot-title">'
      + '<div class="v3-cmd-pop-titlebar">'
      + '<span class="v3-cmd-pop-title" id="v3-foot-title">脚部設定</span>'
      + '<button type="button" class="v3-cmd-pop-x" id="v3-foot-close" title="閉じる" aria-label="閉じる">×</button>'
      + '</div>'
      + '<div class="v3-foot-body">'
      + '<div class="v3-foot-radios">'
      + '<label class="v3-foot-radio"><input type="radio" name="v3-foot-kind" value="standard"> 標準LEG</label>'
      + '<label class="v3-foot-radio"><input type="radio" name="v3-foot-kind" value="leveling"> レベリングフット</label>'
      + '</div>'
      + '<div class="v3-foot-b-wrap" id="v3-foot-b-wrap" hidden>'
      + '<span class="v3-foot-b-label">Extension 連結数</span>'
      + '<div class="v3-foot-stepper">'
      + '<button type="button" id="v3-foot-b-minus" aria-label="減らす">−</button>'
      + '<input id="v3-foot-b" type="number" min="0" max="' + UI_B_MAX + '" step="1" value="0" inputmode="numeric">'
      + '<button type="button" id="v3-foot-b-plus" aria-label="増やす">+</button>'
      + '</div>'
      + '</div>'
      + '<div class="v3-foot-ext" id="v3-foot-ext">標準LEGからの延長 +0 mm</div>'
      + '<p class="v3-foot-note" id="v3-foot-note">JB中心〜接地面 22 mm · IRON</p>'
      + '</div></div>';
    document.body.appendChild(wrap);
    wrap.querySelector("#v3-foot-close").addEventListener("click", hideEdit);
    wrap.addEventListener("click", function (ev) {
      if (ev.target === wrap) hideEdit();
    });
    wrap.querySelectorAll('input[name="v3-foot-kind"]').forEach(function (el) {
      el.addEventListener("change", onEditChange);
    });
    wrap.querySelector("#v3-foot-b").addEventListener("input", onEditChange);
    wrap.querySelector("#v3-foot-b").addEventListener("change", onEditChange);
    wrap.querySelector("#v3-foot-b-minus").addEventListener("click", function () { nudgeB(-1); });
    wrap.querySelector("#v3-foot-b-plus").addEventListener("click", function () { nudgeB(1); });
    editEl = wrap;
    return wrap;
  }

  function currentKind() {
    const el = editEl && editEl.querySelector('input[name="v3-foot-kind"]:checked');
    return el && el.value === KIND_LEVELING ? KIND_LEVELING : KIND_STANDARD;
  }

  function nudgeB(delta) {
    if (!editEl || currentKind() !== KIND_LEVELING) return;
    const input = editEl.querySelector("#v3-foot-b");
    input.value = String(clampBCount(Number(input.value) + delta));
    onEditChange();
  }

  function syncEditLabels() {
    if (!editEl) return;
    const kind = currentKind();
    const bWrap = editEl.querySelector("#v3-foot-b-wrap");
    const bInput = editEl.querySelector("#v3-foot-b");
    const dummy = { footKind: kind, footBCount: kind === KIND_LEVELING ? clampBCount(bInput.value) : 0 };
    const ext = extensionMm(dummy);
    const contact = contactFromJbCenterMm(dummy);
    if (kind === KIND_LEVELING) bWrap.removeAttribute("hidden");
    else bWrap.setAttribute("hidden", "");
    editEl.querySelector("#v3-foot-ext").textContent = "標準LEGからの延長 +" + ext + " mm";
    editEl.querySelector("#v3-foot-note").textContent = "JB中心〜接地面 " + contact + " mm · IRON";
  }

  function onEditChange() {
    if (!editEl) return;
    const idx = Number(editEl.dataset.legIndex);
    if (!Number.isFinite(idx)) return;
    const kind = currentKind();
    const b = kind === KIND_LEVELING ? clampBCount(editEl.querySelector("#v3-foot-b").value) : 0;
    if (kind === KIND_LEVELING) editEl.querySelector("#v3-foot-b").value = String(b);
    setFoot(idx, { footKind: kind, footBCount: b });
    syncEditLabels();
  }

  function openEditor(legIndex) {
    const list = legs();
    const leg = list[legIndex];
    if (!leg) return false;
    const el = ensureEdit();
    if (!el) return false;
    el.classList.add("is-open");
    el.setAttribute("aria-hidden", "false");
    el.dataset.legIndex = String(legIndex);
    const kind = isLeveling(leg) ? KIND_LEVELING : KIND_STANDARD;
    el.querySelectorAll('input[name="v3-foot-kind"]').forEach(function (input) {
      input.checked = input.value === kind;
    });
    el.querySelector("#v3-foot-b").value = String(bCount(leg));
    syncEditLabels();
    return true;
  }

  function hideEdit() {
    if (!editEl) return;
    editEl.classList.remove("is-open");
    editEl.setAttribute("aria-hidden", "true");
  }

  function syncMeshes() {
    const list = legs();
    for (let i = 0; i < list.length; i++) {
      const lg = list[i];
      if (!isLeveling(lg) || !lg.mesh) continue;
      placeAtJoint(lg, lg.jointIndex);
    }
  }

  function aParts(group, part) {
    const a = group && group.userData && group.userData.v3FootAMesh;
    if (!a) return [];
    const tagged = [];
    a.traverse(function (obj) {
      if (obj && obj.isMesh && obj.userData && obj.userData.v3FootPart === part) tagged.push(obj);
    });
    if (tagged.length) return tagged;
    if (part === "footABase" && a.children && a.children[0]) return [a.children[0]];
    if (part === "footACone" && a.children && a.children[1]) return [a.children[1]];
    return [];
  }

  function bParts(group) {
    const bs = (group && group.userData && group.userData.v3FootBMeshes) || [];
    const out = [];
    for (let i = 0; i < bs.length; i++) {
      if (bs[i] && bs[i].visible !== false) out.push(bs[i]);
    }
    return out;
  }

  function exportSnapshot() {
    const THREE = T();
    if (!THREE) return [];
    syncMeshes();
    const mtx = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    function collect(kind, take) {
      const items = [];
      const list = legs();
      for (let i = 0; i < list.length; i++) {
        const lg = list[i];
        if (!isLeveling(lg) || !lg.mesh) continue;
        lg.mesh.updateWorldMatrix(true, true);
        const meshes = take(lg.mesh) || [];
        for (let m = 0; m < meshes.length; m++) {
          const mesh = meshes[m];
          if (!mesh || mesh.visible === false) continue;
          mesh.updateWorldMatrix(true, false);
          mesh.matrixWorld.decompose(pos, quat, scl);
          mtx.compose(pos, quat, scl);
          const col = mesh.material && mesh.material.color ? mesh.material.color : null;
          items.push({
            arr: mtx.toArray(),
            r: col ? col.r : 0.07,
            gc: col ? col.g : 0.07,
            b: col ? col.b : 0.07,
          });
        }
      }
      if (!items.length) return null;
      const matrices = new Array(items.length * 16);
      const colors = new Array(items.length * 3);
      for (let i = 0; i < items.length; i++) {
        for (let k = 0; k < 16; k++) matrices[i * 16 + k] = items[i].arr[k];
        colors[i * 3] = items[i].r;
        colors[i * 3 + 1] = items[i].gc;
        colors[i * 3 + 2] = items[i].b;
      }
      return { kind: kind, mat: "IRON", count: items.length, matrices: matrices, colors: colors };
    }
    const out = [];
    const aBase = collect("footABase", function (g) { return aParts(g, "footABase"); });
    const aCone = collect("footACone", function (g) { return aParts(g, "footACone"); });
    const ext = collect("footB", function (g) { return bParts(g); });
    if (aBase) out.push(aBase);
    if (aCone) out.push(aCone);
    if (ext) out.push(ext);
    return out;
  }

  function expandBox(box, THREERef) {
    if (!box || !THREERef) return box;
    const list = legs();
    for (let i = 0; i < list.length; i++) {
      const lg = list[i];
      if (!isLeveling(lg)) continue;
      const b = bounds(lg);
      if (!b) continue;
      box.expandByPoint(new THREERef.Vector3(b.minX, b.minY, b.minZ));
      box.expandByPoint(new THREERef.Vector3(b.maxX, b.maxY, b.maxZ));
    }
    return box;
  }

  function tryOpenAtClient(clientX, clientY) {
    if (!window.v3CadOps || typeof window.v3CadOps.pickAt !== "function") return false;
    // 脚メッシュ（標準LEG / Base / Extension）を直接拾ったときだけ開く。
    // preferLeg や「脚付きJB→脚編集」は、最上部JBの Pushrod 設定を奪うため使わない。
    const hit = window.v3CadOps.pickAt(clientX, clientY, { includeLeg: true, preferLeg: false });
    if (hit && hit.kind === "leg" && Number.isFinite(hit.index)) {
      return openEditor(hit.index);
    }
    return false;
  }

  window.v3LevelingFoot = {
    KEY_A: KEY_A,
    KEY_B: KEY_B,
    KIND_STANDARD: KIND_STANDARD,
    KIND_LEVELING: KIND_LEVELING,
    A_EXTEND_MM: A_EXTEND_MM,
    B_BODY_H: B_BODY_H,
    A_BODY_H: A_BODY_H,
    OD_MM: OD_MM,
    UI_B_MAX: UI_B_MAX,
    isLeveling: isLeveling,
    bCount: bCount,
    extensionMm: extensionMm,
    contactFromJbCenterMm: contactFromJbCenterMm,
    fieldsFromRaw: fieldsFromRaw,
    applyFields: applyFields,
    snapshotFields: snapshotFields,
    countParts: countParts,
    maxExtensionMm: maxExtensionMm,
    maxContactMm: maxContactMm,
    createMesh: createMesh,
    placeAtJoint: placeAtJoint,
    rebuildMesh: rebuildMesh,
    bounds: bounds,
    setFoot: setFoot,
    openEditor: openEditor,
    hideEdit: hideEdit,
    tryOpenAtClient: tryOpenAtClient,
    syncMeshes: syncMeshes,
    exportSnapshot: exportSnapshot,
    expandBox: expandBox,
  };

  window.getRackFootExtensionMaxMm = function getRackFootExtensionMaxMm() {
    return maxExtensionMm();
  };
  window.getRackMaxFootContactMm = function getRackMaxFootContactMm() {
    return maxContactMm();
  };
})();
