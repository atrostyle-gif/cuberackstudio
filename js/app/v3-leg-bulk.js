// =========================================================
// LEGメニュー / 脚選択 / 脚部一括設定
// - 既存脚のみ対象（脚なし JB には追加しない）
// - 個別 setFoot を再利用し、履歴は一括で 1 回
// =========================================================
(function () {
  "use strict";

  const SELECT_HEX = 0xef4444;
  let editEl = null;
  let menuEl = null;
  let hudEl = null;
  let selected = Object.create(null); // legIndex -> true
  let selectMode = false;
  let highlightBackup = Object.create(null);

  function F() {
    return window.v3LevelingFoot || null;
  }

  function legs() {
    return window.legs || [];
  }

  function joints() {
    return window.joints || [];
  }

  function uiBMax() {
    const api = F();
    const n = api && Number(api.UI_B_MAX);
    return Number.isFinite(n) && n > 0 ? n : 20;
  }

  function clampB(v) {
    const api = F();
    if (api && typeof api.fieldsFromRaw === "function") {
      return api.fieldsFromRaw({ footKind: "leveling", footBCount: v }).footBCount;
    }
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < 0) return 0;
    const max = uiBMax();
    return n > max ? max : n;
  }

  function resolveJointIndex(leg) {
    if (!leg) return -1;
    if (typeof window.resolveLegJointIndex === "function") {
      const idx = window.resolveLegJointIndex(leg);
      if (Number.isFinite(idx)) return idx;
    }
    const ji = Number(leg.jointIndex);
    return Number.isFinite(ji) ? ji : -1;
  }

  function selectedLegIndexes() {
    const list = legs();
    const out = [];
    Object.keys(selected).forEach(function (key) {
      const idx = Number(key);
      if (!Number.isFinite(idx) || !selected[idx]) return;
      if (!list[idx]) {
        delete selected[idx];
        return;
      }
      out.push(idx);
    });
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  function selectedCount() {
    return selectedLegIndexes().length;
  }

  function hasSelectedLegs() {
    return selectedCount() > 0;
  }

  // 既に脚がある JB だけ。脚なし JB は対象外。
  function collectTargetLegIndexes(scope) {
    const list = legs();
    const out = [];
    if (scope === "selected") {
      return selectedLegIndexes().filter(function (idx) {
        const leg = list[idx];
        if (!leg) return false;
        const ji = resolveJointIndex(leg);
        return ji >= 0 && !!joints()[ji];
      });
    }
    for (let i = 0; i < list.length; i++) {
      const leg = list[i];
      if (!leg) continue;
      const ji = resolveJointIndex(leg);
      if (!(ji >= 0) || !joints()[ji]) continue;
      out.push(i);
    }
    return out;
  }

  function partWeightG(key) {
    if (typeof window.getPartInfo === "function") {
      const info = window.getPartInfo(key, "IRON");
      const w = info && Number(info.unitWeightG);
      if (Number.isFinite(w) && w > 0) return w;
    }
    if (key === "levelingFootA") return 40;
    if (key === "levelingFootB") return 55;
    if (key === "leg") return null;
    return null;
  }

  function previewFields(kind, bCount) {
    const api = F();
    if (api && typeof api.fieldsFromRaw === "function") {
      return api.fieldsFromRaw({ footKind: kind, footBCount: bCount });
    }
    if (kind === "leveling") return { footKind: "leveling", footBCount: clampB(bCount) };
    return { footKind: "standard", footBCount: 0 };
  }

  function extensionOf(fields) {
    const api = F();
    if (api && typeof api.extensionMm === "function") return api.extensionMm(fields);
    if (fields && fields.footKind === "leveling") {
      return 5 + 15 * clampB(fields.footBCount);
    }
    return 0;
  }

  function weightPerLegG(fields) {
    if (!fields || fields.footKind !== "leveling") {
      return partWeightG("leg");
    }
    const a = partWeightG("levelingFootA");
    const b = partWeightG("levelingFootB");
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return a + b * clampB(fields.footBCount);
  }

  function fmtWeight(w) {
    if (!Number.isFinite(w)) return "未設定";
    return (Math.round(w * 10) / 10) + " g";
  }

  // 製品実寸ON時、標準LEGの実描画は Group 子ではなく InstancePool ハンドル
  // (userData.v3LegBase / v3LegCone)。子メッシュだけ塗っても画面は変わらない。
  function collectHighlightTargets(leg) {
    const out = [];
    const seen = typeof Set === "function" ? new Set() : null;
    function push(mesh) {
      if (!mesh || (seen && seen.has(mesh))) return;
      if (seen) seen.add(mesh);
      out.push(mesh);
    }
    const root = leg && leg.mesh;
    if (!root) return out;
    const ud = root.userData || {};
    push(ud.v3LegBase);
    push(ud.v3LegCone);
    push(ud.v3FootAMesh);
    const bs = ud.v3FootBMeshes;
    if (bs && bs.length) {
      for (let i = 0; i < bs.length; i++) {
        if (bs[i] && bs[i].visible !== false) push(bs[i]);
      }
    }
    if (ud.v3Leveling && typeof root.traverse === "function") {
      root.traverse(function (obj) {
        if (obj && obj.isMesh) push(obj);
      });
    }
    if (!out.length && typeof root.traverse === "function") {
      root.traverse(function (obj) {
        if (obj && obj.isMesh) push(obj);
      });
    } else if (!out.length && root.isMesh) {
      push(root);
    }
    return out;
  }

  function notePool() {
    if (window.v3InstancePool && typeof window.v3InstancePool.note === "function") {
      window.v3InstancePool.note();
    }
  }

  function applyHighlight(legIndex, on) {
    const leg = legs()[legIndex];
    if (!leg || !leg.mesh) return;
    const targets = collectHighlightTargets(leg);
    if (on) {
      if (!highlightBackup[legIndex]) highlightBackup[legIndex] = [];
      const bag = highlightBackup[legIndex];
      if (!bag.length) {
        targets.forEach(function (mesh) {
          if (!mesh.userData) mesh.userData = {};
          const mat = mesh.material;
          const mats = Array.isArray(mat) ? mat : (mat ? [mat] : []);
          const entry = {
            mesh: mesh,
            hadLegSelHL: typeof mesh.userData._v3LegSelHL === "number" ? mesh.userData._v3LegSelHL : null,
            mats: mats.map(function (m) {
              return {
                mat: m,
                emissive: m && m.emissive && typeof m.emissive.getHex === "function" ? m.emissive.getHex() : null,
                emissiveIntensity: m && typeof m.emissiveIntensity === "number" ? m.emissiveIntensity : null,
              };
            }),
          };
          bag.push(entry);
          // InstancedMesh は userData 経由で一時色（材質・保存データは書き換えない）
          mesh.userData._v3LegSelHL = SELECT_HEX;
          mats.forEach(function (m) {
            if (!m || !m.emissive || typeof m.emissive.setHex !== "function") return;
            // LevelingFoot など非インスタンス実メッシュ用
            if (!(mesh.userData && mesh.userData.v3Instanced)) {
              m.emissive.setHex(SELECT_HEX);
              m.emissiveIntensity = 0.7;
              m.needsUpdate = true;
            }
          });
        });
      }
      notePool();
      return;
    }
    const bag = highlightBackup[legIndex];
    if (!bag) return;
    bag.forEach(function (entry) {
      const mesh = entry.mesh;
      if (!mesh) return;
      if (!mesh.userData) mesh.userData = {};
      if (entry.hadLegSelHL == null) delete mesh.userData._v3LegSelHL;
      else mesh.userData._v3LegSelHL = entry.hadLegSelHL;
      (entry.mats || []).forEach(function (item) {
        const m = item.mat;
        if (!m || !m.emissive) return;
        if (!(mesh.userData && mesh.userData.v3Instanced)) {
          if (item.emissive != null && typeof m.emissive.setHex === "function") m.emissive.setHex(item.emissive);
          if (item.emissiveIntensity != null) m.emissiveIntensity = item.emissiveIntensity;
          m.needsUpdate = true;
        }
      });
    });
    delete highlightBackup[legIndex];
    notePool();
  }

  function refreshHighlights() {
    const idxs = selectedLegIndexes();
    Object.keys(highlightBackup).forEach(function (key) {
      applyHighlight(Number(key), false);
    });
    idxs.forEach(function (idx) {
      applyHighlight(idx, true);
    });
  }

  function clearSelection() {
    selectedLegIndexes().forEach(function (idx) {
      delete selected[idx];
      applyHighlight(idx, false);
    });
    selected = Object.create(null);
    highlightBackup = Object.create(null);
    syncHud();
    if (editEl && editEl.classList.contains("is-open")) syncEditLabels();
  }

  function toggleLegSelection(legIndex) {
    const list = legs();
    if (!list[legIndex]) return false;
    if (selected[legIndex]) {
      delete selected[legIndex];
      applyHighlight(legIndex, false);
    } else {
      selected[legIndex] = true;
      applyHighlight(legIndex, true);
    }
    syncHud();
    if (editEl && editEl.classList.contains("is-open")) syncEditLabels();
    return true;
  }

  function ensureHud() {
    if (hudEl || typeof document === "undefined") return hudEl;
    const el = document.createElement("div");
    el.id = "v3-leg-select-hud";
    el.setAttribute("hidden", "");
    el.innerHTML = ""
      + '<div class="v3-leg-select-hud-main">'
      + '<span id="v3-leg-select-count">選択脚数 0</span>'
      + '<button type="button" id="v3-leg-select-clear">選択解除</button>'
      + '<button type="button" id="v3-leg-select-bulk">一括設定</button>'
      + '<button type="button" id="v3-leg-select-cancel">キャンセル</button>'
      + "</div>";
    document.body.appendChild(el);
    el.querySelector("#v3-leg-select-clear").addEventListener("click", function () {
      clearSelection();
    });
    el.querySelector("#v3-leg-select-bulk").addEventListener("click", function () {
      openEditor();
    });
    el.querySelector("#v3-leg-select-cancel").addEventListener("click", function () {
      exitSelectMode();
    });
    hudEl = el;
    return el;
  }

  function syncHud() {
    const el = ensureHud();
    if (!el) return;
    const n = selectedCount();
    el.querySelector("#v3-leg-select-count").textContent = "選択脚数 " + n;
    if (selectMode) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  }

  function enterSelectMode() {
    hideMenu();
    selectMode = true;
    if (typeof window.v3SetToolMode === "function") window.v3SetToolMode("legSelect");
    else window.__V3_TOOL_MODE__ = "legSelect";
    try {
      if (window.isMeasureModeOn) window.setMeasureMode?.(false);
      if (window.isMoveModeOn) window.setMoveMode?.(false);
      if (window.isRotateModeOn) window.setRotateMode?.(false);
      if (window.isDeleteModeOn) window.setDeleteMode?.(false);
      if (window.isDuplicateModeOn) window.setDuplicateMode?.(false);
      if (window.isConnectModeOn) window.setConnectMode?.(false);
      if (window.isLengthEditModeOn) window.setLengthEditMode?.(false);
      if (window.isBoardModeOn) window.setBoardMode?.(false);
    } catch (e) {}
    syncHud();
    refreshHighlights();
    if (typeof window.v3CadToolbar?.syncActive === "function") window.v3CadToolbar.syncActive();
  }

  function exitSelectMode(opts) {
    selectMode = false;
    if (!(opts && opts.keepSelection)) clearSelection();
    else syncHud();
    if (!(opts && opts.keepToolMode) && window.__V3_TOOL_MODE__ === "legSelect") {
      if (typeof window.v3SetToolMode === "function") window.v3SetToolMode("select");
      else window.__V3_TOOL_MODE__ = "select";
    }
    const el = ensureHud();
    if (el) el.setAttribute("hidden", "");
    if (!(opts && opts.keepToolMode) && typeof window.v3CadToolbar?.syncActive === "function") {
      window.v3CadToolbar.syncActive();
    }
  }

  function isSelectMode() {
    return !!selectMode || window.__V3_TOOL_MODE__ === "legSelect";
  }

  function handlePickAtClient(clientX, clientY) {
    if (!isSelectMode()) return false;
    if (!window.v3CadOps || typeof window.v3CadOps.pickAt !== "function") return false;
    const hit = window.v3CadOps.pickAt(clientX, clientY, { includeLeg: true, preferLeg: true });
    if (!hit || hit.kind !== "leg" || !Number.isFinite(hit.index)) return true; // consume click, no JB/BEAM
    toggleLegSelection(hit.index);
    return true;
  }

  function ensureMenu() {
    if (menuEl || typeof document === "undefined") return menuEl;
    const el = document.createElement("div");
    el.id = "v3-leg-bulk-menu";
    el.className = "v3-leg-bulk-menu";
    el.setAttribute("role", "menu");
    el.setAttribute("hidden", "");
    el.innerHTML = ""
      + '<button type="button" role="menuitem" data-v3-leg-bulk-action="toggle">LEG ON/OFF</button>'
      + '<button type="button" role="menuitem" data-v3-leg-bulk-action="select">LEG設定</button>';
    document.body.appendChild(el);
    el.addEventListener("click", function (ev) {
      const btn = ev.target && ev.target.closest && ev.target.closest("[data-v3-leg-bulk-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-v3-leg-bulk-action");
      hideMenu();
      if (action === "toggle") {
        exitSelectMode();
        if (typeof window.v3EnterLegToolMode === "function") window.v3EnterLegToolMode();
        else if (typeof window.v3ForceLegToolMode === "function") window.v3ForceLegToolMode();
        return;
      }
      if (action === "select") {
        enterSelectMode();
      }
    });
    document.addEventListener("click", function (ev) {
      if (!menuEl || menuEl.hasAttribute("hidden")) return;
      if (ev.target && ev.target.closest && (
        ev.target.closest("#v3-leg-bulk-menu")
        || ev.target.closest("#v3-cad-leg")
        || ev.target.closest('[data-v3-cad-cmd="leg"]')
      )) return;
      hideMenu();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        hideMenu();
        if (isSelectMode() && !(editEl && editEl.classList.contains("is-open"))) {
          exitSelectMode();
        }
      }
    });
    menuEl = el;
    return el;
  }

  function hideMenu() {
    if (!menuEl) return;
    menuEl.setAttribute("hidden", "");
    menuEl.classList.remove("is-open");
    const btn = document.getElementById("v3-cad-leg");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function showMenu(anchor) {
    const el = ensureMenu();
    if (!el || !anchor) return;
    const r = anchor.getBoundingClientRect();
    el.removeAttribute("hidden");
    el.classList.add("is-open");
    el.style.left = Math.round(r.left) + "px";
    el.style.top = Math.round(r.bottom + 4) + "px";
    const btn = document.getElementById("v3-cad-leg");
    if (btn) btn.setAttribute("aria-expanded", "true");
    requestAnimationFrame(function () {
      const br = el.getBoundingClientRect();
      let left = r.left;
      let top = r.bottom + 4;
      if (left + br.width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - br.width - 8);
      if (top + br.height > window.innerHeight - 8) top = Math.max(8, r.top - br.height - 4);
      el.style.left = Math.round(left) + "px";
      el.style.top = Math.round(top) + "px";
    });
  }

  function toggleMenu(anchor) {
    if (menuEl && !menuEl.hasAttribute("hidden")) {
      hideMenu();
      return;
    }
    showMenu(anchor || document.getElementById("v3-cad-leg"));
  }

  function ensureEdit() {
    if (editEl || typeof document === "undefined") return editEl;
    const max = uiBMax();
    const wrap = document.createElement("div");
    wrap.id = "v3-leg-bulk-edit";
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = ""
      + '<div class="v3-leg-bulk-dialog" role="dialog" aria-modal="true" aria-labelledby="v3-leg-bulk-title">'
      + '<div class="v3-cmd-pop-titlebar">'
      + '<span class="v3-cmd-pop-title" id="v3-leg-bulk-title">脚部一括設定</span>'
      + '<button type="button" class="v3-cmd-pop-x" id="v3-leg-bulk-close" title="閉じる" aria-label="閉じる">×</button>'
      + "</div>"
      + '<div class="v3-leg-bulk-body">'
      + '<div class="v3-leg-bulk-section">'
      + '<div class="v3-leg-bulk-label">適用範囲</div>'
      + '<label class="v3-leg-bulk-radio"><input type="radio" name="v3-leg-bulk-scope" value="selected" checked> <span id="v3-leg-bulk-scope-selected-label">選択したLEG（0脚）</span></label>'
      + '<label class="v3-leg-bulk-radio"><input type="radio" name="v3-leg-bulk-scope" value="all"> <span id="v3-leg-bulk-scope-all-label">すべてのLEG（0脚）</span></label>'
      + "</div>"
      + '<div class="v3-leg-bulk-section">'
      + '<div class="v3-leg-bulk-label">脚部の種類</div>'
      + '<label class="v3-leg-bulk-radio"><input type="radio" name="v3-leg-bulk-kind" value="standard" checked> 標準LEG</label>'
      + '<label class="v3-leg-bulk-radio"><input type="radio" name="v3-leg-bulk-kind" value="leveling"> LevelingFoot</label>'
      + "</div>"
      + '<div class="v3-leg-bulk-b-wrap" id="v3-leg-bulk-b-wrap" hidden>'
      + '<span class="v3-leg-bulk-b-label">Extension 個数</span>'
      + '<div class="v3-leg-bulk-stepper">'
      + '<button type="button" id="v3-leg-bulk-b-minus" aria-label="減らす">−</button>'
      + '<input id="v3-leg-bulk-b" type="number" min="0" max="' + max + '" step="1" value="0" inputmode="numeric">'
      + '<button type="button" id="v3-leg-bulk-b-plus" aria-label="増やす">+</button>'
      + "</div>"
      + "</div>"
      + '<div class="v3-leg-bulk-summary" id="v3-leg-bulk-summary"></div>'
      + '<div class="v3-leg-bulk-actions">'
      + '<button type="button" class="v3-leg-bulk-cancel" id="v3-leg-bulk-cancel">キャンセル</button>'
      + '<button type="button" class="v3-leg-bulk-apply" id="v3-leg-bulk-apply">一括適用</button>'
      + "</div>"
      + "</div></div>";
    document.body.appendChild(wrap);
    wrap.querySelector("#v3-leg-bulk-close").addEventListener("click", hideEdit);
    wrap.querySelector("#v3-leg-bulk-cancel").addEventListener("click", hideEdit);
    wrap.addEventListener("click", function (ev) {
      if (ev.target === wrap) hideEdit();
    });
    wrap.querySelectorAll('input[name="v3-leg-bulk-scope"], input[name="v3-leg-bulk-kind"]').forEach(function (el) {
      el.addEventListener("change", syncEditLabels);
    });
    wrap.querySelector("#v3-leg-bulk-b").addEventListener("input", syncEditLabels);
    wrap.querySelector("#v3-leg-bulk-b").addEventListener("change", syncEditLabels);
    wrap.querySelector("#v3-leg-bulk-b-minus").addEventListener("click", function () { nudgeB(-1); });
    wrap.querySelector("#v3-leg-bulk-b-plus").addEventListener("click", function () { nudgeB(1); });
    wrap.querySelector("#v3-leg-bulk-apply").addEventListener("click", onApply);
    editEl = wrap;
    return wrap;
  }

  function currentScope() {
    const el = editEl && editEl.querySelector('input[name="v3-leg-bulk-scope"]:checked');
    return el && el.value === "all" ? "all" : "selected";
  }

  function currentKind() {
    const el = editEl && editEl.querySelector('input[name="v3-leg-bulk-kind"]:checked');
    return el && el.value === "leveling" ? "leveling" : "standard";
  }

  function nudgeB(delta) {
    if (!editEl || currentKind() !== "leveling") return;
    const input = editEl.querySelector("#v3-leg-bulk-b");
    input.value = String(clampB(Number(input.value) + delta));
    syncEditLabels();
  }

  function syncEditLabels() {
    if (!editEl) return;
    const kind = currentKind();
    const bWrap = editEl.querySelector("#v3-leg-bulk-b-wrap");
    const bInput = editEl.querySelector("#v3-leg-bulk-b");
    const selectedOpt = editEl.querySelector('input[name="v3-leg-bulk-scope"][value="selected"]');
    const selectedLabel = selectedOpt && selectedOpt.closest("label");
    const canSelected = hasSelectedLegs();
    const selectedN = selectedCount();
    const allN = collectTargetLegIndexes("all").length;

    const selText = editEl.querySelector("#v3-leg-bulk-scope-selected-label");
    const allText = editEl.querySelector("#v3-leg-bulk-scope-all-label");
    if (selText) selText.textContent = "選択したLEG（" + selectedN + "脚）";
    if (allText) allText.textContent = "すべてのLEG（" + allN + "脚）";

    if (selectedOpt) {
      selectedOpt.disabled = !canSelected;
      if (!canSelected && currentScope() === "selected") {
        const allOpt = editEl.querySelector('input[name="v3-leg-bulk-scope"][value="all"]');
        if (allOpt) allOpt.checked = true;
      }
    }
    if (selectedLabel) selectedLabel.classList.toggle("is-disabled", !canSelected);

    if (kind === "leveling") {
      bWrap.removeAttribute("hidden");
      bInput.value = String(clampB(bInput.value));
    } else {
      bWrap.setAttribute("hidden", "");
      bInput.value = "0";
    }

    const fields = previewFields(kind, kind === "leveling" ? Number(bInput.value) : 0);
    const targets = collectTargetLegIndexes(currentScope());
    const ext = extensionOf(fields);
    const w = weightPerLegG(fields);
    const lines = [];
    lines.push("対象脚数 " + targets.length + " 脚");
    lines.push("標準LEGからの延長 +" + ext + " mm");
    if (fields.footKind === "leveling") {
      lines.push("1脚あたりの重量 " + fmtWeight(w) + "（Base＋Extension）");
    } else {
      lines.push("1脚あたりの重量 " + fmtWeight(w) + "（標準LEG）");
    }
    if (currentScope() === "selected" && !canSelected) {
      lines.push("脚が未選択のため「選択したLEG」は使えません。LEG設定で脚を選ぶか、「すべてのLEG」を使ってください。");
    }
    editEl.querySelector("#v3-leg-bulk-summary").textContent = lines.join("\n");

    const applyBtn = editEl.querySelector("#v3-leg-bulk-apply");
    const blocked = targets.length === 0 || (currentScope() === "selected" && !canSelected);
    applyBtn.disabled = blocked;
  }

  function afterBulkSideEffects() {
    if (typeof window.requestEstimateRender === "function") {
      window.requestEstimateRender("leg bulk");
    }
    if (window.v3ProductDraw && typeof window.v3ProductDraw.applyNow === "function") {
      window.v3ProductDraw.applyNow();
    }
    if (window.v3Pushrod && typeof window.v3Pushrod.syncMeshes === "function") {
      try { window.v3Pushrod.syncMeshes(); } catch (e1) {}
    }
    if (window.v3Measure && typeof window.v3Measure.refresh === "function") {
      try { window.v3Measure.refresh(); } catch (e2) {}
    }
    refreshHighlights();
  }

  function applyBulk(opts) {
    const api = F();
    if (!api || typeof api.setFoot !== "function") return { ok: false, changed: 0, reason: "no-api" };
    const scope = (opts && opts.scope) === "all" ? "all" : "selected";
    if (scope === "selected" && !hasSelectedLegs()) {
      return { ok: false, changed: 0, reason: "no-selection" };
    }
    const fields = previewFields(opts && opts.footKind, opts && opts.footBCount);
    const indexes = collectTargetLegIndexes(scope);
    function snap(leg) {
      if (typeof api.snapshotFields === "function") {
        return api.snapshotFields(leg) || { footKind: "standard", footBCount: 0 };
      }
      return {
        footKind: leg && leg.footKind === "leveling" ? "leveling" : "standard",
        footBCount: leg && leg.footKind === "leveling" ? clampB(leg.footBCount) : 0,
      };
    }
    let changed = 0;
    for (let i = 0; i < indexes.length; i++) {
      const idx = indexes[i];
      const leg = legs()[idx];
      const prev = snap(leg);
      api.setFoot(idx, fields, { skipHistory: true });
      const next = snap(legs()[idx]);
      if (prev.footKind !== next.footKind || prev.footBCount !== next.footBCount) changed += 1;
    }
    if (!(opts && opts.skipHistory) && typeof window.saveHistory === "function") {
      window.saveHistory("leg bulk");
    }
    afterBulkSideEffects();
    return { ok: true, changed: changed, count: indexes.length, fields: fields, scope: scope };
  }

  function onApply() {
    if (!editEl) return;
    const kind = currentKind();
    const b = kind === "leveling" ? clampB(editEl.querySelector("#v3-leg-bulk-b").value) : 0;
    const result = applyBulk({
      scope: currentScope(),
      footKind: kind,
      footBCount: b,
    });
    if (result && result.ok) hideEdit();
  }

  function openEditor() {
    hideMenu();
    const el = ensureEdit();
    if (!el) return false;
    el.classList.add("is-open");
    el.setAttribute("aria-hidden", "false");
    const canSelected = hasSelectedLegs();
    el.querySelectorAll('input[name="v3-leg-bulk-scope"]').forEach(function (input) {
      if (input.value === "selected") {
        input.disabled = !canSelected;
        input.checked = !!canSelected;
      } else {
        input.checked = !canSelected;
      }
    });
    el.querySelectorAll('input[name="v3-leg-bulk-kind"]').forEach(function (input) {
      input.checked = input.value === "standard";
    });
    el.querySelector("#v3-leg-bulk-b").value = "0";
    syncEditLabels();
    return true;
  }

  function hideEdit() {
    if (!editEl) return;
    editEl.classList.remove("is-open");
    editEl.setAttribute("aria-hidden", "true");
  }

  window.v3LegBulk = {
    collectTargetLegIndexes: collectTargetLegIndexes,
    applyBulk: applyBulk,
    openEditor: openEditor,
    hideEdit: hideEdit,
    showMenu: showMenu,
    hideMenu: hideMenu,
    toggleMenu: toggleMenu,
    enterSelectMode: enterSelectMode,
    exitSelectMode: exitSelectMode,
    isSelectMode: isSelectMode,
    handlePickAtClient: handlePickAtClient,
    clearSelection: clearSelection,
    selectedLegIndexes: selectedLegIndexes,
    selectedCount: selectedCount,
    hasSelectedLegs: hasSelectedLegs,
    toggleLegSelection: toggleLegSelection,
    weightPerLegG: weightPerLegG,
    extensionOf: extensionOf,
    previewFields: previewFields,
  };
})();
