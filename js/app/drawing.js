// File: v1.0.8-dev/js/app/drawing.js
(() => {
  const statusEl = document.getElementById("status");
  const btnPrint = document.getElementById("btn-print");

  const cv = document.getElementById("cv");
  const ctx = cv.getContext("2d");

  // Single view scale UI
  const singleScaleBox = document.getElementById("single-scale-box");
  const scaleSel = document.getElementById("scale-select");

  // Multi view scale UI (3 selects)
  const multiScaleBox = document.getElementById("multi-scale-box");
  const scaleMultiTopSel = document.getElementById("scale-multi-top");
  const scaleMultiFrontSel = document.getElementById("scale-multi-front");
  const scaleMultiSideSel = document.getElementById("scale-multi-side");

  // =========================================================
  // State
  // =========================================================
  let lastPayload = null;

  // tabs: "top" | "front" | "side" | "iso" | "multi"
  let currentView = "top";

  // canvas の「CSS上のサイズ」（px）を保持（cv.width ではない）
  let canvasW = 0;
  let canvasH = 0;

  // 許容縮尺（Auto のときに使う）
  const ALLOWED_DENOMS = [2, 5, 10, 20, 30, 50, 100];

  // 印刷を意識した px/mm（96dpi想定）
  const PX_PER_MM_PAPER = 96 / 25.4;

  // view別スケール（"auto" or 数字文字列）
  // singleタブ: top/front/side/iso
  // multi内3枠: multi_top / multi_front / multi_side
  const scaleByView = {
    top: "auto",
    front: "auto",
    side: "auto",
    iso: "auto",
    multi_top: "auto",
    multi_front: "auto",
    multi_side: "auto",
  };
  
  // 寸法線の位置オフセット（ドラッグで調整可能）
  // key: "viewKey_direction" (例: "top_width", "front_height")
  // value: { offsetX: number, offsetY: number } または null（デフォルト）
  const dimLineOffsets = {};
  let dimHoverKey = null;
  let dimActiveKey = null;

  let isoPitchDeg = 20; // ★初期値

  function persistDimOffsets(payload) {
    if (!payload) return;
    payload._dimOffsets = Object.assign({}, dimLineOffsets);
  }

  function restoreDimOffsets(payload) {
    if (!payload || !payload._dimOffsets) return;
    Object.keys(payload._dimOffsets).forEach(function (key) {
      dimLineOffsets[key] = payload._dimOffsets[key];
    });
  }

  function cssColorForPart(kind, item, payload) {
    const chart = !!(payload && (payload.colorChartOn || (payload.preview && payload.preview.colorChartOn)));
    if (chart && (kind === "beam" || kind === "pole")) {
      const map = payload.preview && payload.preview.lengthColors;
      if (item && (item.isCustom || item.isOrder)) return (map && map.order) || "#7c3aed";
      const len = kind === "pole" && item && Number(item.lengthMm) > 0
        ? item.lengthMm
        : (item && (item.colorLengthMm || item.lengthMm));
      if (map && len != null) {
        const keys = Object.keys(map);
        for (let i = 0; i < keys.length; i++) {
          if (keys[i] === "order") continue;
          if (Math.abs(Number(keys[i]) - Number(len)) <= 1e-3) return map[keys[i]];
        }
        return map.order || "#7c3aed";
      }
    }
    const mats = payload && payload.preview && payload.preview.materials;
    const code = (item && item.material) || (kind === "joint" ? "IRON" : "IRON");
    const hex = mats && mats[code];
    if (typeof hex === "number") return "#" + hex.toString(16).padStart(6, "0");
    if (typeof hex === "string" && hex.charAt(0) === "#") return hex;
    if (kind === "joint") return "#6b7280";
    if (kind === "leg") return "#57534e";
    return "#4b5563";
  }

  function depthW(x, y, z, mode) {
    if (mode === "back") return -z;
    if (mode === "left") return -x;
    if (mode === "right" || mode === "side") return x;
    if (mode === "top") return y;
    if (mode === "bottom") return -y;
    if (mode === "front") return z;
    return (x + y + z) / 3;
  }

  function drawCapsule(ctx2, x1, y1, x2, y2, r, fill) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    ctx2.save();
    ctx2.fillStyle = fill || "#4b5563";
    ctx2.strokeStyle = "#111827";
    ctx2.lineWidth = Math.max(0.7, Math.min(1.4, r * 0.22));
    if (len < 0.4) {
      ctx2.beginPath();
      ctx2.arc(x1, y1, r, 0, Math.PI * 2);
      ctx2.fill();
      ctx2.stroke();
      ctx2.restore();
      return;
    }
    const nx = -dy / len;
    const ny = dx / len;
    const ang = Math.atan2(ny, nx);
    ctx2.beginPath();
    ctx2.moveTo(x1 + nx * r, y1 + ny * r);
    ctx2.lineTo(x2 + nx * r, y2 + ny * r);
    ctx2.arc(x2, y2, r, ang, ang + Math.PI);
    ctx2.lineTo(x1 - nx * r, y1 - ny * r);
    ctx2.arc(x1, y1, r, ang + Math.PI, ang + Math.PI * 2);
    ctx2.closePath();
    ctx2.fill();
    ctx2.stroke();
    ctx2.restore();
  }

  // =========================================================
  // Canvas resize (CSS size -> real pixel size, DPR対応)
  // =========================================================
  function syncCanvasSize() {
    const cssW = Math.max(1, Math.floor(cv.clientWidth));
    const cssH = Math.max(1, Math.floor(cv.clientHeight));
    const dpr = window.devicePixelRatio || 1;

    const realW = Math.floor(cssW * dpr);
    const realH = Math.floor(cssH * dpr);

    if (cv.width !== realW || cv.height !== realH) {
      cv.width = realW;
      cv.height = realH;
    }

    // 以降の描画は「CSS px基準」で扱う
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    canvasW = cssW;
    canvasH = cssH;
  }

  window.addEventListener("resize", () => {
    syncCanvasSize();
    if (lastPayload) renderAll(lastPayload);
  });

  // =========================================================
  // UI
  // =========================================================
  function setStatus(s) {
    if (statusEl) statusEl.textContent = s;
  }

  btnPrint?.addEventListener("click", () => {
    if (window.v3DrawingSheet && typeof window.v3DrawingSheet.printAll === "function" && window.v3DrawingSheet.shouldRenderSheet()) {
      window.v3DrawingSheet.printAll();
      return;
    }
    window.print();
  });

  // Multi時にUIを切り替える
  function updateScaleUI() {
    const isMulti = currentView === "multi";
    if (singleScaleBox) singleScaleBox.style.display = isMulti ? "none" : "flex";
    if (multiScaleBox) multiScaleBox.style.display = isMulti ? "flex" : "none";
    // ISOのときだけ視点スライダーを表示
if (isoControlBox) isoControlBox.style.display = (currentView === "iso") ? "flex" : "none";

  }

  function setActiveTab(view) {
    currentView = view;

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === currentView);
    });

    updateScaleUI();

    // タブ切替時に、そのタブのスケール状態をUIへ反映
    if (currentView !== "multi") {
      if (scaleSel) scaleSel.value = scaleByView[currentView] ?? "auto";
    } else {
      if (scaleMultiTopSel) scaleMultiTopSel.value = scaleByView.multi_top ?? "auto";
      if (scaleMultiFrontSel) scaleMultiFrontSel.value = scaleByView.multi_front ?? "auto";
      if (scaleMultiSideSel) scaleMultiSideSel.value = scaleByView.multi_side ?? "auto";
    }
  }

  document.getElementById("view-tabs")?.addEventListener("click", (e) => {
    const btn = e.target?.closest?.(".tab-btn");
    if (!btn) return;

    const view = btn.dataset.view; // "top"|"front"|"side"|"iso"|"multi"
    setActiveTab(view);

    syncCanvasSize();
    if (lastPayload) renderAll(lastPayload);
  });

  // Single view scale: 現在タブ(top/front/side/iso)に保存
  scaleSel?.addEventListener("change", () => {
    if (currentView === "multi") return; // 念のため
    const v = String(scaleSel.value || "auto");
    scaleByView[currentView] = v;
    if (lastPayload) renderAll(lastPayload);
  });

  // Multi view scales: 3枠それぞれに保存
  scaleMultiTopSel?.addEventListener("change", () => {
    scaleByView.multi_top = String(scaleMultiTopSel.value || "auto");
    if (lastPayload) renderAll(lastPayload);
  });

  scaleMultiFrontSel?.addEventListener("change", () => {
    scaleByView.multi_front = String(scaleMultiFrontSel.value || "auto");
    if (lastPayload) renderAll(lastPayload);
  });

  scaleMultiSideSel?.addEventListener("change", () => {
    scaleByView.multi_side = String(scaleMultiSideSel.value || "auto");
    if (lastPayload) renderAll(lastPayload);
  });

  // ISO pitch UI
const isoControlBox = document.getElementById("iso-control");
const isoPitchSlider = document.getElementById("iso-pitch-slider");
const isoPitchVal = document.getElementById("iso-pitch-val");

// ISO pitch slider
if (isoPitchSlider) {
  // 初期表示をStateと同期
  isoPitchSlider.value = String(isoPitchDeg);
  if (isoPitchVal) isoPitchVal.textContent = isoPitchDeg + "°";

  isoPitchSlider.addEventListener("input", () => {
    isoPitchDeg = Number(isoPitchSlider.value);
    if (isoPitchVal) isoPitchVal.textContent = isoPitchDeg + "°";
    if (lastPayload) renderAll(lastPayload);
  });
}

  // 初期化
  setActiveTab(currentView);
  syncCanvasSize();

  // =========================================================
  // Canvas helpers
  // =========================================================
  function clear() {
    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  // =========================================================
  // Projection (3D -> 2D in mm)
  //   - top   : (u,v) = (x, z)
  //   - front : (u,v) = (x, -y)
  //   - side  : (u,v) = (z, -y)
  //   - iso   : isometric-ish (擬似3D)
  // =========================================================
  function projectJoint(j, mode) {
    if (!j) return null;
    if (window.v3DrawingView && typeof window.v3DrawingView.projectUv === "function"
        && mode && mode !== "iso") {
      return window.v3DrawingView.projectUv(j.x, j.y, j.z, mode === "side" ? "right" : mode);
    }

    if (mode === "top") return { u: j.x, v: j.z };
    if (mode === "bottom") return { u: j.x, v: -j.z };
    if (mode === "front") return { u: j.x, v: -j.y };
    if (mode === "back") return { u: -j.x, v: -j.y };
    if (mode === "side" || mode === "right") return { u: j.z, v: -j.y };
    if (mode === "left") return { u: -j.z, v: -j.y };

if (mode === "iso") {
  // CAD向け：純粋な軸測投影（パースなし）

  const yawDeg = -35;   // 左右（青を手前にする向き）
  const pitchDeg = isoPitchDeg;

  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;

  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);

  // Y軸回転（平面回転）
  const x1 = j.x * cy - j.z * sy;
  const z1 = j.x * sy + j.z * cy;

  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  // ★重要：奥(Z)は上へ → マイナス
  const u = x1;
  const v = (-j.y) * cp - z1 * sp;

  return { u, v };
}

    // fallback
    return { u: j.x, v: j.z };
  }

  function drawingJoints(payload) {
    const world = payload && payload.worldJoints;
    if (Array.isArray(world) && world.length) return world;
    return (payload && payload.joints) || [];
  }

  function projectPoints(payload, mode) {
    const joints = drawingJoints(payload);
    const pts = joints.map((j) => projectJoint(j, mode));
    const box = payload && payload.preview && payload.preview.box;
    if (box && box.min && box.max) {
      const xs = [box.min.x, box.max.x];
      const ys = [box.min.y, box.max.y];
      const zs = [box.min.z, box.max.z];
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 2; j++) {
          for (let k = 0; k < 2; k++) {
            pts.push(projectJoint({ x: xs[i], y: ys[j], z: zs[k] }, mode));
          }
        }
      }
    }
    const datums = resolveOverallDatums(payload);
    if (datums && Number.isFinite(datums.x0) && Number.isFinite(datums.y0) && Number.isFinite(datums.z0)) {
      const xs = [datums.x0, datums.x1];
      const ys = [datums.y0, Number.isFinite(datums.y1Max) ? datums.y1Max : datums.y1];
      const zs = [datums.z0, datums.z1];
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 2; j++) {
          for (let k = 0; k < 2; k++) {
            pts.push(projectJoint({ x: xs[i], y: ys[j], z: zs[k] }, mode));
          }
        }
      }
    }
    return pts;
  }

  function resolveOverallDatums(payload) {
    if (window.v3DrawingMath && typeof window.v3DrawingMath.overallDatums === "function") {
      return window.v3DrawingMath.overallDatums(payload || {});
    }
    return (payload && payload.overallDatums) || null;
  }

  function pickLR(a, b) {
    if (!a || !b) return { L: a || b, R: a || b };
    return a.x <= b.x ? { L: a, R: b } : { L: b, R: a };
  }

  function pickTB(a, b) {
    if (!a || !b) return { T: a || b, B: a || b };
    return a.y <= b.y ? { T: a, B: b } : { T: b, B: a };
  }

  function overallDimCanvas(payload, mode, toCanvas3D) {
    const datums = resolveOverallDatums(payload);
    const dimKind = (mode === "back") ? "front"
      : (mode === "left" || mode === "right" || mode === "side") ? "side"
      : (mode === "bottom") ? "top"
      : mode;
    if (!datums || !Number.isFinite(datums.x0) || !Number.isFinite(datums.y0) || !Number.isFinite(datums.z0)
        || !Number.isFinite(datums.x1) || !Number.isFinite(datums.y1) || !Number.isFinite(datums.z1)) {
      return { dimKind: dimKind, ok: false };
    }
    const out = { dimKind: dimKind, ok: true, datums: datums };
    if (dimKind === "top") {
      const math = window.v3DrawingMath;
      if (math && typeof math.planDimPaperAnchors === "function") {
        const a = math.planDimPaperAnchors(datums, toCanvas3D);
        out.pL = a.pL;
        out.pR = a.pR;
        out.pT = a.pT;
        out.pB = a.pB;
        out.pDTop = a.pDTop;
        out.pDBottom = a.pDBottom;
        return out;
      }
      const southA = toCanvas3D(datums.x0, datums.y0, datums.z1);
      const southB = toCanvas3D(datums.x1, datums.y0, datums.z1);
      const w = pickLR(southA, southB);
      const rightX = Math.abs(w.R.x - southB.x) <= Math.abs(w.R.x - southA.x) ? datums.x1 : datums.x0;
      const east = pickTB(toCanvas3D(rightX, datums.y0, datums.z0), toCanvas3D(rightX, datums.y0, datums.z1));
      out.pL = w.L;
      out.pR = w.R;
      out.pT = east.T;
      out.pB = { x: (w.L.x + w.R.x) * 0.5, y: w.L.y };
      out.pDTop = east.T;
      out.pDBottom = east.B;
      return out;
    }
    if (dimKind === "front") {
      const floorA = toCanvas3D(datums.x0, datums.y0, datums.cz);
      const floorB = toCanvas3D(datums.x1, datums.y0, datums.cz);
      const w = pickLR(floorA, floorB);
      const rightX = Math.abs(w.R.x - floorB.x) <= Math.abs(w.R.x - floorA.x) ? datums.x1 : datums.x0;
      const ht = pickTB(toCanvas3D(rightX, datums.y1, datums.cz), toCanvas3D(rightX, datums.y0, datums.cz));
      out.pL = w.L;
      out.pR = w.R;
      out.pB = { x: (w.L.x + w.R.x) * 0.5, y: w.L.y };
      out.pHTop = ht.T;
      out.pHBottom = ht.B;
      if (Number.isFinite(datums.y1Max) && Math.abs(datums.y1Max - datums.y1) > 0.05) {
        out.pHMax = toCanvas3D(rightX, datums.y1Max, datums.cz);
      }
      return out;
    }
    const floorA = toCanvas3D(datums.cx, datums.y0, datums.z0);
    const floorB = toCanvas3D(datums.cx, datums.y0, datums.z1);
    const w = pickLR(floorA, floorB);
    const rightZ = Math.abs(w.R.x - floorB.x) <= Math.abs(w.R.x - floorA.x) ? datums.z1 : datums.z0;
    const ht = pickTB(toCanvas3D(datums.cx, datums.y1, rightZ), toCanvas3D(datums.cx, datums.y0, rightZ));
    out.pL = w.L;
    out.pR = w.R;
    out.pB = { x: (w.L.x + w.R.x) * 0.5, y: w.L.y };
    out.pHTop = ht.T;
    out.pHBottom = ht.B;
    if (Number.isFinite(datums.y1Max) && Math.abs(datums.y1Max - datums.y1) > 0.05) {
      out.pHMax = toCanvas3D(datums.cx, datums.y1Max, rightZ);
    }
    return out;
  }

  function getBoundsUV(points) {
    let minU = Infinity, maxU = -Infinity;
    let minV = Infinity, maxV = -Infinity;

    for (const p of points) {
      if (!p) continue;
      minU = Math.min(minU, p.u);
      maxU = Math.max(maxU, p.u);
      minV = Math.min(minV, p.v);
      maxV = Math.max(maxV, p.v);
    }

    if (!isFinite(minU)) {
      minU = 0; maxU = 1;
      minV = 0; maxV = 1;
    }
    return { minU, maxU, minV, maxV };
  }

  function chooseScaleDenom(sizeUmm, sizeVmm, rectWpx, rectHpx) {
    for (const denom of ALLOWED_DENOMS) {
      const pxPerMmReal = PX_PER_MM_PAPER / denom;
      const wpx = sizeUmm * pxPerMmReal;
      const hpx = sizeVmm * pxPerMmReal;
      if (wpx <= rectWpx && hpx <= rectHpx) return denom;
    }
    return ALLOWED_DENOMS[ALLOWED_DENOMS.length - 1];
  }

  function resolveDenomForView(viewKey, sizeU, sizeV, usableW, usableH) {
    const v = String(scaleByView[viewKey] ?? "auto");
    if (v !== "auto") {
      const n = parseInt(v, 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return chooseScaleDenom(sizeU, sizeV, usableW, usableH);
  }

  // =========================================================
  // Dimension line
  // =========================================================
  function drawDimLine(ctx2, x1, y1, x2, y2, label, opt) {
    ctx2.save();
    const hi = !!(opt && (opt.hover || opt.active));
    const dashed = !!(opt && opt.dashed);
    ctx2.strokeStyle = hi ? "#2563eb" : (dashed ? "#64748b" : "#111827");
    ctx2.fillStyle = hi ? "#2563eb" : (dashed ? "#64748b" : "#111827");
    ctx2.lineWidth = hi ? 2 : 1;
    if (dashed) ctx2.setLineDash(opt.dash || [5, 4]);

    ctx2.beginPath();
    ctx2.moveTo(x1, y1);
    ctx2.lineTo(x2, y2);
    ctx2.stroke();
    if (dashed) ctx2.setLineDash([]);

    const head = 6;
    const ang = Math.atan2(y2 - y1, x2 - x1);

    function reflect(p, headLen, ang2, isX) {
      return isX ? (p - headLen * Math.cos(ang2)) : (p - headLen * Math.sin(ang2));
    }

    function arrow(px, py, a) {
      ctx2.beginPath();
      ctx2.moveTo(px, py);
      ctx2.lineTo(
        reflect(px, head, a - Math.PI / 6, true),
        reflect(py, head, a - Math.PI / 6, false)
      );
      ctx2.lineTo(
        reflect(px, head, a + Math.PI / 6, true),
        reflect(py, head, a + Math.PI / 6, false)
      );
      ctx2.closePath();
      ctx2.fill();
    }

    if (!(opt && opt.noArrows)) {
      arrow(x1, y1, ang);
      arrow(x2, y2, ang + Math.PI);
    }

    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;

    const isHorizontal = Math.abs(dx) >= Math.abs(dy);
    const style = opt && opt.style;
    const pxPerMm = opt && opt.pxPerMmPaper ? opt.pxPerMmPaper : (96 / 25.4);
    const fontMm = style && style.fontSizeMm ? style.fontSizeMm : 3.5;
    const gapMm = style && style.gapMm != null ? style.gapMm : 4;
    const gapPx = window.v3DrawingDimStyle
      ? window.v3DrawingDimStyle.gapPx(gapMm, pxPerMm)
      : Math.max(2, gapMm * pxPerMm);
    const fontPx = window.v3DrawingDimStyle
      ? window.v3DrawingDimStyle.fontPxFromMm(fontMm, pxPerMm)
      : Math.max(8, fontMm * pxPerMm);
    const side = window.v3DrawingDimStyle
      ? window.v3DrawingDimStyle.resolveTextSide(style || {}, isHorizontal)
      : (isHorizontal ? "below" : "right");
    ctx2.font = fontPx + "px system-ui";
    const pos = dimLabelPos(x1, y1, x2, y2, style, pxPerMm);
    const box = dimLabelBox(x1, y1, x2, y2, label, ctx2, style, pxPerMm);

    if (label) {
      if (isHorizontal) {
        ctx2.textAlign = "center";
        ctx2.textBaseline = side === "above" ? "bottom" : "top";
        ctx2.fillText(label, pos.x, pos.y);
      } else {
        ctx2.translate(pos.x, pos.y);
        ctx2.rotate(-Math.PI / 2);
        ctx2.textAlign = "center";
        ctx2.textBaseline = side === "left" ? "top" : "bottom";
        ctx2.fillText(label, 0, 0);
      }
    }

    ctx2.restore();
    return box;
  }

  function dimLabelPos(x1, y1, x2, y2, style, pxPerMm) {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const horiz = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
    const ppm = pxPerMm > 0 ? pxPerMm : PX_PER_MM_PAPER;
    const gapMm = style && style.gapMm != null ? style.gapMm : 4;
    const gapPx = window.v3DrawingDimStyle ? window.v3DrawingDimStyle.gapPx(gapMm, ppm) : gapMm * ppm;
    const side = window.v3DrawingDimStyle
      ? window.v3DrawingDimStyle.resolveTextSide(style || {}, horiz)
      : (horiz ? "below" : "right");
    const alongPx = ((style && style.labelOffsetAlongMm) || 0) * ppm;
    const crossPx = ((style && style.labelOffsetCrossMm) || 0) * ppm;
    if (horiz) {
      const ty = side === "above" ? my - gapPx : my + gapPx;
      return { x: mx + alongPx, y: ty + crossPx, horiz: true, side: side };
    }
    const tx = side === "left" ? mx - gapPx : mx + gapPx;
    return { x: tx + crossPx, y: my + alongPx, horiz: false, side: side };
  }

  function dimLabelBox(x1, y1, x2, y2, label, ctx2, style, pxPerMm) {
    const pos = dimLabelPos(x1, y1, x2, y2, style, pxPerMm);
    const ppm = pxPerMm > 0 ? pxPerMm : PX_PER_MM_PAPER;
    const fontMm = style && style.fontSizeMm ? style.fontSizeMm : 3.5;
    const fontPx = window.v3DrawingDimStyle
      ? window.v3DrawingDimStyle.fontPxFromMm(fontMm, ppm)
      : Math.max(8, fontMm * ppm);
    let tw = String(label || "").length * fontPx * 0.55;
    if (ctx2 && ctx2.measureText) {
      const prev = ctx2.font;
      try {
        ctx2.font = fontPx + "px system-ui";
        tw = ctx2.measureText(label).width;
        ctx2.font = prev;
      } catch (e) {}
    }
    const th = fontPx;
    const pad = Math.max(4, fontPx * 0.35);
    if (pos.horiz) {
      return { x: pos.x - tw / 2 - pad, y: pos.y - (pos.side === "above" ? th + pad : 0), w: tw + pad * 2, h: th + pad };
    }
    return { x: pos.x - (pos.side === "left" ? th + pad : 0), y: pos.y - tw / 2 - pad, w: th + pad + 4, h: tw + pad * 2 };
  }

  function distToRect(px, py, r) {
    if (!r) return Infinity;
    const cx = Math.max(r.x, Math.min(px, r.x + r.w));
    const cy = Math.max(r.y, Math.min(py, r.y + r.h));
    return Math.hypot(px - cx, py - cy);
  }

  // =========================================================
  // Utility
  // =========================================================
  function quantize(v, step = 1) {
    return Math.round(v / step) * step;
  }

  // =========================================================
  // Pole reconstruction for ISO (fallback)
  //  - 同一(x,z)の点をyでソートして縦に繋ぐ
  // =========================================================
  function buildVerticalSegments3D(payload) {
    const joints = payload.joints || [];
    const map = new Map(); // key "x|z" -> array of {x,y,z}
    for (const j of joints) {
      if (!j) continue;
      const kx = quantize(j.x, 1);
      const kz = quantize(j.z, 1);
      const key = `${kx}|${kz}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ x: j.x, y: j.y, z: j.z });
    }

    const segs = [];
    for (const arr of map.values()) {
      arr.sort((a, b) => a.y - b.y);
      for (let i = 0; i < arr.length - 1; i++) {
        const a = arr[i];
        const b = arr[i + 1];
        if (Math.abs(a.y - b.y) < 0.001) continue;
        segs.push({ a, b });
      }
    }
    return segs;
  }

  // =========================================================
  // Legs
  // 期待: payload.legs = [{ jointIndex, lengthMm }, ...]
  // 無ければ「最下段より下へ少し」だけ推定で描く（最低限）
  //
  // ★重要：座標系の上下が反転していても「必ず床方向へ伸びる」ように
  //   bottomY(底面) を推定し、そこへ向かう符号 downSign を決める
  // =========================================================
  function buildLegSegments3D(payload) {
    const joints = payload.joints || [];
    const legs = payload.legs || null;
    const segs = [];

    // ---- 床方向の判定（joints から推定）----
    const ysAll = [];
    for (const jj of joints) if (jj) ysAll.push(jj.y);

    if (!ysAll.length) return segs;

    const EPSY = 0.001;
    const minY = Math.min(...ysAll);
    const maxY = Math.max(...ysAll);

    let countMin = 0, countMax = 0;
    for (const yv of ysAll) {
      if (Math.abs(yv - minY) < EPSY) countMin++;
      if (Math.abs(yv - maxY) < EPSY) countMax++;
    }

    // 点が多い側を「底面（床側）」とみなす
    const bottomY = (countMax > countMin) ? maxY : minY;

    // bottomY が maxY の場合、床方向は +Y 側、minY の場合は -Y 側
    const downSign = (bottomY === maxY) ? +1 : -1;

    // ---- 1) payload.legs がある場合：それを優先して描く ----
    if (Array.isArray(legs) && legs.length) {
      for (const lg of legs) {
        if (!lg) continue;
        const ji = lg.jointIndex;
        const base = joints[ji];
        if (!base) continue;

        let len =
          (typeof lg.lengthMm === "number" && lg.lengthMm > 0) ? lg.lengthMm :
          (typeof lg.length === "number" && lg.length > 0) ? lg.length :
          0;

        if (lg.footKind === "leveling") continue;

        if (len <= 0) len = 13;

        segs.push({
          a: { x: base.x, y: base.y, z: base.z },
          b: { x: base.x, y: base.y + downSign * len, z: base.z },
        });
      }
      return segs;
    }

    // ---- 2) fallback：底面らしい点だけ、短い脚を推定で描く ----
    const guessLen = 13;

    for (let i = 0; i < joints.length; i++) {
      const j = joints[i];
      if (!j) continue;

      if (Math.abs(j.y - bottomY) < EPSY) {
        const JOINT_R_MM = 6;
        const LEG_TOP_INSET_MM = 1;
        const LEG_TOP_DROP_MM = Math.max(0, JOINT_R_MM - LEG_TOP_INSET_MM);

        const a = { x: j.x, y: j.y + downSign * LEG_TOP_DROP_MM, z: j.z };
        const b = { x: j.x, y: j.y + downSign * guessLen,        z: j.z };

        segs.push({ a, b });
      }
    }

    return segs;
  }

  // =========================================================
  // Drawing core
  // =========================================================
  function drawView(payload, mode, rect, title, viewKeyForScale) {
    const ctx = (payload && payload._sheetCtx) || cv.getContext("2d");
    const joints = payload.joints || [];
    const beams = payload.beams || [];
    const polesPayload = payload.poles || [];

    if (!joints.length) return;
    if (rect.w <= 0 || rect.h <= 0) return;

    const slotCamEarly = (payload._orthoSlots && viewKeyForScale && payload._orthoSlots[viewKeyForScale]) || null;
    if (slotCamEarly && slotCamEarly.mode && slotCamEarly.mode !== mode) slotCamEarly.mode = mode;

    const MODE_TITLE = {
      front: "正面図 FRONT",
      back: "背面図 BACK",
      left: "左側面図 LEFT",
      right: "右側面図 SIDE",
      side: "側面図 SIDE",
      top: "上面図 TOP",
      bottom: "下面図 BOTTOM",
    };
    if (slotCamEarly && MODE_TITLE[mode]) title = MODE_TITLE[mode];

    const pts = projectPoints(payload, mode);
    const { minU, maxU, minV, maxV } = getBoundsUV(pts);

    const sizeU = (maxU - minU) || 1;
    const sizeV = (maxV - minV) || 1;

    const innerMargin = typeof payload._viewPad === "number" ? payload._viewPad : 52;
    const usableW = rect.w - innerMargin * 2;
    const usableH = rect.h - innerMargin * 2;

    const denom = resolveDenomForView(viewKeyForScale, sizeU, sizeV, usableW, usableH);
    const pxPerMmReal = PX_PER_MM_PAPER / denom;
    const slotCam = slotCamEarly;
    const camZoom = slotCam && slotCam.zoom > 0 ? slotCam.zoom : 1;
    const camPanU = slotCam && Number.isFinite(slotCam.panU) ? slotCam.panU : 0;
    const camPanV = slotCam && Number.isFinite(slotCam.panV) ? slotCam.panV : 0;

    const cu = (minU + maxU) / 2;
    const cvv = (minV + maxV) / 2;

    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;

    function toCanvasUV(u, v) {
      return {
        x: cx + (u - cu - camPanU) * pxPerMmReal * camZoom,
        y: cy + (v - cvv - camPanV) * pxPerMmReal * camZoom,
      };
    }

    function toCanvas3D(x, y, z) {
      const p = projectJoint({ x, y, z }, mode);
      if (!p) return { x: cx, y: cy };
      return toCanvasUV(p.u, p.v);
    }

    // ---- ISO: 奥側を薄くする簡易デプス表現 ----
    // スケールに応じて線の太さを調整（実寸: BEAM/POLE φ13mm）
    const BEAM_POLE_DIAMETER_MM = 13; // φ13mm
    const lineMul = typeof payload._lineScale === "number" ? payload._lineScale : 1;
    const scaledLineWidthBeam = Math.max(0.55, Math.min(2.4, BEAM_POLE_DIAMETER_MM * pxPerMmReal * lineMul));
    const scaledLineWidthPole = Math.max(0.55, Math.min(2.4, BEAM_POLE_DIAMETER_MM * pxPerMmReal * lineMul));
    
    function strokeIsoByDepth(Au, Av, Bu, Bv, kind /* "beam"|"pole" */) {
      if (mode !== "iso") {
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = (kind === "beam") ? scaledLineWidthBeam : scaledLineWidthPole;
        return;
      }

      const vAvg = (Av + Bv) * 0.5;
      const t = Math.max(0, Math.min(1, (vAvg - minV) / (maxV - minV || 1)));

      const aBase = (kind === "beam") ? 0.22 : 0.16;
      const aGain = (kind === "beam") ? 0.78 : 0.60;
      const alpha = aBase + aGain * t;

      ctx.strokeStyle = `rgba(17,24,39,${alpha})`;
      ctx.lineWidth = (kind === "beam") ? scaledLineWidthBeam : scaledLineWidthPole;
    }

    // 枠
    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

    // タイトル / 縮尺
    ctx.fillStyle = "#111827";
    ctx.font = lineMul < 1 ? "12px system-ui" : "18px system-ui";
    ctx.fillText(title, rect.x + 10, rect.y + (lineMul < 1 ? 16 : 24));

    ctx.font = lineMul < 1 ? "10px system-ui" : "12px system-ui";
    const isAuto = String(scaleByView[viewKeyForScale] ?? "auto") === "auto";
    ctx.fillText(isAuto ? `SCALE Auto (1:${denom})` : `SCALE 1:${denom}`, rect.x + 10, rect.y + (lineMul < 1 ? 30 : 42));

    ctx.save();
    ctx.beginPath();
    const titleBand = lineMul < 1 ? 36 : 48;
    ctx.rect(rect.x + 1, rect.y + titleBand, rect.w - 2, rect.h - titleBand - 1);
    ctx.clip();

    const EPS = 0.001;
    const skipMembers = !!payload._skipOrthoMembers;
    const BEAM_R_MM = 6.5;
    const JOINT_R_MM = 10;
    const ppmZoom = pxPerMmReal * camZoom;
    const beamR = Math.max(2.4, BEAM_R_MM * ppmZoom);
    const jointR = Math.max(3.2, JOINT_R_MM * ppmZoom);

    if (!skipMembers) {
      const solids = [];
      function pushSeg(kind, item, ax, ay, az, bx, by, bz, r) {
        solids.push({
          kind: kind,
          item: item,
          depth: (depthW(ax, ay, az, mode) + depthW(bx, by, bz, mode)) * 0.5,
          a: toCanvas3D(ax, ay, az),
          b: toCanvas3D(bx, by, bz),
          r: r,
        });
      }
      beams.forEach(function (b) {
        if (!b) return;
        const ja = joints[b.a];
        const jb = joints[b.b];
        if (!ja || !jb) return;
        pushSeg("beam", b, ja.x, ja.y, ja.z, jb.x, jb.y, jb.z, beamR);
      });
      const polesToDraw = (Array.isArray(polesPayload) && polesPayload.length)
        ? polesPayload
        : (mode === "iso" ? buildVerticalSegments3D(payload).map(function (seg) {
          return { aPos: seg.a, bPos: seg.b };
        }) : []);
      polesToDraw.forEach(function (p) {
        if (!p) return;
        const ja = p.aPos || joints[p.a];
        const jb = p.bPos || joints[p.b];
        if (!ja || !jb) return;
        pushSeg("pole", p, ja.x, ja.y, ja.z, jb.x, jb.y, jb.z, beamR);
      });
      const legSegs = buildLegSegments3D(payload);
      const LEG_TOP_W_MM = 10;
      const LEG_BOT_W_MM = 25;
      const topHalfPx = Math.max(1.6, (LEG_TOP_W_MM * ppmZoom) / 2);
      const botHalfPx = Math.max(2.4, (LEG_BOT_W_MM * ppmZoom) / 2);
      const jointMat = { material: "IRON" };
      joints.forEach(function (j) {
        if (!j) return;
        solids.push({
          kind: "joint",
          item: jointMat,
          depth: depthW(j.x, j.y, j.z, mode) + 0.4,
          a: toCanvas3D(j.x, j.y, j.z),
          b: null,
          r: jointR,
        });
      });
      const rodGroups = (payload.preview && payload.preview.groups) || [];
      rodGroups.forEach(function (g) {
        if (!g || !g.kind || g.kind.indexOf("pushrod") !== 0 || g.kind === "pushrodRange") return;
        const n = g.count || 0;
        const m = g.matrices;
        if (!m) return;
        for (let i = 0; i < n; i++) {
          const x = m[i * 16 + 12];
          const y = m[i * 16 + 13];
          const z = m[i * 16 + 14];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
          const hy = Math.hypot(m[i * 16 + 4], m[i * 16 + 5], m[i * 16 + 6]) / 2
            || (g.kind === "pushrodPad" ? 1.6 : (g.kind === "pushrodHex" ? 1.3 : (g.kind === "pushrodNeck" ? 2.75 : 8)));
          const sx = Math.hypot(m[i * 16 + 0], m[i * 16 + 1], m[i * 16 + 2]) || 1;
          let radMm = 6.5;
          if (g.kind === "pushrodPad") radMm = 16;
          else if (g.kind === "pushrodNeck") radMm = 6.8;
          else if (g.kind === "pushrodHex") radMm = 7.6;
          const radPx = Math.max(1.6, radMm * sx * ppmZoom);
          if ((mode === "top" || mode === "bottom") && (g.kind === "pushrodPad" || g.kind === "pushrodHex")) {
            solids.push({
              kind: "joint",
              item: jointMat,
              depth: depthW(x, y, z, mode) + 0.55,
              a: toCanvas3D(x, y, z),
              b: null,
              r: radPx,
            });
          } else {
            pushSeg("pole", jointMat, x, y - hy, z, x, y + hy, z, radPx);
          }
        }
      });
      const footSegs = [];
      rodGroups.forEach(function (g) {
        if (!g || (g.kind !== "footABase" && g.kind !== "footACone" && g.kind !== "footB")) return;
        const n = g.count || 0;
        const m = g.matrices;
        if (!m) return;
        const topRmm = g.kind === "footACone" ? 7.5 : 12.5;
        const botRmm = 12.5;
        const defH = g.kind === "footABase" ? 5 : (g.kind === "footACone" ? 12.5 : 15);
        for (let i = 0; i < n; i++) {
          const x = m[i * 16 + 12];
          const y = m[i * 16 + 13];
          const z = m[i * 16 + 14];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
          const hy = Math.hypot(m[i * 16 + 4], m[i * 16 + 5], m[i * 16 + 6]) / 2 || (defH / 2);
          if (mode === "top" || mode === "bottom") {
            solids.push({
              kind: "joint",
              item: jointMat,
              depth: depthW(x, y, z, mode) + 0.35,
              a: toCanvas3D(x, y, z),
              b: null,
              r: Math.max(2.4, botRmm * ppmZoom),
            });
          } else {
            footSegs.push({
              a: { x: x, y: y + hy, z: z },
              b: { x: x, y: y - hy, z: z },
              topHalfPx: Math.max(1.4, (topRmm * ppmZoom)),
              botHalfPx: Math.max(1.8, (botRmm * ppmZoom)),
            });
          }
        }
      });
      if (legSegs.length) {
        const legFill = cssColorForPart("leg", payload.legs && payload.legs[0], payload);
        ctx.save();
        ctx.fillStyle = legFill;
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 0.8;
        legSegs.forEach(function (seg) {
          const pBase = toCanvas3D(seg.a.x, seg.a.y, seg.a.z);
          const pTip = toCanvas3D(seg.b.x, seg.b.y, seg.b.z);
          const dx = pTip.x - pBase.x;
          const dy = pTip.y - pBase.y;
          const len = Math.hypot(dx, dy);
          if (len < 0.001) return;
          const px = -dy / len;
          const py = dx / len;
          ctx.beginPath();
          ctx.moveTo(pBase.x + px * topHalfPx, pBase.y + py * topHalfPx);
          ctx.lineTo(pBase.x - px * topHalfPx, pBase.y - py * topHalfPx);
          ctx.lineTo(pTip.x - px * botHalfPx, pTip.y - py * botHalfPx);
          ctx.lineTo(pTip.x + px * botHalfPx, pTip.y + py * botHalfPx);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });
        ctx.restore();
      }
      if (footSegs.length) {
        const footFill = cssColorForPart("leg", payload.legs && payload.legs[0], payload);
        ctx.save();
        ctx.fillStyle = footFill;
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 0.8;
        footSegs.forEach(function (seg) {
          const pBase = toCanvas3D(seg.a.x, seg.a.y, seg.a.z);
          const pTip = toCanvas3D(seg.b.x, seg.b.y, seg.b.z);
          const dx = pTip.x - pBase.x;
          const dy = pTip.y - pBase.y;
          const len = Math.hypot(dx, dy);
          if (len < 0.001) return;
          const px = -dy / len;
          const py = dx / len;
          const topHalf = seg.topHalfPx || topHalfPx;
          const botHalf = seg.botHalfPx || botHalfPx;
          ctx.beginPath();
          ctx.moveTo(pBase.x + px * topHalf, pBase.y + py * topHalf);
          ctx.lineTo(pBase.x - px * topHalf, pBase.y - py * topHalf);
          ctx.lineTo(pTip.x - px * botHalf, pTip.y - py * botHalf);
          ctx.lineTo(pTip.x + px * botHalf, pTip.y + py * botHalf);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });
        ctx.restore();
      }
      const shelfPolys = [];
      rodGroups.forEach(function (g) {
        if (!g || g.kind !== "shelfBoard") return;
        const n = g.count || 0;
        const m = g.matrices;
        if (!m) return;
        const corners = [
          [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
          [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5],
        ];
        for (let i = 0; i < n; i++) {
          const o = i * 16;
          const pts2 = [];
          let depthSum = 0;
          let cx = 0;
          let cy = 0;
          let cz = 0;
          for (let c = 0; c < corners.length; c++) {
            const lx = corners[c][0];
            const ly = corners[c][1];
            const lz = corners[c][2];
            const x = m[o] * lx + m[o + 4] * ly + m[o + 8] * lz + m[o + 12];
            const y = m[o + 1] * lx + m[o + 5] * ly + m[o + 9] * lz + m[o + 13];
            const z = m[o + 2] * lx + m[o + 6] * ly + m[o + 10] * lz + m[o + 14];
            if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
            const p = toCanvas3D(x, y, z);
            pts2.push(p);
            depthSum += depthW(x, y, z, mode);
            cx += x; cy += y; cz += z;
          }
          if (pts2.length < 3) continue;
          // 単純凸包（Andrew）で投影ポリゴンを作る
          const sorted = pts2.slice().sort(function (a, b) {
            return (a.x - b.x) || (a.y - b.y);
          });
          function cross(o, a, b) {
            return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
          }
          const lower = [];
          for (let i2 = 0; i2 < sorted.length; i2++) {
            while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], sorted[i2]) <= 0) lower.pop();
            lower.push(sorted[i2]);
          }
          const upper = [];
          for (let i2 = sorted.length - 1; i2 >= 0; i2--) {
            while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], sorted[i2]) <= 0) upper.pop();
            upper.push(sorted[i2]);
          }
          upper.pop();
          lower.pop();
          const hull = lower.concat(upper);
          if (hull.length < 3) continue;
          const r = (g.colors && g.colors[i * 3] != null) ? g.colors[i * 3] : 0.83;
          const gc = (g.colors && g.colors[i * 3 + 1] != null) ? g.colors[i * 3 + 1] : 0.65;
          const b = (g.colors && g.colors[i * 3 + 2] != null) ? g.colors[i * 3 + 2] : 0.45;
          const fill = "rgb(" + Math.round(r * 255) + "," + Math.round(gc * 255) + "," + Math.round(b * 255) + ")";
          shelfPolys.push({
            hull: hull,
            depth: depthSum / pts2.length,
            fill: fill,
            cx: cx / pts2.length,
            cy: cy / pts2.length,
            cz: cz / pts2.length,
          });
        }
      });
      solids.sort(function (a, b) { return a.depth - b.depth; });
      shelfPolys.sort(function (a, b) { return a.depth - b.depth; });
      solids.forEach(function (s) {
        const fill = cssColorForPart(s.kind, s.item, payload);
        if (s.kind === "joint") {
          ctx.beginPath();
          ctx.fillStyle = fill;
          ctx.strokeStyle = "#111827";
          ctx.lineWidth = 0.8;
          ctx.arc(s.a.x, s.a.y, s.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          return;
        }
        drawCapsule(ctx, s.a.x, s.a.y, s.b.x, s.b.y, s.r, fill);
      });
      if (shelfPolys.length) {
        ctx.save();
        ctx.lineWidth = 0.9;
        ctx.strokeStyle = "#5b4636";
        shelfPolys.forEach(function (poly) {
          const h = poly.hull;
          ctx.beginPath();
          ctx.moveTo(h[0].x, h[0].y);
          for (let i = 1; i < h.length; i++) ctx.lineTo(h[i].x, h[i].y);
          ctx.closePath();
          ctx.fillStyle = poly.fill;
          ctx.globalAlpha = 0.92;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.stroke();
        });
        ctx.restore();
      }
    }

    // 部材は skipMembers で省略しても、寸法は独立レイヤーへ描く。
    const hideDims = !!payload._hideDims;
    const dimLayerCtx = (window.v3DrawingOrthoNav && typeof window.v3DrawingOrthoNav.beginDimLayer === "function")
      ? window.v3DrawingOrthoNav.beginDimLayer(rect, hideDims, { titleBand: titleBand })
      : null;
    const dimTargets = [];
    if (!hideDims) {
      if (dimLayerCtx) dimTargets.push(dimLayerCtx);
      else dimTargets.push(ctx);
    }

    const dimKind = (mode === "back") ? "front"
      : (mode === "left" || mode === "right") ? "side"
      : (mode === "bottom") ? "top"
      : mode;

    // 外形寸法（正投影）
    if (dimKind === "top" || dimKind === "front" || dimKind === "side") {
      // dimension-utils.js を使用して正確な外形寸法を計算
      let Wmm, Hmm, Dmm;
      
      // X方向（幅）のBeamを探して名目長さを取得
      // 同じY/Z座標でグループ化して、最も長いパスを選ぶ
      const xBeamsAll = beams.filter(b => {
        const ja = joints?.[b.a];
        const jb = joints?.[b.b];
        if (!ja || !jb) return false;
        const dx = Math.abs(jb.x - ja.x);
        const dy = Math.abs(jb.y - ja.y);
        const dz = Math.abs(jb.z - ja.z);
        return dx > 0 && dx > dz * 0.5 && dy < 5;
      });
      
      if (xBeamsAll.length > 0) {
        const yTolerance = 5;
        const zTolerance = 5;
        
        // 同じY/Z座標でグループ化
        const beamGroups = new Map();
        xBeamsAll.forEach(b => {
          const ja = joints?.[b.a];
          const jb = joints?.[b.b];
          if (!ja || !jb) return;
          const avgY = Math.round((ja.y + jb.y) / 2 / yTolerance) * yTolerance;
          const avgZ = Math.round((ja.z + jb.z) / 2 / zTolerance) * zTolerance;
          const key = `${avgY}_${avgZ}`;
          if (!beamGroups.has(key)) beamGroups.set(key, []);
          beamGroups.get(key).push(b);
        });
        
        // 各グループで、最も長いパスを選ぶ
        let maxTotalEffective = 0;
        let bestGroup = null;
        
        beamGroups.forEach((beams, key) => {
          const beamData = beams.map(b => {
            const ja = joints?.[b.a];
            const jb = joints?.[b.b];
            if (!ja || !jb) return null;
            const nominal = typeof window.getBeamNominalLengthMmSafe === "function"
              ? window.getBeamNominalLengthMmSafe(b)
              : (b.lengthMm || b.length || 0);
            if (nominal <= 0) return null;
            const effective = typeof window.getBeamEffectiveLengthMm === "function"
              ? window.getBeamEffectiveLengthMm(nominal)
              : nominal;
            return { beam: b, effective, nominal };
          }).filter(x => x && x.effective > 0);
          
          if (beamData.length === 0) return;
          
          const totalEffective = beamData.reduce((sum, b) => sum + b.effective, 0);
          if (totalEffective > maxTotalEffective) {
            maxTotalEffective = totalEffective;
            bestGroup = beamData;
          }
        });
        
        if (bestGroup) {
          const N = bestGroup.length;
          const sumEffective = bestGroup.reduce((sum, b) => sum + b.effective, 0);
          const JB = 18.3;
          const SC = 2.1;
          // 外寸 = Σ(L_i) + (N+1) × JB + 2 × SC
          Wmm = sumEffective + (N + 1) * JB + 2 * SC;
        }
      }
      
      // Z方向（奥行）のBeamを探して名目長さを取得
      // 同じX/Y座標でグループ化して、最も長いパスを選ぶ
      const zBeamsAll = beams.filter(b => {
        const ja = joints?.[b.a];
        const jb = joints?.[b.b];
        if (!ja || !jb) return false;
        const dx = Math.abs(jb.x - ja.x);
        const dy = Math.abs(jb.y - ja.y);
        const dz = Math.abs(jb.z - ja.z);
        return dz > 0 && dz > dx * 0.5 && dy < 5;
      });
      
      if (zBeamsAll.length > 0) {
        const xTolerance = 5;
        const yTolerance = 5;
        
        // 同じX/Y座標でグループ化
        const beamGroups = new Map();
        zBeamsAll.forEach(b => {
          const ja = joints?.[b.a];
          const jb = joints?.[b.b];
          if (!ja || !jb) return;
          const avgX = Math.round((ja.x + jb.x) / 2 / xTolerance) * xTolerance;
          const avgY = Math.round((ja.y + jb.y) / 2 / yTolerance) * yTolerance;
          const key = `${avgX}_${avgY}`;
          if (!beamGroups.has(key)) beamGroups.set(key, []);
          beamGroups.get(key).push(b);
        });
        
        // 各グループで、最も長いパスを選ぶ
        let maxTotalEffective = 0;
        let bestGroup = null;
        
        beamGroups.forEach((beams, key) => {
          const beamData = beams.map(b => {
            const ja = joints?.[b.a];
            const jb = joints?.[b.b];
            if (!ja || !jb) return null;
            const nominal = typeof window.getBeamNominalLengthMmSafe === "function"
              ? window.getBeamNominalLengthMmSafe(b)
              : (b.lengthMm || b.length || 0);
            if (nominal <= 0) return null;
            const effective = typeof window.getBeamEffectiveLengthMm === "function"
              ? window.getBeamEffectiveLengthMm(nominal)
              : nominal;
            return { beam: b, effective, nominal };
          }).filter(x => x && x.effective > 0);
          
          if (beamData.length === 0) return;
          
          const totalEffective = beamData.reduce((sum, b) => sum + b.effective, 0);
          if (totalEffective > maxTotalEffective) {
            maxTotalEffective = totalEffective;
            bestGroup = beamData;
          }
        });
        
        if (bestGroup) {
          const N = bestGroup.length;
          const sumEffective = bestGroup.reduce((sum, b) => sum + b.effective, 0);
          const JB = 18.3;
          const SC = 2.1;
          // 外寸 = Σ(L_i) + (N+1) × JB + 2 × SC
          Dmm = sumEffective + (N + 1) * JB + 2 * SC;
        }
      }
      
      // Y方向（高さ）のPoleを探して名目長さを取得
      // 同じX/Z座標でグループ化して、最も長いパスを選ぶ
      const yPolesAll = polesPayload.filter(p => {
        const ja = joints?.[p.a];
        const jb = joints?.[p.b];
        if (!ja || !jb) return false;
        const dx = Math.abs(jb.x - ja.x);
        const dy = Math.abs(jb.y - ja.y);
        const dz = Math.abs(jb.z - ja.z);
        return dy > 0 && dy > dx * 0.5 && dy > dz * 0.5;
      });
      
      if (yPolesAll.length > 0 && typeof window.calcPoleOuterHeightMm === "function") {
        const xTolerance = 5;
        const zTolerance = 5;
        
        // 同じX/Z座標でグループ化
        const poleGroups = new Map();
        yPolesAll.forEach(p => {
          const ja = joints?.[p.a];
          const jb = joints?.[p.b];
          if (!ja || !jb) return;
          const avgX = Math.round((ja.x + jb.x) / 2 / xTolerance) * xTolerance;
          const avgZ = Math.round((ja.z + jb.z) / 2 / zTolerance) * zTolerance;
          const key = `${avgX}_${avgZ}`;
          if (!poleGroups.has(key)) poleGroups.set(key, []);
          poleGroups.get(key).push(p);
        });
        
        // 各グループで、最も長いパスを選ぶ
        let maxTotalNominal = 0;
        let bestGroup = null;
        
        poleGroups.forEach((poles, key) => {
          const poleLengths = poles.map(p => {
            const nominal = p.lengthMm || p.length || 0;
            return nominal > 0 ? nominal : null;
          }).filter(n => n !== null);
          
          if (poleLengths.length === 0) return;
          
          const totalNominal = poleLengths.reduce((sum, n) => sum + n, 0);
          if (totalNominal > maxTotalNominal) {
            maxTotalNominal = totalNominal;
            bestGroup = poleLengths;
          }
        });
        
        if (bestGroup && typeof window.calcPoleOuterHeightMm === "function") {
          Hmm = window.calcPoleOuterHeightMm(bestGroup);
        }
      }
      let Hlabel = null;
      if (typeof window.summarizeRackProductHeightMm === "function"
          && typeof window.collectVerticalPoleSkuColumns === "function") {
        const hasLeg = !!(payload.legs && payload.legs.length);
        const sum = window.summarizeRackProductHeightMm(
          window.collectVerticalPoleSkuColumns(joints, polesPayload),
          hasLeg,
          true
        );
        if (sum && sum.unique && Number.isFinite(sum.value)) {
          Hmm = sum.value;
        } else if (sum && !sum.unique && sum.text) {
          if (Number.isFinite(sum.max)) Hmm = sum.max;
          Hlabel = sum.text;
        }
      }
      
      if (payload.overall) {
        if (payload.overall.W != null) Wmm = payload.overall.W;
        if (payload.overall.D != null) Dmm = payload.overall.D;
        if (payload.overall.H != null) Hmm = payload.overall.H;
        if (payload.overall.Htext) Hlabel = payload.overall.Htext;
      }

      // フォールバック：座標から直接計算（見積の整数丸めは使わない）
      if (typeof Wmm === "undefined") {
        Wmm = Math.round((maxU - minU) * 10) / 10;
      }
      if (typeof Hmm === "undefined") {
        Hmm = Math.round((maxV - minV) * 10) / 10;
      }
      if (typeof Dmm === "undefined") {
        Dmm = Hmm;
      }

      const isMultiView = viewKeyForScale && viewKeyForScale.startsWith("multi_");
      const ppmZ = pxPerMmReal * camZoom;
      const offMm = Math.max(isMultiView ? 22 : 32, dimScreenTol() * 2.2 / Math.max(0.2, ppmZ));
      const defaultOffMm = offMm;

      const dimAnchors = overallDimCanvas(payload, mode, toCanvas3D);
      let pL = toCanvasUV(minU, (minV + maxV) / 2);
      let pR = toCanvasUV(maxU, (minV + maxV) / 2);
      let pT = toCanvasUV((minU + maxU) / 2, minV);
      let pB = toCanvasUV((minU + maxU) / 2, maxV);
      let pHTop = pT;
      let pHBottom = pB;
      let pHMax = null;
      if (dimAnchors && dimAnchors.ok) {
        if (dimAnchors.pL) pL = dimAnchors.pL;
        if (dimAnchors.pR) pR = dimAnchors.pR;
        if (dimAnchors.pT) pT = dimAnchors.pT;
        if (dimAnchors.pB) pB = dimAnchors.pB;
        if (dimAnchors.pHTop) pHTop = dimAnchors.pHTop;
        if (dimAnchors.pHBottom) pHBottom = dimAnchors.pHBottom;
        if (dimAnchors.pHMax) pHMax = dimAnchors.pHMax;
      }
      const pDTop = (dimAnchors && dimAnchors.pDTop) || pT;
      const pDBottom = (dimAnchors && dimAnchors.pDBottom) || pB;

      const widthKey = `${viewKeyForScale}_width`;
      const depthKey = `${viewKeyForScale}_depth`;
      const heightKey = `${viewKeyForScale}_height`;

      function offsetMmOf(key, fallback) {
        const stored = dimLineOffsets[key];
        if (stored && Number.isFinite(Number(stored.offsetMm))) return Number(stored.offsetMm);
        if (stored && Number.isFinite(Number(stored.offsetY)) && fallback > 0 && stored.offsetY !== 0 && Math.abs(stored.offsetX || 0) < 1e-6) {
          return Number(stored.offsetY) / Math.max(0.001, ppmZ);
        }
        if (stored && Number.isFinite(Number(stored.offsetX)) && fallback > 0 && stored.offsetX !== 0 && Math.abs(stored.offsetY || 0) < 1e-6) {
          return Number(stored.offsetX) / Math.max(0.001, ppmZ);
        }
        return fallback;
      }

      const widthMm = offsetMmOf(widthKey, defaultOffMm);
      const depthMm = offsetMmOf(depthKey, defaultOffMm);
      const heightMm = offsetMmOf(heightKey, defaultOffMm);
      const dimLineRightX = pR.x + depthMm * ppmZ;
      const dimLineBottomY = pB.y + widthMm * ppmZ;
      const dimLineHeightX = pR.x + heightMm * ppmZ;

      const fmtMm = (window.v3DrawingMath && window.v3DrawingMath.formatDesignMm)
        ? window.v3DrawingMath.formatDesignMm
        : function (v) { return Number(v).toFixed(1); };

      function dimOpt(key, isHorizontal, direction) {
        const dir = direction || (key.indexOf("width") >= 0 ? "width" : key.indexOf("depth") >= 0 ? "depth" : "height");
        const style = window.v3DrawingDimStyle
          ? window.v3DrawingDimStyle.getStyle(payload._dimStyles, viewKeyForScale, dir, isHorizontal)
          : null;
        return {
          hover: dimHoverKey === key,
          active: dimActiveKey === key,
          style: style,
          pxPerMmPaper: PX_PER_MM_PAPER,
        };
      }

      function drawExt(ax, ay, bx, by, opt) {
        dimTargets.forEach(function (c) {
          c.save();
          c.strokeStyle = opt && (opt.hover || opt.active) ? "#93c5fd" : "#94a3b8";
          c.lineWidth = 0.8;
          c.setLineDash([3, 2]);
          c.beginPath();
          c.moveTo(ax, ay);
          c.lineTo(bx, by);
          c.stroke();
          c.restore();
        });
      }
      function strokeDim(x1, y1, x2, y2, label, opt) {
        dimTargets.forEach(function (c) {
          drawDimLine(c, x1, y1, x2, y2, label, opt);
        });
      }

      if (dimTargets.length) {
        if (dimKind === "top") {
          drawExt(pL.x, pB.y, pL.x, dimLineBottomY, dimOpt(widthKey));
          drawExt(pR.x, pB.y, pR.x, dimLineBottomY, dimOpt(widthKey));
          strokeDim(pL.x, dimLineBottomY, pR.x, dimLineBottomY, `W ${fmtMm(Wmm)} mm`, dimOpt(widthKey));
          drawExt(pR.x, pDTop.y, dimLineRightX, pDTop.y, dimOpt(depthKey));
          drawExt(pR.x, pDBottom.y, dimLineRightX, pDBottom.y, dimOpt(depthKey));
          strokeDim(dimLineRightX, pDTop.y, dimLineRightX, pDBottom.y, `D ${fmtMm(Dmm)} mm`, dimOpt(depthKey));
        }

        if (dimKind === "front") {
          drawExt(pL.x, pB.y, pL.x, dimLineBottomY, dimOpt(widthKey));
          drawExt(pR.x, pB.y, pR.x, dimLineBottomY, dimOpt(widthKey));
          strokeDim(pL.x, dimLineBottomY, pR.x, dimLineBottomY, `W ${fmtMm(Wmm)} mm`, dimOpt(widthKey));
          drawExt(pR.x, pHTop.y, dimLineHeightX, pHTop.y, dimOpt(heightKey));
          drawExt(pR.x, pHBottom.y, dimLineHeightX, pHBottom.y, dimOpt(heightKey));
          strokeDim(dimLineHeightX, pHTop.y, dimLineHeightX, pHBottom.y, `H ${Hlabel || fmtMm(Hmm)} mm`, dimOpt(heightKey));
          if (pHMax && Math.hypot(pHMax.x - pHTop.x, pHMax.y - pHTop.y) > 2) {
            drawExt(pR.x, pHMax.y, dimLineHeightX, pHMax.y, dimOpt(heightKey));
            strokeDim(dimLineHeightX, pHTop.y, dimLineHeightX, pHMax.y, "", {
              dashed: true,
              noArrows: false,
              style: dimOpt(heightKey).style,
              pxPerMmPaper: PX_PER_MM_PAPER,
            });
          }
        }

        if (dimKind === "side") {
          drawExt(pL.x, pB.y, pL.x, dimLineBottomY, dimOpt(widthKey));
          drawExt(pR.x, pB.y, pR.x, dimLineBottomY, dimOpt(widthKey));
          strokeDim(pL.x, dimLineBottomY, pR.x, dimLineBottomY, `D ${fmtMm(Dmm)} mm`, dimOpt(widthKey));
          drawExt(pR.x, pHTop.y, dimLineHeightX, pHTop.y, dimOpt(heightKey));
          drawExt(pR.x, pHBottom.y, dimLineHeightX, pHBottom.y, dimOpt(heightKey));
          strokeDim(dimLineHeightX, pHTop.y, dimLineHeightX, pHBottom.y, `H ${Hlabel || fmtMm(Hmm)} mm`, dimOpt(heightKey));
          if (pHMax && Math.hypot(pHMax.x - pHTop.x, pHMax.y - pHTop.y) > 2) {
            drawExt(pR.x, pHMax.y, dimLineHeightX, pHMax.y, dimOpt(heightKey));
            strokeDim(dimLineHeightX, pHTop.y, dimLineHeightX, pHMax.y, "", {
              dashed: true,
              noArrows: false,
              style: dimOpt(heightKey).style,
              pxPerMmPaper: PX_PER_MM_PAPER,
            });
          }
        }

        function measureAxisVisible(axis) {
          if (axis === "y") return dimKind === "front" || dimKind === "side";
          if (axis === "x") return dimKind === "front" || dimKind === "top";
          if (axis === "z") return dimKind === "side" || dimKind === "top";
          return false;
        }
        const savedMeasures = payload.measures || [];
        savedMeasures.forEach(function (m, idx) {
          if (!m || m.visible === false) return;
          const g = m.geom;
          if (!g || !g.a || !g.b) return;
          const axis = g.axis || m.threeAxis;
          if (!measureAxisVisible(axis)) return;
          const pa = toCanvas3D(g.a.x, g.a.y, g.a.z);
          const pb = toCanvas3D(g.b.x, g.b.y, g.b.z);
          let label = m.text || "";
          if (!label) {
            const mmOnly = (m.ranging && Number.isFinite(m.mmMin) && Number.isFinite(m.mmMax)
              ? (m.mmMin.toFixed(1) + " ～ " + m.mmMax.toFixed(1) + " mm")
              : (Number.isFinite(m.mm) ? (fmtMm(m.mm) + " mm") : ""));
            const abbr = m.kind === "芯々" ? "CNT" : (m.kind === "内々" ? "INS" : (m.kind === "外々" ? "OUT" : ""));
            const axis = (m.userAxis || "").toString().toUpperCase();
            label = (abbr ? abbr + " " : "") + mmOnly
              + ((axis === "X" || axis === "Y" || axis === "Z") ? (" [" + axis + "]") : "");
          }
          const key = (viewKeyForScale || dimKind) + "_saved_" + (m.id || idx);
          const opt = dimOpt(key, Math.abs(pb.x - pa.x) >= Math.abs(pb.y - pa.y), axis === "y" ? "height" : "width");
          strokeDim(pa.x, pa.y, pb.x, pb.y, label, opt);
          if (m.ranging && g.bMax) {
            const pMax = toCanvas3D(g.bMax.x, g.bMax.y, g.bMax.z);
            const dx = pMax.x - pb.x;
            const dy = pMax.y - pb.y;
            if (Math.hypot(dx, dy) > 2) {
              strokeDim(pb.x, pb.y, pMax.x, pMax.y, "", {
                dashed: true,
                noArrows: false,
                style: opt.style,
                pxPerMmPaper: PX_PER_MM_PAPER,
              });
            }
          }
        });
      }
    }
    ctx.restore();
  }

  function renderAll(payload) {
    if (window.v3DrawingSheet && window.v3DrawingSheet.shouldRenderSheet()) {
      window.v3DrawingSheet.render(ctx, payload, {
        canvasW: canvasW,
        canvasH: canvasH,
        drawView: drawView,
      });
      return;
    }
    if (window.v3DrawingSheet && typeof window.v3DrawingSheet.applyCanvasCss === "function") {
      window.v3DrawingSheet.applyCanvasCss();
    }
    syncCanvasSize();
    clear();

    const Wc = canvasW;
    const Hc = canvasH;

    const M = 30;

    if (currentView === "top") {
      drawView(payload, "top", { x: M, y: M, w: Wc - 2 * M, h: Hc - 2 * M }, "TOP VIEW", "top");
      return;
    }

    if (currentView === "front") {
      drawView(payload, "front", { x: M, y: M, w: Wc - 2 * M, h: Hc - 2 * M }, "FRONT VIEW", "front");
      return;
    }

    if (currentView === "side") {
      drawView(payload, "side", { x: M, y: M, w: Wc - 2 * M, h: Hc - 2 * M }, "SIDE VIEW", "side");
      return;
    }

    if (currentView === "iso") {
      drawView(payload, "iso", { x: M, y: M, w: Wc - 2 * M, h: Hc - 2 * M }, "ISO VIEW", "iso");
      return;
    }

    // multi：上=Top、左下=Front、右下=Side
    const gap = 16;

    const totalW = Wc - 2 * M;
    const totalH = Hc - 2 * M;

    const baseX = M;
    const baseY = M;

    const topRatio = 0.52;

    const topRect = {
      x: baseX,
      y: baseY,
      w: totalW,
      h: Math.floor(totalH * topRatio),
    };

    const botY = topRect.y + topRect.h + gap;
    const botH = totalH - topRect.h - gap;

    const leftRect = {
      x: baseX,
      y: botY,
      w: Math.floor((totalW - gap) / 2),
      h: botH,
    };

    const rightRect = {
      x: leftRect.x + leftRect.w + gap,
      y: botY,
      w: totalW - leftRect.w - gap,
      h: botH,
    };

    drawView(payload, "top", topRect, "TOP VIEW", "multi_top");
    drawView(payload, "front", leftRect, "FRONT VIEW", "multi_front");
    drawView(payload, "side", rightRect, "SIDE VIEW", "multi_side");
  }

  // =========================================================
  // postMessage receive
  // =========================================================
  const HANDOFF = window.v3DrawingHandoff || null;
  let appliedGeneratedAt = 0;
  let appliedRequestId = "";
  let waitTimer = null;

  function urlRequestId() {
    try {
      return new URLSearchParams(window.location.search).get("req") || "";
    } catch (e) {
      return "";
    }
  }

  function setGate(msg, isError) {
    let el = document.getElementById("draw-data-gate");
    const host = document.getElementById("draw-fit") || document.getElementById("draw-stage") || document.getElementById("sheet") || document.body;
    if (!el) {
      el = document.createElement("div");
      el.id = "draw-data-gate";
      el.setAttribute("role", "status");
      el.style.cssText = "position:absolute;inset:0;align-items:center;justify-content:center;z-index:40;padding:28px;text-align:center;font:16px/1.55 system-ui,'Segoe UI','Hiragino Sans',sans-serif;color:#e2e8f0;";
    }
    if (host) {
      if (window.getComputedStyle(host).position === "static") host.style.position = "relative";
      if (el.parentNode !== host) host.appendChild(el);
    }
    if (!msg) {
      el.hidden = true;
      el.classList.remove("is-on");
      el.style.display = "none";
      el.style.pointerEvents = "none";
      el.style.background = "transparent";
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.classList.add("is-on");
    el.style.display = "flex";
    el.style.pointerEvents = "auto";
    el.textContent = msg;
    el.style.background = isError ? "rgba(127,29,29,.9)" : "rgba(15,23,42,.82)";
  }

  function ackApplied(requestId) {
    const msg = { type: "CUBERACK_DRAWING_APPLIED", requestId: requestId || appliedRequestId };
    try {
      if (window.opener && !window.opener.closed) window.opener.postMessage(msg, "*");
    } catch (e) {}
  }

  function ingestPayload(payload, envelope, opts) {
    if (!payload || typeof payload !== "object") {
      setStatus("data received but payload is invalid");
      return false;
    }
    const gen = HANDOFF && typeof HANDOFF.generatedAtOf === "function"
      ? HANDOFF.generatedAtOf(payload, envelope)
      : Number((envelope && envelope.generatedAt) || payload.generatedAt || (payload.meta && payload.meta.generatedAt) || 0);
    const req = HANDOFF && typeof HANDOFF.requestIdOf === "function"
      ? HANDOFF.requestIdOf(payload, envelope)
      : String((envelope && envelope.requestId) || payload.requestId || (payload.meta && payload.meta.requestId) || "");
    const urlReq = urlRequestId();
    const fromOpener = !!(opts && opts.fromOpener);
    if (urlReq && req && req !== urlReq) {
      if (!fromOpener) {
        setStatus("ignored mismatched drawing request");
        return false;
      }
      try {
        const u = new URL(window.location.href);
        u.searchParams.set("req", req);
        window.history.replaceState({}, "", u.toString());
      } catch (eHist) {}
    }
    if (HANDOFF && typeof HANDOFF.isNewerThan === "function") {
      if (!HANDOFF.isNewerThan(gen, appliedGeneratedAt)) {
        setStatus("ignored stale drawing payload");
        return false;
      }
    } else if (appliedGeneratedAt && gen && gen < appliedGeneratedAt) {
      setStatus("ignored stale drawing payload");
      return false;
    }
    lastPayload = {
      joints: Array.isArray(payload.joints) ? payload.joints : [],
      beams: Array.isArray(payload.beams) ? payload.beams : [],
      poles: Array.isArray(payload.poles) ? payload.poles : [],
      legs: Array.isArray(payload.legs) ? payload.legs : [],
      meta: payload.meta && typeof payload.meta === "object" ? payload.meta : {},
      bom: Array.isArray(payload.bom) ? payload.bom : [],
      dims: payload.dims && typeof payload.dims === "object" ? payload.dims : {},
      overall: payload.overall && typeof payload.overall === "object" ? payload.overall : {},
      captures: payload.captures && typeof payload.captures === "object" ? payload.captures : {},
      preview: payload.preview && typeof payload.preview === "object" ? payload.preview : null,
      colorChartOn: !!payload.colorChartOn,
      measures: Array.isArray(payload.measures) ? payload.measures : [],
      worldJoints: Array.isArray(payload.worldJoints) ? payload.worldJoints : [],
      overallDatums: payload.overallDatums && typeof payload.overallDatums === "object" ? payload.overallDatums : null,
      drawingDocument: payload.drawingDocument || (lastPayload && lastPayload.drawingDocument) || null,
      _orthoSlots: payload._orthoSlots || (lastPayload && lastPayload._orthoSlots) || null,
      _isoViews: payload._isoViews || (lastPayload && lastPayload._isoViews) || null,
      _dimOffsets: payload._dimOffsets || (lastPayload && lastPayload._dimOffsets) || null,
      _dimStyles: payload._dimStyles || (lastPayload && lastPayload._dimStyles) || null,
      requestId: req,
      generatedAt: gen,
    };
    if (gen) appliedGeneratedAt = gen;
    if (req) appliedRequestId = req;
    if (waitTimer) {
      clearTimeout(waitTimer);
      waitTimer = null;
    }
    if (window.v3DrawingSheet && typeof window.v3DrawingSheet.fillFromPayload === "function") {
      window.v3DrawingSheet.fillFromPayload(lastPayload);
    }
    restoreDimOffsets(lastPayload);
    setStatus(`data received (joints=${lastPayload.joints.length})`);
    setGate("");
    if (window.v3DrawingPreview && lastPayload.preview) {
      window.v3DrawingPreview.setSnapshot(lastPayload.preview);
    }
    if (window.v3DrawingIsoNav && lastPayload.captures && lastPayload.captures.view
        && typeof window.v3DrawingIsoNav.seedIfEmpty === "function") {
      window.v3DrawingIsoNav.seedIfEmpty(lastPayload.captures.view);
    }
    if (window.v3DrawingSheet && typeof window.v3DrawingSheet.syncColorChart === "function") {
      window.v3DrawingSheet.syncColorChart(lastPayload);
    }
    renderAll(lastPayload);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { ackApplied(req); });
      });
    } else {
      ackApplied(req);
    }
    return true;
  }

  window.__CR_getDrawingPayload = function () { return lastPayload; };
  window.__CR_setCapture = function (image, view, overflow) {
    if (!lastPayload) return;
    lastPayload.captures = lastPayload.captures || {};
    if (image) lastPayload.captures.iso = image;
    if (view) lastPayload.captures.view = view;
    lastPayload.captures.overflow = !!overflow;
    renderAll(lastPayload);
  };

  window.addEventListener("message", (ev) => {
    const msg = ev.data;
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "CUBERACK_DRAWING_DATA") {
      const env = HANDOFF && typeof HANDOFF.parseEnvelope === "function"
        ? HANDOFF.parseEnvelope({
            requestId: msg.requestId,
            generatedAt: msg.generatedAt,
            payload: msg.payload,
          })
        : { requestId: msg.requestId, generatedAt: msg.generatedAt, payload: msg.payload };
      ingestPayload(msg.payload, env, { fromOpener: !!(window.opener && !window.opener.closed) });
    }
    if (msg.type === "CUBERACK_DRAWING_SNAPSHOT" && msg.preview && lastPayload) {
      lastPayload.preview = msg.preview;
      lastPayload.colorChartOn = !!msg.colorChartOn;
      if (msg.overall && typeof msg.overall === "object") lastPayload.overall = msg.overall;
      if (msg.overallDatums && typeof msg.overallDatums === "object") lastPayload.overallDatums = msg.overallDatums;
      if (Array.isArray(msg.worldJoints)) lastPayload.worldJoints = msg.worldJoints;
      if (msg.dims && typeof msg.dims === "object") lastPayload.dims = msg.dims;
      if (window.v3DrawingPreview) window.v3DrawingPreview.setSnapshot(msg.preview);
      if (window.v3DrawingSheet && typeof window.v3DrawingSheet.syncColorChart === "function") {
        window.v3DrawingSheet.syncColorChart(lastPayload);
      }
      renderAll(lastPayload);
    }
  });

  function startWaitingForCad() {
    const urlReq = urlRequestId();
    const hasOpener = !!(window.opener && !window.opener.closed);
    setGate(urlReq || hasOpener
      ? "CADからの最新図面データを待っています。古い図面は表示しません。"
      : "CADの「図面を開く」から起動してください。保存済みの古い図面は自動表示しません。", !urlReq && !hasOpener);
    setStatus(urlReq || hasOpener ? "waiting for CAD drawing data" : "waiting (open from CAD)");
    if (waitTimer) clearTimeout(waitTimer);
    waitTimer = setTimeout(function () {
      if (lastPayload) return;
      setGate("最新の図面データを取得できませんでした。CADの「図面を開く」をもう一度押してください。古い図面は表示していません。", true);
      setStatus("latest drawing data unavailable");
    }, 8000);
  }

  try {
    const reloadCh = new BroadcastChannel("cuberack-drawing");
    reloadCh.addEventListener("message", function (ev) {
      const msg = ev.data;
      if (!msg || msg.type !== "CUBERACK_DRAWING_RELOAD") return;
      const incoming = msg.requestId ? String(msg.requestId) : "";
      if (!incoming || incoming === urlRequestId()) return;
      if (!msg.url) return;
      try { window.location.replace(msg.url); } catch (eRel) {}
    });
  } catch (eCh) {}

  (function bootFromHandoff() {
    const urlReq = urlRequestId();
    const hasOpener = !!(window.opener && !window.opener.closed);
    const env = HANDOFF && typeof HANDOFF.readHandoff === "function"
      ? HANDOFF.readHandoff(window.localStorage)
      : null;
    const accept = HANDOFF && typeof HANDOFF.shouldAcceptHandoff === "function"
      ? HANDOFF.shouldAcceptHandoff(env, { urlRequestId: urlReq, hasOpener: hasOpener, now: Date.now() })
      : false;
    if (accept && env && env.payload) {
      ingestPayload(env.payload, env);
      return;
    }
    startWaitingForCad();
  })();

  // =========================================================
  // 寸法線ドラッグ機能
  // =========================================================
  let draggingDimLine = null; // { viewKey, direction, startX, startY, startOffset }
  let dimLineHitTolerance = 12;
  let dimLineVerticalHitTolerance = 12;

  function getDimLineKey(viewKey, direction) {
    return `${viewKey}_${direction}`;
  }

  function isPointNearLine(px, py, x1, y1, x2, y2, tolerance) {
    // 線分と点の距離を計算
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 < 0.001) {
      // 点として扱う
      const dist = Math.hypot(px - x1, py - y1);
      return dist <= tolerance;
    }
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    const dist = Math.hypot(px - projX, py - projY);
    return dist <= tolerance;
  }

  function distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 < 0.001) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function dimScreenTol() {
    const page = document.querySelector(".draw-page.is-current") || cv;
    if (!page) return 12;
    const br = page.getBoundingClientRect();
    const cssW = page.clientWidth || br.width || 1;
    return 12 * (cssW / Math.max(1, br.width));
  }

  function sheetOrthoViews(payload) {
    const sheet = window.v3DrawingSheet;
    if (!sheet || !sheet.shouldRenderSheet || !sheet.shouldRenderSheet()) return null;
    const rects = typeof sheet.orthoRects === "function" ? sheet.orthoRects() : null;
    const active = typeof sheet.activePage === "function" ? sheet.activePage() : null;
    if (!rects || !active || active.kind !== "ortho" || !rects.active) return null;
    const pageId = active.pageId || rects.pageId || "ortho";
    const slots = (payload && payload._orthoSlots) || {};
    const mode = (slots[pageId] && slots[pageId].mode) || active.orthoMode || rects.mode || "front";
    return [{ mode: mode, viewKey: pageId, rect: rects.active }];
  }

  function findDimLineAtPoint(mouseX, mouseY, payload) {
    if (currentView === "iso") return null;

    const sheetViews = sheetOrthoViews(payload);
    const views = sheetViews || (currentView === "multi"
      ? [
          { mode: "top", viewKey: "multi_top", rect: null },
          { mode: "front", viewKey: "multi_front", rect: null },
          { mode: "side", viewKey: "multi_side", rect: null }
        ]
      : [{ mode: currentView, viewKey: currentView, rect: null }]);

    if (!sheetViews) {
      const Wc = canvasW;
      const Hc = canvasH;
      const M = 30;
      if (currentView === "multi") {
        const gap = 16;
        const totalW = Wc - 2 * M;
        const totalH = Hc - 2 * M;
        const topRatio = 0.52;
        views[0].rect = { x: M, y: M, w: totalW, h: Math.floor(totalH * topRatio) };
        const botY = views[0].rect.y + views[0].rect.h + gap;
        const botH = totalH - views[0].rect.h - gap;
        views[1].rect = { x: M, y: botY, w: Math.floor((totalW - gap) / 2), h: botH };
        views[2].rect = { x: views[1].rect.x + views[1].rect.w + gap, y: botY, w: totalW - views[1].rect.w - gap, h: botH };
      } else {
        views[0].rect = { x: M, y: M, w: Wc - 2 * M, h: Hc - 2 * M };
      }
    }
    
    const candidates = [];
    const screenTol = dimScreenTol();
    function consider(x1, y1, x2, y2, hit, tol, label) {
      const dLine = distToSeg(mouseX, mouseY, x1, y1, x2, y2);
      const style = window.v3DrawingDimStyle
        ? window.v3DrawingDimStyle.getStyle(payload._dimStyles, hit.viewKey, hit.direction, hit.isHorizontal)
        : null;
      const box = dimLabelBox(x1, y1, x2, y2, label || "", ctx, style, PX_PER_MM_PAPER);
      const dLab = distToRect(mouseX, mouseY, box);
      if (dLab <= tol && dLab <= dLine + 1) {
        candidates.push({ dist: dLab, hit: Object.assign({}, hit, { hitPart: "label" }) });
      } else if (dLine <= tol) {
        candidates.push({ dist: dLine, hit: Object.assign({}, hit, { hitPart: "line" }) });
      }
    }

    // 各ビューで寸法線を検索
    for (const view of views) {
      if (!view.rect) continue;
      const hitPad = screenTol;
      if (mouseX < view.rect.x - hitPad || mouseX > view.rect.x + view.rect.w + hitPad ||
          mouseY < view.rect.y - hitPad || mouseY > view.rect.y + view.rect.h + hitPad) continue;
      
      // このビュー内の寸法線を再計算して検出
      const pts = projectPoints(payload, view.mode);
      const { minU, maxU, minV, maxV } = getBoundsUV(pts);
      const sizeU = (maxU - minU) || 1;
      const sizeV = (maxV - minV) || 1;
      const innerMargin = typeof payload._viewPad === "number" ? payload._viewPad : 52;
      const usableW = view.rect.w - innerMargin * 2;
      const usableH = view.rect.h - innerMargin * 2;
      const denom = resolveDenomForView(view.viewKey, sizeU, sizeV, usableW, usableH);
      const pxPerMmReal = PX_PER_MM_PAPER / denom;
      const slotCam = payload._orthoSlots && payload._orthoSlots[view.viewKey];
      const camZoom = slotCam && slotCam.zoom > 0 ? slotCam.zoom : 1;
      const camPanU = slotCam && Number.isFinite(slotCam.panU) ? slotCam.panU : 0;
      const camPanV = slotCam && Number.isFinite(slotCam.panV) ? slotCam.panV : 0;
      const cu = (minU + maxU) / 2;
      const cvv = (minV + maxV) / 2;
      const cx = view.rect.x + view.rect.w / 2;
      const cy = view.rect.y + view.rect.h / 2;
      const ppmZ = pxPerMmReal * camZoom;
      
      function toCanvasUV(u, v) {
        return {
          x: cx + (u - cu - camPanU) * ppmZ,
          y: cy + (v - cvv - camPanV) * ppmZ,
        };
      }
      function toCanvas3DHit(x, y, z) {
        const p = projectJoint({ x: x, y: y, z: z }, view.mode);
        if (!p) return { x: cx, y: cy };
        return toCanvasUV(p.u, p.v);
      }

      const dimAnchorsHit = overallDimCanvas(payload, view.mode, toCanvas3DHit);
      let pL = toCanvasUV(minU, (minV + maxV) / 2);
      let pR = toCanvasUV(maxU, (minV + maxV) / 2);
      let pT = toCanvasUV((minU + maxU) / 2, minV);
      let pB = toCanvasUV((minU + maxU) / 2, maxV);
      let pHTop = pT;
      let pHBottom = pB;
      if (dimAnchorsHit && dimAnchorsHit.ok) {
        if (dimAnchorsHit.pL) pL = dimAnchorsHit.pL;
        if (dimAnchorsHit.pR) pR = dimAnchorsHit.pR;
        if (dimAnchorsHit.pT) pT = dimAnchorsHit.pT;
        if (dimAnchorsHit.pB) pB = dimAnchorsHit.pB;
        if (dimAnchorsHit.pHTop) pHTop = dimAnchorsHit.pHTop;
        if (dimAnchorsHit.pHBottom) pHBottom = dimAnchorsHit.pHBottom;
      }
      const pDTop = (dimAnchorsHit && dimAnchorsHit.pDTop) || pT;
      const pDBottom = (dimAnchorsHit && dimAnchorsHit.pDBottom) || pB;
      
      const isMultiView = view.viewKey && view.viewKey.startsWith("multi_");
      const defaultOffMm = Math.max(isMultiView ? 22 : 32, dimScreenTol() * 2.2 / Math.max(0.2, ppmZ));
      
      const widthKey = getDimLineKey(view.viewKey, "width");
      const depthKey = getDimLineKey(view.viewKey, "depth");
      const heightKey = getDimLineKey(view.viewKey, "height");

      function offsetMmOf(key) {
        const stored = dimLineOffsets[key];
        if (stored && Number.isFinite(Number(stored.offsetMm))) return Number(stored.offsetMm);
        return defaultOffMm;
      }
      
      const dimLineRightX = pR.x + offsetMmOf(depthKey) * ppmZ;
      const dimLineBottomY = pB.y + offsetMmOf(widthKey) * ppmZ;
      const dimLineHeightX = pR.x + offsetMmOf(heightKey) * ppmZ;
      
      const dimKind = (view.mode === "back") ? "front"
        : (view.mode === "left" || view.mode === "right") ? "side"
        : (view.mode === "bottom") ? "top"
        : view.mode;

      // 幅の寸法線（水平）- 検出範囲を広げる（ラベル部分も含む）
      if (dimKind === "top" || dimKind === "front" || dimKind === "side") {
        // 線分だけでなく、線分の両端から少し外側も検出範囲に含める
        const lineMinX = Math.min(pL.x, pR.x) - 20;
        const lineMaxX = Math.max(pL.x, pR.x) + 20;
        const lineY = dimLineBottomY;
        
        consider(pL.x, lineY, pR.x, lineY, {
          viewKey: view.viewKey,
          direction: "width",
          offsetMm: offsetMmOf(widthKey),
          ppmZ: ppmZ,
          isHorizontal: true,
        }, screenTol, dimKind === "side" ? "D" : "W");
      }
      
      // 奥行/高さの寸法線（垂直）- 検出範囲を広げる（ラベル部分も含む）
      if (dimKind === "top") {
        const lineX = dimLineRightX;
        consider(lineX, pDTop.y, lineX, pDBottom.y, {
          viewKey: view.viewKey,
          direction: "depth",
          offsetMm: offsetMmOf(depthKey),
          ppmZ: ppmZ,
          isHorizontal: false,
        }, screenTol, "D");
      } else if (dimKind === "front" || dimKind === "side") {
        if (pHTop && pHBottom) {
          const lineX = dimLineHeightX;
          consider(lineX, pHTop.y, lineX, pHBottom.y, {
            viewKey: view.viewKey,
            direction: "height",
            offsetMm: offsetMmOf(heightKey),
            ppmZ: ppmZ,
            isHorizontal: false,
          }, screenTol, "H");
        } else {
          const lineX = dimLineHeightX;
          consider(lineX, pT.y, lineX, pB.y, {
            viewKey: view.viewKey,
            direction: "height",
            offsetMm: offsetMmOf(heightKey),
            ppmZ: ppmZ,
            isHorizontal: false,
          }, screenTol, "H");
        }
      }
    }

    if (!candidates.length) return null;
    candidates.sort(function (a, b) { return a.dist - b.dist; });
    return candidates[0].hit;
  }

  cv.addEventListener("mousedown", (e) => {
    if (!lastPayload) return;
    
    const rect = cv.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    const hit = findDimLineAtPoint(mouseX, mouseY, lastPayload);
    if (hit) {
      draggingDimLine = {
        viewKey: hit.viewKey,
        direction: hit.direction,
        isHorizontal: hit.isHorizontal,
        startX: mouseX,
        startY: mouseY,
        startMm: hit.offsetMm,
        ppmZ: hit.ppmZ || 1,
      };
      dimActiveKey = getDimLineKey(hit.viewKey, hit.direction);
      cv.style.cursor = hit.isHorizontal ? "ns-resize" : "ew-resize";
      e.preventDefault();
    }
  });

  cv.addEventListener("mousemove", (e) => {
    if (!lastPayload) return;
    
    const rect = cv.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    if (draggingDimLine) {
      const key = getDimLineKey(draggingDimLine.viewKey, draggingDimLine.direction);
      const deltaX = mouseX - draggingDimLine.startX;
      const deltaY = mouseY - draggingDimLine.startY;
      
      const ppmZ = draggingDimLine.ppmZ || 1;
      if (draggingDimLine.isHorizontal) {
        dimLineOffsets[key] = { offsetMm: draggingDimLine.startMm + deltaY / ppmZ };
      } else {
        dimLineOffsets[key] = { offsetMm: draggingDimLine.startMm + deltaX / ppmZ };
      }
      persistDimOffsets(lastPayload);
      dimActiveKey = key;
      renderAll(lastPayload);
      e.preventDefault();
    } else {
      // ホバー時のカーソル変更
      const hit = findDimLineAtPoint(mouseX, mouseY, lastPayload);
      const nextHover = hit ? getDimLineKey(hit.viewKey, hit.direction) : null;
      if (nextHover !== dimHoverKey) {
        dimHoverKey = nextHover;
        renderAll(lastPayload);
      }
      if (hit) {
        cv.style.cursor = hit.isHorizontal ? "ns-resize" : "ew-resize";
      } else {
        cv.style.cursor = "default";
      }
    }
  });

  cv.addEventListener("mouseup", (e) => {
    if (draggingDimLine) {
      draggingDimLine = null;
      dimActiveKey = null;
      cv.style.cursor = "default";
      persistDimOffsets(lastPayload);
      renderAll(lastPayload);
      e.preventDefault();
    }
  });

  cv.addEventListener("mouseleave", () => {
    if (draggingDimLine) {
      draggingDimLine = null;
      cv.style.cursor = "default";
    }
  });

  // =========================================================
  // Handshake to opener
  // =========================================================
  window.__CR_drawingRedraw = function () {
    if (lastPayload) renderAll(lastPayload);
  };

  window.__CR_orthoViewMetrics = function (payload, mode, rect, viewKeyForScale) {
    const p = payload || lastPayload;
    if (!p || !rect) return null;
    const slotCamEarly = (p._orthoSlots && viewKeyForScale && p._orthoSlots[viewKeyForScale]) || null;
    let useMode = mode;
    if (slotCamEarly && slotCamEarly.mode && slotCamEarly.mode !== useMode) slotCamEarly.mode = useMode;
    const pts = projectPoints(p, useMode);
    const b = getBoundsUV(pts);
    const sizeU = (b.maxU - b.minU) || 1;
    const sizeV = (b.maxV - b.minV) || 1;
    const innerMargin = typeof p._viewPad === "number" ? p._viewPad : 52;
    const usableW = rect.w - innerMargin * 2;
    const usableH = rect.h - innerMargin * 2;
    const denom = resolveDenomForView(viewKeyForScale, sizeU, sizeV, usableW, usableH);
    const pxPerMmReal = PX_PER_MM_PAPER / denom;
    return {
      mode: useMode,
      minU: b.minU,
      maxU: b.maxU,
      minV: b.minV,
      maxV: b.maxV,
      pxPerMmReal: pxPerMmReal,
      camZoom: slotCamEarly && slotCamEarly.zoom > 0 ? slotCamEarly.zoom : 1,
      camPanU: slotCamEarly && Number.isFinite(slotCamEarly.panU) ? slotCamEarly.panU : 0,
      camPanV: slotCamEarly && Number.isFinite(slotCamEarly.panV) ? slotCamEarly.panV : 0,
      denom: denom,
    };
  };

  window.__CR_orthoAlignDebug = function (mode, rect, viewKey, payload, stOverride) {
    const p = payload || lastPayload;
    const m = window.v3DrawingView;
    if (!p || !rect || !m) return null;
    const useMode = mode || "front";
    const key = viewKey || useMode;
    const metrics = window.__CR_orthoViewMetrics(p, useMode, rect, key);
    if (!metrics) return null;
    const st = stOverride || (p._orthoSlots && p._orthoSlots[key]) || m.orthoDefault(useMode);
    const uv = { minU: metrics.minU, maxU: metrics.maxU, minV: metrics.minV, maxV: metrics.maxV };
    const ppm = metrics.pxPerMmReal;
    const frame = m.orthoFrame(st, p.preview && p.preview.box, rect, ppm, uv);
    const joints = drawingJoints(p);
    let maxJ = null;
    let maxU = -Infinity;
    let minJ = null;
    let minU = Infinity;
    joints.forEach(function (j) {
      if (!j) return;
      const q = projectJoint(j, useMode);
      if (!q) return;
      if (q.u > maxU) { maxU = q.u; maxJ = j; }
      if (q.u < minU) { minU = q.u; minJ = j; }
    });
    if (!maxJ) return null;
    const dimRight = m.orthoPaperFromUv(st, rect, ppm, uv, metrics.maxU, (metrics.minV + metrics.maxV) * 0.5);
    const dimLeft = m.orthoPaperFromUv(st, rect, ppm, uv, metrics.minU, (metrics.minV + metrics.maxV) * 0.5);
    const rackRight = m.orthoPaperFromWorld(frame, rect, maxJ);
    const rackLeft = m.orthoPaperFromWorld(frame, rect, minJ);
    return {
      mode: useMode,
      flipX: !!frame.flipX,
      denom: metrics.denom,
      dimRight: dimRight,
      rackRight: rackRight,
      dimLeft: dimLeft,
      rackLeft: rackLeft,
      errRightX: rackRight.x - dimRight.x,
      errLeftX: rackLeft.x - dimLeft.x,
      errRightY: rackRight.y - dimRight.y,
    };
  };

  window.__CR_hitDimLine = function (mouseX, mouseY, payload) {
    try {
      return findDimLineAtPoint(mouseX, mouseY, payload || lastPayload);
    } catch (eHit) {
      return null;
    }
  };

  window.__CR_beginDimDrag = function (hit, mouseX, mouseY) {
    if (!hit) return;
    draggingDimLine = {
      viewKey: hit.viewKey,
      direction: hit.direction,
      isHorizontal: hit.isHorizontal,
      hitPart: hit.hitPart || "line",
      startX: mouseX,
      startY: mouseY,
      startMm: hit.offsetMm,
      startLabelCrossMm: 0,
      startLabelAlongMm: 0,
      ppmZ: hit.ppmZ || 1,
    };
    const styleKey = getDimLineKey(hit.viewKey, hit.direction);
    if (hit.hitPart === "label" && lastPayload) {
      if (!lastPayload._dimStyles) lastPayload._dimStyles = {};
      const st = lastPayload._dimStyles[styleKey] || {};
      draggingDimLine.startLabelCrossMm = Number(st.labelOffsetCrossMm) || 0;
      draggingDimLine.startLabelAlongMm = Number(st.labelOffsetAlongMm) || 0;
    }
    dimActiveKey = styleKey;
    if (window.v3DrawingDimInspector && typeof window.v3DrawingDimInspector.show === "function") {
      window.v3DrawingDimInspector.show({
        viewKey: hit.viewKey,
        direction: hit.direction,
        directionLabel: hit.direction === "width" ? "W" : hit.direction === "depth" ? "D" : "H",
        isHorizontal: hit.isHorizontal,
        valueText: "—",
      });
    }
  };

  window.__CR_moveDimDrag = function (mouseX, mouseY) {
    if (!draggingDimLine || !lastPayload) return false;
    const key = getDimLineKey(draggingDimLine.viewKey, draggingDimLine.direction);
    const ppmZ = draggingDimLine.ppmZ || 1;
    const deltaX = mouseX - draggingDimLine.startX;
    const deltaY = mouseY - draggingDimLine.startY;
    if (draggingDimLine.hitPart === "label") {
      if (!lastPayload._dimStyles) lastPayload._dimStyles = {};
      if (!lastPayload._dimStyles[key]) {
        lastPayload._dimStyles[key] = window.v3DrawingDimStyle
          ? window.v3DrawingDimStyle.defaultStyle(draggingDimLine.isHorizontal)
          : {};
      }
      const st = lastPayload._dimStyles[key];
      const paperPpm = PX_PER_MM_PAPER;
      if (draggingDimLine.isHorizontal) {
        st.labelOffsetAlongMm = draggingDimLine.startLabelAlongMm + deltaX / paperPpm;
        st.labelOffsetCrossMm = draggingDimLine.startLabelCrossMm + deltaY / paperPpm;
      } else {
        st.labelOffsetAlongMm = draggingDimLine.startLabelAlongMm + deltaY / paperPpm;
        st.labelOffsetCrossMm = draggingDimLine.startLabelCrossMm + deltaX / paperPpm;
      }
    } else if (draggingDimLine.isHorizontal) {
      dimLineOffsets[key] = { offsetMm: draggingDimLine.startMm + deltaY / ppmZ };
    } else {
      dimLineOffsets[key] = { offsetMm: draggingDimLine.startMm + deltaX / ppmZ };
    }
    persistDimOffsets(lastPayload);
    dimActiveKey = key;
    renderAll(lastPayload);
    return true;
  };

  window.__CR_endDimDrag = function () {
    const was = !!draggingDimLine;
    draggingDimLine = null;
    dimActiveKey = null;
    if (lastPayload) persistDimOffsets(lastPayload);
    if (window.v3DrawingSheet && typeof window.v3DrawingSheet.persistDocument === "function") {
      window.v3DrawingSheet.persistDocument();
    }
    if (was && lastPayload) renderAll(lastPayload);
    return was;
  };

  window.__CR_hoverDimLine = function (mouseX, mouseY, payload) {
    let hit = null;
    try {
      hit = findDimLineAtPoint(mouseX, mouseY, payload || lastPayload);
    } catch (eHover) {
      hit = null;
    }
    const nextHover = hit ? getDimLineKey(hit.viewKey, hit.direction) : null;
    if (nextHover !== dimHoverKey) {
      dimHoverKey = nextHover;
      if (lastPayload) renderAll(lastPayload);
    }
    return hit;
  };

  window.__CR_pageCanvasPoint = function (clientX, clientY) {
    const page = document.querySelector(".draw-page.is-current") || cv;
    if (!page) return { x: 0, y: 0 };
    const br = page.getBoundingClientRect();
    const scaleX = (page.width && br.width) ? (page.width / (window.devicePixelRatio || 1)) / br.width : 1;
    const cssW = page.clientWidth || br.width;
    const cssH = page.clientHeight || br.height;
    return {
      x: (clientX - br.left) * (cssW / Math.max(1, br.width)),
      y: (clientY - br.top) * (cssH / Math.max(1, br.height)),
    };
  };

  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: "CUBERACK_DRAWING_READY" }, "*");
      if (!lastPayload && !waitTimer) setStatus("ready (notified opener)");
    } else {
      if (!lastPayload && !waitTimer) setStatus("ready (no opener)");
    }
  } catch (e) {
    setStatus("ready (opener notify failed)");
  }
})();
