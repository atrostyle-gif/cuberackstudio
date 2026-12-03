// =========================================================
// Pushrod S / L
// 正本: 正式製品仕様（組立寸法）。CUBERACKFIT の 76〜95 / 106〜125 は使わない。
//   S: LEG＋JB＋Pushrod 90〜120 mm / L: 120〜150 mm / 調整幅 30 mm
// 内部 RANGE は取付基準 Y−9.1 を維持した導出値であり、単体実測ではない。
// ラック本体・共通床面は動かさない。
// =========================================================
(function () {
  "use strict";

  const KEY_S = "pushrodS";
  const KEY_L = "pushrodL";
  const KIND_CAP = "topcap";
  const KIND_S = "S";
  const KIND_L = "L";
  const LABEL_S = "Pushrod S";
  const LABEL_L = "Pushrod L";
  const PIPE_OD = 13;
  const PIPE_R = PIPE_OD / 2;
  const ASSEMBLY = {
    S: { min: 90, max: 120 },
    L: { min: 120, max: 150 },
  };
  // FIT pushrod.png の形状比。公式パッド径はない。シャフト外径のみ φ13（開口と一致）。
  const PAD_R = 16;
  const PAD_H = 3.2;
  const NECK_H = 5.5;
  const HEX_R = 7.6;
  const HEX_H = 2.6;

  const groups = [];

  function T() { return window.THREE; }
  function joints() { return window.joints || []; }

  function jbHalf() {
    if (typeof window.getVerticalJbHalfMm === "function") {
      const n = Number(window.getVerticalJbHalfMm());
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 9.1;
  }

  function floorToCenter() {
    if (typeof window.getFloorToBottomJbCenterMm === "function") {
      const n = Number(window.getFloorToBottomJbCenterMm());
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 22;
  }

  function commonFloorY() {
    if (typeof window.getProductFloorYMm === "function") {
      const n = Number(window.getProductFloorYMm());
      if (Number.isFinite(n)) return n;
    }
    return -floorToCenter();
  }

  function mountFace() {
    if (window.v3ProductDraw && typeof window.v3ProductDraw.mountFaceFromCenter === "function") {
      const n = Number(window.v3ProductDraw.mountFaceFromCenter("pole"));
      if (Number.isFinite(n) && n > 0) return n;
    }
    const R = jbHalf();
    const d2 = R * R - PIPE_R * PIPE_R;
    if (!(d2 > 1e-8)) return R;
    return Math.sqrt(d2);
  }

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  function displayJoint(index) {
    if (window.v3ProductDraw && typeof window.v3ProductDraw.displayJoint === "function") {
      const w = window.v3ProductDraw.displayJoint(index);
      if (w) return w;
    }
    const j = joints()[index];
    if (!j) return null;
    return { x: num(j.x), y: num(j.y), z: num(j.z) };
  }

  function normalizeType(raw) {
    const s = String(raw || "").trim().toUpperCase();
    if (s === KIND_S || s === "PUSHRODS" || s === KEY_S.toUpperCase()) return KIND_S;
    if (s === KIND_L || s === "PUSHRODL" || s === KEY_L.toUpperCase()) return KIND_L;
    return null;
  }

  function typeOf(jointOrRaw) {
    if (!jointOrRaw) return null;
    if (typeof jointOrRaw === "string") return normalizeType(jointOrRaw);
    return normalizeType(jointOrRaw.pushrodType);
  }

  function assemblyOf(type) {
    const t = normalizeType(type);
    return t ? ASSEMBLY[t] : null;
  }

  function verticalPitch() {
    if (typeof window.getVerticalJointThicknessMm === "function") {
      const n = Number(window.getVerticalJointThicknessMm());
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 18.0;
  }

  function rangeOf(type) {
    const assy = assemblyOf(type);
    if (!assy) return null;
    const fromCenterMin = assy.min - floorToCenter();
    const fromCenterMax = assy.max - floorToCenter();
    const half = jbHalf();
    return {
      min: fromCenterMin + half,
      max: fromCenterMax + half,
    };
  }

  function keyOf(type) {
    const t = normalizeType(type);
    if (t === KIND_S) return KEY_S;
    if (t === KIND_L) return KEY_L;
    return null;
  }

  function labelOf(type) {
    const t = normalizeType(type);
    if (t === KIND_S) return LABEL_S;
    if (t === KIND_L) return LABEL_L;
    return "TopCap";
  }

  function hasPoleUp(jointIndex) {
    if (typeof jointIndex !== "number" || jointIndex < 0) return false;
    const js = joints();
    const j = js[jointIndex];
    if (!j) return false;
    const ps = window.poles || [];
    const eps = 1e-3;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!p || (p.a !== jointIndex && p.b !== jointIndex)) continue;
      const other = p.a === jointIndex ? p.b : p.a;
      const o = js[other];
      if (!o) continue;
      if (Math.abs(num(o.x) - num(j.x)) < eps && Math.abs(num(o.z) - num(j.z)) < eps && num(o.y) > num(j.y) + eps) {
        return true;
      }
    }
    return false;
  }

  function canAttach(jointIndex) {
    const j = joints()[jointIndex];
    if (!j) return false;
    return !hasPoleUp(jointIndex);
  }

  function applyFields(joint, raw) {
    if (!joint) return joint;
    const t = typeOf(raw);
    if (!t) delete joint.pushrodType;
    else joint.pushrodType = t;
    return joint;
  }

  function snapshotFields(joint) {
    const t = typeOf(joint);
    return t ? { pushrodType: t } : null;
  }

  function countParts(list) {
    const src = Array.isArray(list) ? list : joints();
    let s = 0;
    let l = 0;
    for (let i = 0; i < src.length; i++) {
      const t = typeOf(src[i]);
      if (t === KIND_S) s += 1;
      else if (t === KIND_L) l += 1;
    }
    return { pushrodS: s, pushrodL: l };
  }

  function jointHasTopCap(jointIndex, fallback) {
    if (typeOf(joints()[jointIndex])) return false;
    if (typeof fallback === "function") return !!fallback(jointIndex);
    return !hasPoleUp(jointIndex);
  }

  function lowestInColumn(jointIndex) {
    const js = joints();
    const j = js[jointIndex];
    if (!j) return { idx: jointIndex, joint: j };
    const eps = 1e-3;
    let idx = jointIndex;
    let best = j;
    for (let i = 0; i < js.length; i++) {
      const o = js[i];
      if (!o) continue;
      if (Math.abs(num(o.x) - num(j.x)) >= eps) continue;
      if (Math.abs(num(o.z) - num(j.z)) >= eps) continue;
      if (num(o.y) < num(best.y) - eps) {
        best = o;
        idx = i;
      }
    }
    return { idx: idx, joint: best };
  }

  function legAtJoint(jointIndex) {
    const list = window.legs || [];
    for (let i = 0; i < list.length; i++) {
      const leg = list[i];
      if (!leg) continue;
      const idx = typeof window.resolveLegJointIndex === "function"
        ? window.resolveLegJointIndex(leg)
        : leg.jointIndex;
      if (idx === jointIndex) return leg;
    }
    return null;
  }

  function contactYOfColumn(jointIndex) {
    const low = lowestInColumn(jointIndex);
    const w = displayJoint(low.idx) || { x: num(low.joint && low.joint.x), y: num(low.joint && low.joint.y), z: num(low.joint && low.joint.z) };
    const leg = legAtJoint(low.idx);
    let contact = floorToCenter();
    if (leg && window.v3LevelingFoot && typeof window.v3LevelingFoot.contactFromJbCenterMm === "function") {
      contact = window.v3LevelingFoot.contactFromJbCenterMm(leg);
    }
    return num(w.y) - contact;
  }

  function geomOf(jointIndex, typeHint) {
    const w = displayJoint(jointIndex);
    if (!w) return null;
    const t = normalizeType(typeHint) || typeOf(joints()[jointIndex]);
    const range = rangeOf(t);
    if (!range) return null;
    const half = jbHalf();
    const face = mountFace();
    const topDatumY = num(w.y) - half;
    const mountY = num(w.y) + face;
    const padMinY = topDatumY + range.min;
    const padMaxY = topDatumY + range.max;
    const floorY = commonFloorY();
    const contactY = contactYOfColumn(jointIndex);
    return {
      type: t,
      range: range,
      world: w,
      topDatumY: topDatumY,
      mountY: mountY,
      padMinY: padMinY,
      padMaxY: padMaxY,
      shaftMin: padMinY - mountY,
      shaftMax: padMaxY - mountY,
      drawLen: padMinY - mountY,
      floorY: floorY,
      contactY: contactY,
      hMinFloor: padMinY - floorY,
      hMaxFloor: padMaxY - floorY,
      hMinContact: padMinY - contactY,
      hMaxContact: padMaxY - contactY,
      travel: range.max - range.min,
    };
  }

  function fitOuterH(effectiveSum, poleCount, type) {
    const assy = assemblyOf(type);
    if (!assy) return null;
    const n = Number(poleCount);
    const poles = Number.isFinite(n) && n > 0 ? n : 0;
    const extra = poles * verticalPitch();
    const sum = Number(effectiveSum) || 0;
    return {
      min: assy.min + sum + extra,
      max: assy.max + sum + extra,
    };
  }

  function metalMat() {
    const THREE = T();
    const code = (typeof window.getPartTypeMaterial === "function")
      ? window.getPartTypeMaterial("topCap")
      : "IRON";
    const map = window.MATERIAL_COLOR || {};
    let hex = 0x4a4a50;
    if (code === "BS" && typeof map.BS === "number") hex = map.BS;
    else if (code === "SUS" && typeof map.SUS === "number") hex = map.SUS;
    else     if (code === "IRON" && typeof map.IRON === "number") hex = map.IRON;
    if (THREE) {
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        metalness: 0.42,
        roughness: 0.42,
      });
      mat.userData = mat.userData || {};
      mat.userData.v3PushrodMat = true;
      return mat;
    }
    return null;
  }

  function rangeMat() {
    const THREE = T();
    if (!THREE) return null;
    return new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      metalness: 0.05,
      roughness: 0.7,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
  }

  function tintGroup(group, jointIndex) {
    const THREE = T();
    if (!THREE || !group) return;
    let hex = 0;
    if (window.selectedJointIndex === jointIndex) hex = 0xef4444;
    const handle = (window.jointMeshes || [])[jointIndex];
    const ud = handle && handle.userData;
    if (!hex && ud && typeof ud._v3MeasHL === "number") hex = ud._v3MeasHL;
    group.traverse(function (obj) {
      if (!obj || !obj.isMesh || !obj.material) return;
      if (obj.userData && obj.userData.v3PushrodRange) return;
      const mat = obj.material;
      if (mat.emissive && typeof mat.emissive.setHex === "function") {
        if (hex) {
          mat.emissive.setHex(hex);
          mat.emissiveIntensity = 0.55;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
    });
  }

  function layoutLocal(group, geom) {
    if (!group || !geom) return;
    const shaft = group.userData.v3PushrodShaft;
    const neck = group.userData.v3PushrodNeck;
    const pad = group.userData.v3PushrodPad;
    const hexLow = group.userData.v3PushrodHexLow;
    const hexHigh = group.userData.v3PushrodHexHigh;
    const band = group.userData.v3PushrodRange;
    const localMount = geom.mountY - geom.world.y;
    const localPadTop = geom.padMinY - geom.world.y;
    const localPadMax = geom.padMaxY - geom.world.y;
    const shaftTop = localPadTop - PAD_H - NECK_H;
    const shaftLen = Math.max(0.2, shaftTop - localMount);
    const shaftMid = localMount + shaftLen / 2;
    if (shaft) {
      shaft.scale.set(1, shaftLen, 1);
      shaft.position.y = shaftMid;
    }
    if (hexLow) hexLow.position.y = localMount + Math.min(6, shaftLen * 0.18);
    if (hexHigh) hexHigh.position.y = shaftTop - Math.min(4, shaftLen * 0.12);
    if (neck) neck.position.y = shaftTop + NECK_H / 2;
    if (pad) pad.position.y = localPadTop - PAD_H / 2;
    if (band) {
      const travel = Math.max(0.2, localPadMax - localPadTop);
      band.scale.set(1, travel, 1);
      band.position.y = localPadTop + travel / 2;
    }
    group.userData.v3PushrodGeom = geom;
  }

  function makeGroup(jointIndex, geom) {
    const THREE = T();
    if (!THREE || !geom) return null;
    const mat = metalMat();
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(PIPE_R, PIPE_R, 1, 20), mat);
    const hexLow = new THREE.Mesh(new THREE.CylinderGeometry(HEX_R, HEX_R, HEX_H, 6), mat.clone());
    const hexHigh = new THREE.Mesh(new THREE.CylinderGeometry(HEX_R, HEX_R, HEX_H, 6), mat.clone());
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(PIPE_R * 0.72, HEX_R * 0.9, NECK_H, 16), mat.clone());
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(PAD_R, PAD_R, PAD_H, 28), mat.clone());
    const band = new THREE.Mesh(new THREE.CylinderGeometry(PAD_R * 0.72, PAD_R * 0.72, 1, 20), rangeMat());
    shaft.userData.v3PushrodPart = "shaft";
    pad.userData.v3PushrodPart = "pad";
    hexLow.userData.v3PushrodPart = "hex";
    hexHigh.userData.v3PushrodPart = "hex";
    neck.userData.v3PushrodPart = "neck";
    band.userData.v3PushrodRange = true;
    [shaft, hexLow, hexHigh, neck, pad, band].forEach(function (mesh) {
      mesh.frustumCulled = false;
    });
    group.add(shaft);
    group.add(hexLow);
    group.add(hexHigh);
    group.add(neck);
    group.add(pad);
    group.add(band);
    group.userData = {
      type: "pushrod",
      jointIndex: jointIndex,
      v3Pushrod: true,
      v3PushrodShaft: shaft,
      v3PushrodHexLow: hexLow,
      v3PushrodHexHigh: hexHigh,
      v3PushrodNeck: neck,
      v3PushrodPad: pad,
      v3PushrodRange: band,
    };
    layoutLocal(group, geom);
    group.position.set(geom.world.x, geom.world.y, geom.world.z);
    if (typeof rackGroup !== "undefined" && rackGroup) rackGroup.add(group);
    else if (window.rackGroup) window.rackGroup.add(group);
    return group;
  }

  function disposeGroup(group) {
    if (!group) return;
    if (group.parent) group.parent.remove(group);
    group.traverse(function (obj) {
      if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(function (m) { if (m && m.dispose) m.dispose(); });
      }
    });
  }

  function findGroup(jointIndex) {
    for (let i = 0; i < groups.length; i++) {
      if (groups[i] && groups[i].userData && groups[i].userData.jointIndex === jointIndex) return groups[i];
    }
    return null;
  }

  function dropInvalid() {
    const js = joints();
    for (let i = 0; i < js.length; i++) {
      if (typeOf(js[i]) && hasPoleUp(i)) {
        delete js[i].pushrodType;
      }
    }
  }

  function syncMeshes() {
    dropInvalid();
    const js = joints();
    const keep = {};
    for (let i = 0; i < js.length; i++) {
      const t = typeOf(js[i]);
      if (!t || !canAttach(i)) continue;
      const geom = geomOf(i, t);
      if (!geom) continue;
      let group = findGroup(i);
      if (!group) {
        group = makeGroup(i, geom);
        if (group) groups.push(group);
      } else {
        layoutLocal(group, geom);
        group.position.set(geom.world.x, geom.world.y, geom.world.z);
      }
      if (group) {
        keep[i] = true;
        group.userData.jointIndex = i;
        tintGroup(group, i);
      }
    }
    for (let i = groups.length - 1; i >= 0; i--) {
      const g = groups[i];
      const idx = g && g.userData && g.userData.jointIndex;
      if (!keep[idx]) {
        disposeGroup(g);
        groups.splice(i, 1);
      }
    }
  }

  function clearMeshes() {
    for (let i = groups.length - 1; i >= 0; i--) disposeGroup(groups[i]);
    groups.length = 0;
  }

  function setPushrod(jointIndex, raw, opts) {
    const js = joints();
    const j = js[jointIndex];
    if (!j) return false;
    const nextType = typeOf(raw);
    if (nextType && !canAttach(jointIndex)) return false;
    const prev = typeOf(j);
    applyFields(j, raw);
    const next = typeOf(j);
    syncMeshes();
    if (window.v3ProductDraw && typeof window.v3ProductDraw.applyNow === "function") {
      window.v3ProductDraw.applyNow();
    }
    if (window.v3Measure && typeof window.v3Measure.onPushrodChanged === "function") {
      try { window.v3Measure.onPushrodChanged(jointIndex); } catch (e) {}
    }
    if (opts && opts.skipHistory) return true;
    if (prev !== next) {
      if (typeof window.saveHistory === "function") window.saveHistory("pushrod");
    }
    // 見積はデバウンスを待たず即再集計する（パネルが古い明細のまま残るのを防ぐ）
    if (typeof window.calcAndRenderEstimate === "function") {
      try { window.calcAndRenderEstimate(); } catch (e) {}
    } else if (typeof window.requestEstimateRender === "function") {
      window.requestEstimateRender("pushrod");
    }
    return true;
  }

  let editEl = null;

  function ensureEdit() {
    if (editEl || typeof document === "undefined") return editEl;
    const wrap = document.createElement("div");
    wrap.id = "v3-pushrod-edit";
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = ""
      + '<div class="v3-pushrod-dialog" role="dialog" aria-modal="true" aria-labelledby="v3-pushrod-title">'
      + '<div class="v3-cmd-pop-titlebar">'
      + '<span class="v3-cmd-pop-title" id="v3-pushrod-title">上部設定</span>'
      + '<button type="button" class="v3-cmd-pop-x" id="v3-pushrod-close" title="閉じる" aria-label="閉じる">×</button>'
      + "</div>"
      + '<div class="v3-pushrod-body">'
      + '<div class="v3-pushrod-radios">'
      + '<label class="v3-pushrod-radio"><input type="radio" name="v3-pushrod-kind" value="topcap"> 標準 TopCap</label>'
      + '<label class="v3-pushrod-radio"><input type="radio" name="v3-pushrod-kind" value="S"> Pushrod S</label>'
      + '<label class="v3-pushrod-radio"><input type="radio" name="v3-pushrod-kind" value="L"> Pushrod L</label>'
      + "</div>"
      + '<div class="v3-pushrod-info" id="v3-pushrod-info" hidden>'
      + '<div class="v3-pushrod-ext" id="v3-pushrod-kind-line"></div>'
      + '<div class="v3-pushrod-row" id="v3-pushrod-hmin"></div>'
      + '<div class="v3-pushrod-row" id="v3-pushrod-hmax"></div>'
      + '<div class="v3-pushrod-row" id="v3-pushrod-range"></div>'
      + "</div>"
      + '<p class="v3-pushrod-note" id="v3-pushrod-note"></p>'
      + "</div></div>";
    document.body.appendChild(wrap);
    wrap.querySelector("#v3-pushrod-close").addEventListener("click", hideEdit);
    wrap.addEventListener("click", function (ev) {
      if (ev.target === wrap) hideEdit();
    });
    wrap.querySelectorAll('input[name="v3-pushrod-kind"]').forEach(function (el) {
      el.addEventListener("change", onEditChange);
    });
    editEl = wrap;
    return wrap;
  }

  function currentEditType() {
    const el = editEl && editEl.querySelector('input[name="v3-pushrod-kind"]:checked');
    return el ? normalizeType(el.value) : null;
  }

  function fmt(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return "—";
    return (Math.round(v * 10) / 10).toFixed(1);
  }

  // 上部設定ダイアログ用。列の最下JBに付く脚だけを見る（ラック全体の最低接地面は使わない）。
  function columnLegForDialog(jointIndex) {
    const low = lowestInColumn(jointIndex);
    return {
      lowIndex: low.idx,
      leg: legAtJoint(low.idx),
    };
  }

  function footDialogSummary(leg) {
    const F = window.v3LevelingFoot;
    if (!leg || !F || typeof F.isLeveling !== "function" || !F.isLeveling(leg)) {
      return { label: "標準LEG", extensionMm: 0, bCount: 0 };
    }
    const b = typeof F.bCount === "function" ? F.bCount(leg) : 0;
    const ext = typeof F.extensionMm === "function" ? F.extensionMm(leg) : 0;
    let label = "レベリングフット（Base";
    if (b > 0) label += "＋Extension×" + b;
    label += "）";
    return { label: label, extensionMm: ext, bCount: b };
  }

  function syncEditLabels() {
    if (!editEl) return;
    const idx = Number(editEl.dataset.jointIndex);
    const t = currentEditType();
    const info = editEl.querySelector("#v3-pushrod-info");
    const note = editEl.querySelector("#v3-pushrod-note");
    if (!t) {
      info.setAttribute("hidden", "");
      note.textContent = "上面は標準 TopCap です。POLE が接続されている面には装着できません。";
      return;
    }
    const geom = geomOf(idx, t);
    info.removeAttribute("hidden");
    const assy = assemblyOf(t);
    // メインは選択列の接地面基準（既存 geom.hMinContact / hMaxContact を再利用）。
    const cMin = geom && geom.hMinContact;
    const cMax = geom && geom.hMaxContact;
    editEl.querySelector("#v3-pushrod-kind-line").textContent =
      labelOf(t) + "（組立 " + fmt(cMin) + "〜" + fmt(cMax) + " mm）";
    editEl.querySelector("#v3-pushrod-hmin").textContent = "最小高さ " + fmt(cMin) + " mm";
    editEl.querySelector("#v3-pushrod-hmax").textContent = "最大高さ " + fmt(cMax) + " mm";
    editEl.querySelector("#v3-pushrod-range").textContent =
      "突っ張り可能範囲 " + (assy.max - assy.min) + " mm";

    const col = columnLegForDialog(idx);
    const foot = footDialogSummary(col.leg);
    let extra = "共通床面基準 最小 " + fmt(geom && geom.hMinFloor) + " / 最大 " + fmt(geom && geom.hMaxFloor) + " mm。";
    extra += " 脚部 " + foot.label;
    if (foot.extensionMm > 0) {
      extra += "（標準LEGから +" + fmt(foot.extensionMm) + " mm）";
    }
    if (!col.leg) {
      extra += "。この列に脚がないため標準接地面で表示";
    }
    extra += "。";
    note.textContent = extra;
  }

  function onEditChange() {
    if (!editEl) return;
    const idx = Number(editEl.dataset.jointIndex);
    if (!Number.isFinite(idx)) return;
    const t = currentEditType();
    if (t && !canAttach(idx) && !typeOf(joints()[idx])) {
      editEl.querySelectorAll('input[name="v3-pushrod-kind"]').forEach(function (input) {
        input.checked = input.value === KIND_CAP;
      });
      syncEditLabels();
      return;
    }
    setPushrod(idx, t ? { pushrodType: t } : { pushrodType: null });
    syncEditLabels();
  }

  function openEditor(jointIndex) {
    const j = joints()[jointIndex];
    if (!j) return false;
    if (!canAttach(jointIndex) && !typeOf(j)) return false;
    const el = ensureEdit();
    if (!el) return false;
    el.classList.add("is-open");
    el.setAttribute("aria-hidden", "false");
    el.dataset.jointIndex = String(jointIndex);
    const t = typeOf(j) || KIND_CAP;
    el.querySelectorAll('input[name="v3-pushrod-kind"]').forEach(function (input) {
      input.checked = input.value === t || (t === KIND_CAP && input.value === KIND_CAP);
    });
    syncEditLabels();
    return true;
  }

  function hideEdit() {
    if (!editEl) return;
    editEl.classList.remove("is-open");
    editEl.setAttribute("aria-hidden", "true");
  }

  function pickPushrodAt(clientX, clientY) {
    if (!window.raycaster || !window.camera || !T()) return -1;
    const canvas = window.renderer && window.renderer.domElement;
    if (!canvas) return -1;
    const rect = canvas.getBoundingClientRect();
    const mouse = new (T()).Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    window.raycaster.setFromCamera(mouse, window.camera);
    const live = groups.filter(function (g) { return g && g.visible !== false; });
    if (!live.length) return -1;
    const hits = window.raycaster.intersectObjects(live, true);
    if (!hits.length) return -1;
    let obj = hits[0].object;
    while (obj) {
      if (obj.userData && obj.userData.v3Pushrod && Number.isFinite(obj.userData.jointIndex)) {
        return obj.userData.jointIndex;
      }
      obj = obj.parent;
    }
    return -1;
  }

  function tryOpenAtClient(clientX, clientY) {
    const fromMesh = pickPushrodAt(clientX, clientY);
    if (fromMesh >= 0) return openEditor(fromMesh);
    if (!window.v3CadOps || typeof window.v3CadOps.pickAt !== "function") return false;
    const hit = window.v3CadOps.pickAt(clientX, clientY, { includeLeg: true });
    if (!hit) return false;
    if (hit.kind === "leg") return false;
    if (hit.kind === "joint" && Number.isFinite(hit.index)) {
      return openEditor(hit.index);
    }
    return false;
  }

  function exportSnapshot() {
    const THREE = T();
    if (!THREE) return [];
    syncMeshes();
    const mtx = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    function dump(kind, meshOf) {
      const items = [];
      for (let i = 0; i < groups.length; i++) {
        const grp = groups[i];
        const mesh = meshOf(grp);
        if (!mesh || !grp) continue;
        if (mesh.userData && mesh.userData.v3PushrodRange) continue;
        grp.updateWorldMatrix(true, true);
        mesh.updateWorldMatrix(true, false);
        mesh.matrixWorld.decompose(pos, quat, scl);
        mtx.compose(pos, quat, scl);
        const col = mesh.material && mesh.material.color ? mesh.material.color : null;
        items.push({
          arr: mtx.toArray(),
          r: col ? col.r : 0.3,
          gc: col ? col.g : 0.3,
          b: col ? col.b : 0.32,
        });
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
      return {
        kind: kind,
        mat: "IRON",
        count: items.length,
        matrices: matrices,
        colors: colors,
      };
    }
    const out = [];
    const shaft = dump("pushrodShaft", function (grp) { return grp.userData.v3PushrodShaft; });
    const hexLow = dump("pushrodHex", function (grp) { return grp.userData.v3PushrodHexLow; });
    const hexHigh = dump("pushrodHex", function (grp) { return grp.userData.v3PushrodHexHigh; });
    const pad = dump("pushrodPad", function (grp) { return grp.userData.v3PushrodPad; });
    const neck = dump("pushrodNeck", function (grp) { return grp.userData.v3PushrodNeck; });
    if (shaft) out.push(shaft);
    if (hexLow) out.push(hexLow);
    if (hexHigh) out.push(hexHigh);
    if (neck) out.push(neck);
    if (pad) out.push(pad);
    return out;
  }

  function maxPadY() {
    let max = -Infinity;
    const js = joints();
    for (let i = 0; i < js.length; i++) {
      if (!typeOf(js[i])) continue;
      const g = geomOf(i);
      if (g && g.padMaxY > max) max = g.padMaxY;
    }
    return Number.isFinite(max) ? max : null;
  }

  function topCapOuterY(jointIndex) {
    const w = displayJoint(jointIndex);
    if (!w) return null;
    if (typeof window.getTopOuterYFromJointMm === "function") {
      return window.getTopOuterYFromJointMm(w.y, true);
    }
    return num(w.y) + jbHalf() + 2.2;
  }

  function overallOuterHeight() {
    const js = joints();
    let any = false;
    let topMin = -Infinity;
    let topMax = -Infinity;
    let lowContact = Infinity;
    const seenCol = {};
    for (let i = 0; i < js.length; i++) {
      if (!js[i]) continue;
      const t = typeOf(js[i]);
      if (t) {
        any = true;
        const g = geomOf(i, t);
        if (g) {
          if (g.padMinY > topMin) topMin = g.padMinY;
          if (g.padMaxY > topMax) topMax = g.padMaxY;
        }
      } else if (!hasPoleUp(i)) {
        const y = topCapOuterY(i);
        if (y != null) {
          if (y > topMin) topMin = y;
          if (y > topMax) topMax = y;
        }
      }
      const low = lowestInColumn(i);
      const key = Math.round(num(low.joint && low.joint.x) / 5) * 5 + "_" + Math.round(num(low.joint && low.joint.z) / 5) * 5;
      if (!seenCol[key]) {
        seenCol[key] = true;
        const cy = contactYOfColumn(i);
        if (cy < lowContact) lowContact = cy;
      }
    }
    if (!any) return null;
    const floorY = commonFloorY();
    if (!Number.isFinite(lowContact)) lowContact = floorY;
    const minH = topMin - lowContact;
    const maxH = topMax - lowContact;
    if (!Number.isFinite(minH) || !Number.isFinite(maxH)) return null;
    return {
      min: minH,
      max: maxH,
      minFloor: topMin - floorY,
      maxFloor: topMax - floorY,
      contactY: lowContact,
      topMinY: topMin,
      topMaxY: topMax,
      text: (Math.round(minH * 10) / 10).toFixed(1) + "〜" + (Math.round(maxH * 10) / 10).toFixed(1),
    };
  }

  function classifyMesh(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.v3Pushrod && Number.isFinite(cur.userData.jointIndex)) {
        return {
          kind: "joint",
          index: cur.userData.jointIndex,
          mesh: cur,
          data: joints()[cur.userData.jointIndex],
          fromPushrod: true,
        };
      }
      cur = cur.parent;
    }
    return null;
  }

  function meshesForPick() {
    const out = [];
    for (let i = 0; i < groups.length; i++) {
      if (groups[i] && groups[i].visible !== false) out.push(groups[i]);
    }
    return out;
  }

  function groupsForJoints(indexSet) {
    const out = [];
    for (let i = 0; i < groups.length; i++) {
      const grp = groups[i];
      const idx = grp && grp.userData && grp.userData.jointIndex;
      if (grp && indexSet && indexSet.has(idx)) out.push(grp);
    }
    return out;
  }

  function expandBox(box, THREERef) {
    if (!box || !THREERef) return box;
    for (let i = 0; i < groups.length; i++) {
      const grp = groups[i];
      if (!grp) continue;
      grp.updateWorldMatrix(true, true);
      const parts = [
        grp.userData.v3PushrodShaft,
        grp.userData.v3PushrodPad,
        grp.userData.v3PushrodNeck,
        grp.userData.v3PushrodHexLow,
        grp.userData.v3PushrodHexHigh,
      ];
      for (let p = 0; p < parts.length; p++) {
        if (!parts[p]) continue;
        if (!parts[p].geometry) continue;
        if (!parts[p].geometry.boundingBox) parts[p].geometry.computeBoundingBox();
        const b = parts[p].geometry.boundingBox;
        if (!b) continue;
        const v = new THREERef.Vector3();
        v.set(b.min.x, b.min.y, b.min.z).applyMatrix4(parts[p].matrixWorld);
        box.expandByPoint(v);
        v.set(b.max.x, b.max.y, b.max.z).applyMatrix4(parts[p].matrixWorld);
        box.expandByPoint(v);
        v.set(0, 0, 0).applyMatrix4(parts[p].matrixWorld);
        box.expandByPoint(v);
      }
      const geom = grp.userData.v3PushrodGeom;
      if (geom && geom.world) {
        box.expandByPoint(new THREERef.Vector3(geom.world.x, geom.padMinY, geom.world.z));
        box.expandByPoint(new THREERef.Vector3(geom.world.x, geom.mountY, geom.world.z));
      }
    }
    return box;
  }

  function setRangeVisible(on) {
    for (let i = 0; i < groups.length; i++) {
      const band = groups[i] && groups[i].userData && groups[i].userData.v3PushrodRange;
      if (band) band.visible = !!on;
    }
  }

  window.v3Pushrod = {
    KEY_S: KEY_S,
    KEY_L: KEY_L,
    KIND_S: KIND_S,
    KIND_L: KIND_L,
    LABEL_S: LABEL_S,
    LABEL_L: LABEL_L,
    ASSEMBLY: ASSEMBLY,
    RANGE: {
      get S() { return rangeOf(KIND_S); },
      get L() { return rangeOf(KIND_L); },
    },
    PIPE_OD: PIPE_OD,
    typeOf: typeOf,
    rangeOf: rangeOf,
    assemblyOf: assemblyOf,
    keyOf: keyOf,
    labelOf: labelOf,
    canAttach: canAttach,
    hasPoleUp: hasPoleUp,
    applyFields: applyFields,
    snapshotFields: snapshotFields,
    countParts: countParts,
    jointHasTopCap: jointHasTopCap,
    geomOf: geomOf,
    fitOuterH: fitOuterH,
    setPushrod: setPushrod,
    syncMeshes: syncMeshes,
    clearMeshes: clearMeshes,
    openEditor: openEditor,
    hideEdit: hideEdit,
    tryOpenAtClient: tryOpenAtClient,
    exportSnapshot: exportSnapshot,
    maxPadY: maxPadY,
    overallOuterHeight: overallOuterHeight,
    classifyMesh: classifyMesh,
    meshesForPick: meshesForPick,
    groupsForJoints: groupsForJoints,
    expandBox: expandBox,
    setRangeVisible: setRangeVisible,
    groups: groups,
  };

  const origClear = window.clearAllMeshes;
  if (typeof origClear === "function" && !origClear._v3PushrodWrapped) {
    window.clearAllMeshes = function () {
      clearMeshes();
      return origClear.apply(this, arguments);
    };
    window.clearAllMeshes._v3PushrodWrapped = true;
  }
})();
