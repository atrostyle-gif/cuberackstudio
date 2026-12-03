// =========================================================
// 図面共通計算（Nodeテスト可 / ブラウザでも使用）
// - 設計寸法は 0.1mm 表示。見積の整数丸めは使わない
// =========================================================
(function (root) {
  const PAPER_MM = {
    A4: { w: 297, h: 210 },
    A3: { w: 420, h: 297 },
  };
  const PX_PER_MM = 96 / 25.4;

  function formatDesignMm(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return "—";
    const t = Math.round(n * 10) / 10;
    if (Math.abs(t - Math.round(t)) < 0.049) return String(Math.round(t));
    return t.toFixed(1);
  }

  function paperMm(size, orient) {
    const key = size === "A3" ? "A3" : "A4";
    const base = PAPER_MM[key];
    const landscape = orient !== "portrait";
    return landscape
      ? { w: base.w, h: base.h, landscape: true }
      : { w: base.h, h: base.w, landscape: false };
  }

  function paperCssPx(size, orient) {
    const mm = paperMm(size, orient);
    return {
      w: Math.round(mm.w * PX_PER_MM),
      h: Math.round(mm.h * PX_PER_MM),
      mm: mm,
    };
  }

  function uniqueSorted(vals, eps) {
    const e = typeof eps === "number" ? eps : 0.4;
    const nums = (vals || [])
      .map(Number)
      .filter(function (n) { return Number.isFinite(n); })
      .sort(function (a, b) { return a - b; });
    const out = [];
    nums.forEach(function (v) {
      if (!out.length || Math.abs(out[out.length - 1] - v) > e) out.push(v);
    });
    return out;
  }

  function baySpans(coords) {
    const c = coords || [];
    const out = [];
    for (let i = 1; i < c.length; i += 1) out.push(c[i] - c[i - 1]);
    return out;
  }

  function summarizeSpans(spans) {
    const list = Array.isArray(spans) ? spans.filter(function (n) { return Number.isFinite(n); }) : [];
    if (!list.length) return "—";
    const first = list[0];
    const same = list.every(function (s) { return Math.abs(s - first) < 0.15; });
    if (same) return formatDesignMm(first) + " mm × " + list.length;
    return list.map(formatDesignMm).join(" / ") + " mm";
  }

  function bomRowsPerPage(paper) {
    return paper === "A3" ? 28 : 20;
  }

  function planSheetPages(bomCount, showBom) {
    const pages = ["iso"];
    const n = Number(bomCount) || 0;
    if (showBom !== false && n > 0) {
      const per = 20;
      const chunks = Math.max(1, Math.ceil(n / per));
      for (let i = 0; i < chunks; i += 1) pages.push("bom:" + i);
    }
    return pages;
  }

  function designAxes(joints) {
    const list = Array.isArray(joints) ? joints.filter(Boolean) : [];
    return {
      xs: uniqueSorted(list.map(function (j) { return j.x; })),
      ys: uniqueSorted(list.map(function (j) { return j.y; })),
      zs: uniqueSorted(list.map(function (j) { return j.z; })),
    };
  }

  function mergeBom(modelRows, estimateRows) {
    const out = [];
    const seen = {};
    (modelRows || []).forEach(function (row) {
      if (!row || !row.qty) return;
      const key = String(row.key || row.kind + "|" + row.lengthMm + "|" + row.material);
      seen[key] = true;
      if (row.kind) seen[String(row.kind).toLowerCase()] = true;
      out.push(row);
    });
    (estimateRows || []).forEach(function (row) {
      if (!row || !row.qty) return;
      const key = String(row.key || "");
      const kind = String(row.kind || "");
      if (seen[key]) return;
      if (/^beam/i.test(key) || /^pole/i.test(key) || key === "jointBall" || key === "leg") return;
      if (kind === "Beam" || kind === "Pole" || kind === "JointBall" || kind === "Leg") return;
      out.push(row);
    });
    return out;
  }

  function matLabel(code) {
    const c = String(code || "IRON").toUpperCase();
    if (c === "IRON") return "Iron";
    if (c === "SUS") return "SUS";
    if (c === "BS" || c === "BR") return "Brass";
    if (c === "AL") return "AL";
    return String(code || "—");
  }

  // 完成ラック外々（製品実寸）。見積・図面で共通。
  // 水平: Σ(実効長) + (N+1)×JointBall + 2×SideCap
  const JOINT_BALL_MM = 18.3;
  const SIDE_CAP_MM = 2.1;
  // 標準LEG底・LevelingFoot の正式外径 φ25（描画定数と一致。推測値ではない）
  const FOOT_OD_MM = 25;
  const FRAME_HALF_MM = JOINT_BALL_MM / 2 + SIDE_CAP_MM;

  function chainOuterMm(effectiveLengths) {
    const lens = (effectiveLengths || []).map(Number).filter(function (n) {
      return Number.isFinite(n) && n > 0;
    });
    if (!lens.length) return null;
    const sum = lens.reduce(function (s, v) { return s + v; }, 0);
    return sum + (lens.length + 1) * JOINT_BALL_MM + 2 * SIDE_CAP_MM;
  }

  function footRadiusMm() {
    const g = (typeof window !== "undefined") ? window : root;
    if (g && g.v3LevelingFoot && Number(g.v3LevelingFoot.OD_MM) > 0) {
      return Number(g.v3LevelingFoot.OD_MM) / 2;
    }
    if (g && Number(g.LEG_BASE_R) > 0) return Number(g.LEG_BASE_R);
    return FOOT_OD_MM / 2;
  }

  function legJointIndex(leg, joints) {
    const g = (typeof window !== "undefined") ? window : root;
    if (g && typeof g.resolveLegJointIndex === "function") {
      const idx = g.resolveLegJointIndex(leg);
      if (Number.isFinite(idx)) return idx;
    }
    if (leg && Number.isFinite(leg.jointIndex)) return leg.jointIndex;
    if (leg && leg.jointId != null && Array.isArray(joints)) {
      for (let i = 0; i < joints.length; i++) {
        if (joints[i] && joints[i].id === leg.jointId) return i;
      }
    }
    return -1;
  }

  /**
   * 軸端の半外寸。フレーム公式半幅 (JB/2+SC) と、端JB上の脚 φ25 の大きい方。
   * Pushrod パッドは公式外径が未確定のため外寸に入れない。
   */
  function endHalfExtentMm(joints, legs, axis, atMin) {
    const js = Array.isArray(joints) ? joints : [];
    const list = Array.isArray(legs) ? legs : [];
    let extreme = atMin ? Infinity : -Infinity;
    js.forEach(function (j) {
      if (!j) return;
      const v = axis === "z" ? Number(j.z) : Number(j.x);
      if (!Number.isFinite(v)) return;
      if (atMin) extreme = Math.min(extreme, v);
      else extreme = Math.max(extreme, v);
    });
    if (!Number.isFinite(extreme)) return FRAME_HALF_MM;
    const tol = 0.05;
    let hasFoot = false;
    for (let i = 0; i < list.length; i++) {
      const lg = list[i];
      if (!lg) continue;
      const idx = legJointIndex(lg, js);
      const j = idx >= 0 ? js[idx] : null;
      if (!j) continue;
      const v = axis === "z" ? Number(j.z) : Number(j.x);
      if (!Number.isFinite(v)) continue;
      if (Math.abs(v - extreme) <= tol) {
        hasFoot = true;
        break;
      }
    }
    if (!hasFoot) return FRAME_HALF_MM;
    return Math.max(FRAME_HALF_MM, footRadiusMm());
  }

  function planOuterMm(spanCenters, joints, legs, axis) {
    const span = Number(spanCenters);
    const safeSpan = Number.isFinite(span) && span > 0 ? span : 0;
    const halfL = endHalfExtentMm(joints, legs, axis, true);
    const halfR = endHalfExtentMm(joints, legs, axis, false);
    return safeSpan + halfL + halfR;
  }

  function longestChain(joints, items, axis, valueOf) {
    const list = Array.isArray(items) ? items : [];
    const js = Array.isArray(joints) ? joints : [];
    const tol = 5;
    const groups = {};
    list.forEach(function (item) {
      if (!item) return;
      const ja = js[item.a];
      const jb = js[item.b];
      if (!ja || !jb) return;
      const dx = Math.abs(jb.x - ja.x);
      const dy = Math.abs(jb.y - ja.y);
      const dz = Math.abs(jb.z - ja.z);
      let along = 0;
      if (axis === "x") along = dx;
      else if (axis === "z") along = dz;
      else along = dy;
      if (along <= 0) return;
      if (axis === "x" && !(dx > dy * 0.5 && dx > dz * 0.5)) return;
      if (axis === "z" && !(dz > dx * 0.5 && dy < 5)) return;
      if (axis === "y" && !(dy > dx * 0.5 && dy > dz * 0.5)) return;
      let key;
      if (axis === "x") {
        key = Math.round(((ja.y + jb.y) / 2) / tol) * tol + "_" + Math.round(((ja.z + jb.z) / 2) / tol) * tol;
      } else if (axis === "z") {
        key = Math.round(((ja.x + jb.x) / 2) / tol) * tol + "_" + Math.round(((ja.y + jb.y) / 2) / tol) * tol;
      } else {
        key = Math.round(((ja.x + jb.x) / 2) / tol) * tol + "_" + Math.round(((ja.z + jb.z) / 2) / tol) * tol;
      }
      if (!groups[key]) groups[key] = [];
      const val = valueOf ? valueOf(item) : Number(item.lengthMm);
      if (Number.isFinite(val) && val > 0) groups[key].push(val);
    });
    let best = [];
    let bestSum = 0;
    Object.keys(groups).forEach(function (k) {
      const arr = groups[k];
      const sum = arr.reduce(function (s, v) { return s + v; }, 0);
      if (sum > bestSum) {
        bestSum = sum;
        best = arr;
      }
    });
    return best;
  }

  function computeRackOverall(payload, hooks) {
    const p = payload || {};
    const h = hooks || {};
    const joints = p.joints || [];
    const beamEff = function (item) {
      if (typeof h.beamEffective === "function") return h.beamEffective(item);
      return Number(item && item.lengthMm) || 0;
    };
    const poleNom = function (item) {
      if (typeof h.poleNominal === "function") return h.poleNominal(item);
      return Number(item && (item.colorLengthMm || item.lengthMm)) || 0;
    };
    const legs = Array.isArray(p.legs) ? p.legs : [];
    const hasLeg = (typeof h.hasLeg === "boolean") ? h.hasLeg : legs.length > 0;
    const xEff = longestChain(joints, p.beams, "x", beamEff);
    const zEff = longestChain(joints, p.beams, "z", beamEff);
    const yNom = longestChain(joints, p.poles, "y", poleNom);
    const axes = designAxes(joints);
    const spanX = axes.xs.length ? axes.xs[axes.xs.length - 1] - axes.xs[0] : 0;
    const spanY = axes.ys.length ? axes.ys[axes.ys.length - 1] - axes.ys[0] : 0;
    const spanZ = axes.zs.length ? axes.zs[axes.zs.length - 1] - axes.zs[0] : 0;
    let W = chainOuterMm(xEff);
    let D = chainOuterMm(zEff);
    // チェーン無し（単独JB・BEAM無し軸）: 芯々0でも JB/2+SC と脚 φ25 の大きい方で外寸を組む。
    // チェーンあり: 公式外寸に、端脚がフレーム半幅を超える突出分だけを加算（CAD span は混ぜない）。
    if (W == null && joints.length) {
      W = planOuterMm(spanX, joints, legs, "x");
    } else if (W != null && joints.length) {
      W += Math.max(0, endHalfExtentMm(joints, legs, "x", true) - FRAME_HALF_MM)
        + Math.max(0, endHalfExtentMm(joints, legs, "x", false) - FRAME_HALF_MM);
    }
    if (D == null && joints.length) {
      D = planOuterMm(spanZ, joints, legs, "z");
    } else if (D != null && joints.length) {
      D += Math.max(0, endHalfExtentMm(joints, legs, "z", true) - FRAME_HALF_MM)
        + Math.max(0, endHalfExtentMm(joints, legs, "z", false) - FRAME_HALF_MM);
    }
    let H = null;
    let Htext = null;
    const g = (typeof window !== "undefined") ? window : root;
    const hasPushrod = joints.some(function (j) {
      const t = j && String(j.pushrodType || "").toUpperCase();
      return t === "S" || t === "L";
    });
    if (g && g.v3Pushrod && typeof g.v3Pushrod.overallOuterHeight === "function") {
      const rodH = g.v3Pushrod.overallOuterHeight();
      if (rodH && Number.isFinite(rodH.min) && Number.isFinite(rodH.max)) {
        if (Math.abs(rodH.max - rodH.min) <= 0.05) H = rodH.min;
        else Htext = rodH.text;
      }
    }
    if (H == null && Htext == null && hasPushrod && p.overall && p.overall.Htext) {
      Htext = p.overall.Htext;
    }
    if (H == null && Htext == null && g && typeof g.summarizeRackProductHeightMm === "function"
        && typeof g.collectVerticalPoleSkuColumns === "function") {
      const sum = g.summarizeRackProductHeightMm(
        g.collectVerticalPoleSkuColumns(joints, p.poles),
        hasLeg,
        true
      );
      if (sum && sum.unique && Number.isFinite(sum.value)) {
        H = sum.value;
      } else if (sum && !sum.unique && sum.text) {
        Htext = sum.text;
      }
    }
    if (H == null && Htext == null) {
      if (yNom.length && typeof h.poleOuter === "function") {
        H = h.poleOuter(yNom);
        if (hasLeg === false && typeof h.legMm === "number") H -= h.legMm;
      } else if (g && typeof g.calcFrameOuterHeightMm === "function" && spanY >= 0 && joints.length) {
        H = g.calcFrameOuterHeightMm(spanY, hasLeg, true);
        if (hasLeg && g.v3LevelingFoot && typeof g.getRackFootExtensionMaxMm === "function") {
          const ext = Number(g.getRackFootExtensionMaxMm()) || 0;
          if (ext > 0) H += ext;
        }
      } else if (spanY) {
        H = spanY;
      }
    }
    return { W: W, D: D, H: H, Htext: Htext };
  }

  function finiteNum(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function dimKindOfMode(mode) {
    if (mode === "left" || mode === "right" || mode === "side") return "side";
    if (mode === "top" || mode === "bottom") return "top";
    return "front";
  }

  // 平面図（上面・下面）の W/D 用紙端。下面は v=−z のため z1 が紙面上側になり、
  // 「南辺=z1」固定だと D の一端が W の y と重なり一点に縮退する。
  // 用紙下側（canvas y が大きい z 辺）を W、用紙右側の x 辺を D にする。投影軸は変えない。
  function planDimPaperAnchors(datums, toXY) {
    const d = datums || {};
    const yRef = Number.isFinite(d.y0) ? d.y0 : 0;
    function xy(x, z) {
      if (typeof toXY !== "function") return { x: 0, y: 0 };
      const p = toXY(x, yRef, z);
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return { x: 0, y: 0 };
      return { x: p.x, y: p.y };
    }
    const p00 = xy(d.x0, d.z0);
    const p10 = xy(d.x1, d.z0);
    const p01 = xy(d.x0, d.z1);
    const p11 = xy(d.x1, d.z1);
    const yZ0 = (p00.y + p10.y) * 0.5;
    const yZ1 = (p01.y + p11.y) * 0.5;
    const southIsZ1 = yZ1 >= yZ0;
    const southA = southIsZ1 ? p01 : p00;
    const southB = southIsZ1 ? p11 : p10;
    const wL = southA.x <= southB.x ? southA : southB;
    const wR = southA.x <= southB.x ? southB : southA;
    const southAtX1 = southIsZ1 ? p11 : p10;
    const southAtX0 = southIsZ1 ? p01 : p00;
    const rightX = Math.abs(wR.x - southAtX1.x) <= Math.abs(wR.x - southAtX0.x) ? d.x1 : d.x0;
    const e0 = xy(rightX, d.z0);
    const e1 = xy(rightX, d.z1);
    const dTop = e0.y <= e1.y ? e0 : e1;
    const dBot = e0.y <= e1.y ? e1 : e0;
    return {
      pL: wL,
      pR: wR,
      pT: dTop,
      pB: { x: (wL.x + wR.x) * 0.5, y: wL.y },
      pDTop: dTop,
      pDBottom: dBot,
      southZ: southIsZ1 ? d.z1 : d.z0,
      rightX: rightX,
    };
  }

  function overallDatums(payload, hooks) {
    const p = payload || {};
    const h = hooks || {};
    const prev = (p.overallDatums && typeof p.overallDatums === "object") ? p.overallDatums : {};
    const joints = (Array.isArray(p.worldJoints) && p.worldJoints.length) ? p.worldJoints : (p.joints || []);
    const legs = Array.isArray(p.legs) ? p.legs : [];
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    joints.forEach(function (j) {
      if (!j) return;
      if (typeof j.x === "number") {
        minX = Math.min(minX, j.x);
        maxX = Math.max(maxX, j.x);
      }
      if (typeof j.y === "number") {
        minY = Math.min(minY, j.y);
        maxY = Math.max(maxY, j.y);
      }
      if (typeof j.z === "number") {
        minZ = Math.min(minZ, j.z);
        maxZ = Math.max(maxZ, j.z);
      }
    });
    const hasJoints = isFinite(minX) && isFinite(maxX);
    const ov = p.overall || {};
    const midX = hasJoints ? (minX + maxX) * 0.5 : 0;
    const midZ = hasJoints ? (minZ + maxZ) * 0.5 : 0;
    const halfL = endHalfExtentMm(joints, legs, "x", true);
    const halfR = endHalfExtentMm(joints, legs, "x", false);
    const halfF = endHalfExtentMm(joints, legs, "z", true);
    const halfB = endHalfExtentMm(joints, legs, "z", false);
    let x0 = finiteNum(prev.x0);
    let x1 = finiteNum(prev.x1);
    let z0 = finiteNum(prev.z0);
    let z1 = finiteNum(prev.z1);
    const ovW = finiteNum(ov.W);
    const ovD = finiteNum(ov.D);
    // W/D=0 は未計算扱い（単独JBの旧不具合を寸法線に残さない）
    if (x0 == null && hasJoints && ovW != null && ovW > 0) x0 = midX - ovW / 2;
    if (x1 == null && hasJoints && ovW != null && ovW > 0) x1 = midX + ovW / 2;
    if (z0 == null && hasJoints && ovD != null && ovD > 0) z0 = midZ - ovD / 2;
    if (z1 == null && hasJoints && ovD != null && ovD > 0) z1 = midZ + ovD / 2;
    if (x0 == null && hasJoints) x0 = minX - halfL;
    if (x1 == null && hasJoints) x1 = maxX + halfR;
    if (z0 == null && hasJoints) z0 = minZ - halfF;
    if (z1 == null && hasJoints) z1 = maxZ + halfB;
    const g = (typeof window !== "undefined") ? window : root;
    const jbHalfY = (g && typeof g.getVerticalJbHalfMm === "function")
      ? Number(g.getVerticalJbHalfMm())
      : 9.1;
    const hasLegs = legs.length > 0;
    let bottomAdd = (Number.isFinite(jbHalfY) && jbHalfY > 0) ? jbHalfY : 9.1; // 脚なし: JB下端
    if (hasLegs) {
      bottomAdd = 22; // 標準接地面。実脚の最大接触で上書き
      if (g && typeof g.getFloorToBottomJbCenterMm === "function") {
        const n = Number(g.getFloorToBottomJbCenterMm());
        if (Number.isFinite(n) && n > 0) bottomAdd = n;
      }
      // payload.legs から最大接地を取る（window.legs 汚染を避ける）
      if (g && g.v3LevelingFoot && typeof g.v3LevelingFoot.contactFromJbCenterMm === "function") {
        let maxC = bottomAdd;
        for (let i = 0; i < legs.length; i++) {
          const c = Number(g.v3LevelingFoot.contactFromJbCenterMm(legs[i]));
          if (Number.isFinite(c) && c > maxC) maxC = c;
        }
        bottomAdd = maxC;
      } else if (g && typeof g.getRackMaxFootContactMm === "function") {
        const n = Number(g.getRackMaxFootContactMm());
        if (Number.isFinite(n) && n > bottomAdd) bottomAdd = n;
      }
    }
    const TOP_ADD = ((Number.isFinite(jbHalfY) && jbHalfY > 0) ? jbHalfY : 9.1)
      + (g && typeof g.getTopCapHeightMm === "function" ? Number(g.getTopCapHeightMm()) : 2.2);
    let y0 = finiteNum(h.y0);
    if (y0 == null) y0 = finiteNum(prev.y0);
    if (y0 == null && isFinite(minY)) y0 = minY - bottomAdd;
    let y1 = finiteNum(h.y1);
    if (y1 == null) y1 = finiteNum(prev.y1);
    if (y1 == null && isFinite(maxY)) y1 = maxY + TOP_ADD;
    let y1Max = finiteNum(h.y1Max);
    if (y1Max == null) y1Max = finiteNum(prev.y1Max);
    if (y1Max == null) y1Max = y1;
    const cx = finiteNum(prev.cx) != null ? prev.cx : (hasJoints ? (minX + maxX) * 0.5 : 0);
    const cz = finiteNum(prev.cz) != null ? prev.cz : (hasJoints ? (minZ + maxZ) * 0.5 : 0);
    const cy = finiteNum(prev.cy) != null ? prev.cy : ((y0 + y1) * 0.5);
    return {
      x0: x0,
      x1: x1,
      z0: z0,
      z1: z1,
      y0: y0,
      y1: y1,
      y1Max: y1Max,
      cx: cx,
      cy: cy,
      cz: cz,
      minX: hasJoints ? minX : null,
      maxX: hasJoints ? maxX : null,
      minZ: hasJoints ? minZ : null,
      maxZ: hasJoints ? maxZ : null,
    };
  }

  function compareOrthoDimAnchors(payload, mode, projectUv) {
    const d = overallDatums(payload);
    const kind = dimKindOfMode(mode);
    const project = typeof projectUv === "function"
      ? projectUv
      : function (x, y, z, m) {
        if (m === "top") return { u: x, v: z };
        if (m === "bottom") return { u: x, v: -z };
        if (m === "front") return { u: x, v: -y };
        if (m === "back") return { u: -x, v: -y };
        if (m === "left") return { u: -z, v: -y };
        return { u: z, v: -y };
      };
    function uv(x, y, z) {
      return project(x, y, z, mode);
    }
    const rows = [];
    function row(name, a, b, world, axis) {
      const span = axis === "v" ? Math.abs(b.v - a.v) : Math.abs(b.u - a.u);
      rows.push({
        name: name,
        axis: axis,
        a: a,
        b: b,
        world: Math.abs(world),
        uv: span,
        delta: Math.abs(span - Math.abs(world)),
      });
    }
    if (kind === "top") {
      row("W", uv(d.x0, d.y0, d.z1), uv(d.x1, d.y0, d.z1), d.x1 - d.x0, "u");
      row("D", uv(d.x1, d.y0, d.z0), uv(d.x1, d.y0, d.z1), d.z1 - d.z0, "v");
    } else if (kind === "front") {
      row("W", uv(d.x0, d.y0, d.cz), uv(d.x1, d.y0, d.cz), d.x1 - d.x0, "u");
      row("Hmin", uv(d.x1, d.y1, d.cz), uv(d.x1, d.y0, d.cz), d.y1 - d.y0, "v");
      if (Math.abs((d.y1Max || d.y1) - d.y1) > 0.05) {
        row("Hmax", uv(d.x1, d.y1Max, d.cz), uv(d.x1, d.y0, d.cz), d.y1Max - d.y0, "v");
      }
    } else {
      row("D", uv(d.cx, d.y0, d.z0), uv(d.cx, d.y0, d.z1), d.z1 - d.z0, "u");
      row("Hmin", uv(d.cx, d.y1, d.z1), uv(d.cx, d.y0, d.z1), d.y1 - d.y0, "v");
      if (Math.abs((d.y1Max || d.y1) - d.y1) > 0.05) {
        row("Hmax", uv(d.cx, d.y1Max, d.z1), uv(d.cx, d.y0, d.z1), d.y1Max - d.y0, "v");
      }
    }
    return {
      mode: mode,
      kind: kind,
      datums: d,
      rows: rows,
      ok: rows.every(function (r) { return r.delta < 1e-6; }),
    };
  }

  const api = {
    PX_PER_MM,
    JOINT_BALL_MM,
    SIDE_CAP_MM,
    formatDesignMm,
    paperMm,
    paperCssPx,
    uniqueSorted,
    baySpans,
    summarizeSpans,
    bomRowsPerPage,
    planSheetPages,
    designAxes,
    mergeBom,
    matLabel,
    chainOuterMm,
    longestChain,
    footRadiusMm,
    endHalfExtentMm,
    planOuterMm,
    FRAME_HALF_MM,
    FOOT_OD_MM,
    computeRackOverall,
    overallDatums,
    dimKindOfMode,
    planDimPaperAnchors,
    compareOrthoDimAnchors,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.v3DrawingMath = api;
})(typeof window !== "undefined" ? window : globalThis);
