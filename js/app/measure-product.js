// =========================================================
// 寸法測定の製品実寸
// - CAD 配置座標は使わず、SKU・接続・図面有効長から測定用座標を組む
// - 水平 JB は見積と同じ 18.3、SideCap は装着時のみ 2.1
// - 垂直は既存高さモデル（JB 18.2 / 半高 9.1 / 嵌合 0.2 / LEG 12.9）
// - 一様倍率・実測合わせ係数・CAD 寸法への無警告フォールバックはしない
// =========================================================
(function () {
  "use strict";

  const MEASURE_JB_HORZ = 18.3;
  const MEASURE_SIDECAP = 2.1;
  const PIPE_OD = 13;
  const PIPE_R = PIPE_OD / 2;
  const ALIGN = 0.99;
  const EPS_LEN = 0.51;
  const EPS_COORD = 0.05;
  // 図面有効長は 0.1mm 丸め。理論値 418.35 / JB 18.35 では 400+400 と 800 が閉合する。
  // テーブル化後は 873.2 vs 873.4（残差 0.2mm）。平均せず全域木座標を採用する。
  // 0.5mm（POLE800 vs 400+400）はテーブル丸めを超えるため未確定のままにする。
  const LOOP_TABLE_EPS_MM = 0.2;
  const CAD_SEP = 2;
  const DEFAULT_BEAM_PRESETS = [25, 50, 100, 150, 200, 300, 400, 500, 600, 800];

  function joints() { return window.joints || []; }
  function beams() { return window.beams || []; }
  function poles() { return window.poles || []; }

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  function cadLen(a, b) {
    if (!a || !b) return 0;
    return Math.hypot(num(b.x) - num(a.x), num(b.y) - num(a.y), num(b.z) - num(a.z));
  }

  function cadAlign(a, b) {
    if (!a || !b) return null;
    const dx = num(b.x) - num(a.x);
    const dy = num(b.y) - num(a.y);
    const dz = num(b.z) - num(a.z);
    const len = Math.hypot(dx, dy, dz);
    if (len < EPS_LEN) return null;
    const nx = Math.abs(dx) / len;
    const ny = Math.abs(dy) / len;
    const nz = Math.abs(dz) / len;
    if (nx >= ALIGN) return "x";
    if (ny >= ALIGN) return "y";
    if (nz >= ALIGN) return "z";
    return null;
  }

  function isPreset(len, presets) {
    if (typeof window.isPresetLengthMm === "function") return window.isPresetLengthMm(len, presets);
    const n = Number(len);
    if (!Number.isFinite(n) || n <= 0) return false;
    for (let i = 0; i < presets.length; i++) {
      if (Math.abs(Number(presets[i]) - n) <= 1e-6) return true;
    }
    return false;
  }

  function beamPresets() {
    const list = window.BEAM_LENGTH_OPTIONS;
    return (Array.isArray(list) && list.length) ? list : DEFAULT_BEAM_PRESETS;
  }

  function beamSkuOf(beam, js) {
    if (!beam) return null;
    if (beam.isCustom && Number(beam.customLength) > 0) {
      return { sku: Number(beam.customLength), custom: true };
    }
    const presets = beamPresets();
    const stored = Number(beam.lengthMm);
    if (stored > 0 && isPreset(stored, presets)) return { sku: stored, custom: false };
    const cad = cadLen(js[beam.a], js[beam.b]);
    if (cad > 0 && isPreset(cad, presets)) return { sku: cad, custom: false };
    if (stored > 0) return { sku: stored, custom: !isPreset(stored, presets) };
    if (cad > 0) return { sku: cad, custom: !isPreset(cad, presets) };
    return null;
  }

  function poleSkuOf(pole, js) {
    if (!pole) return null;
    const cad = cadLen(js[pole.a], js[pole.b]);
    if (typeof window.resolvePoleSkuForEstimate === "function") {
      const resolved = window.resolvePoleSkuForEstimate(pole, cad);
      if (resolved && Number(resolved.skuMm) > 0) {
        return { sku: Number(resolved.skuMm), custom: !!resolved.custom };
      }
    }
    const stored = Number(pole.lengthMm);
    if (stored > 0) return { sku: stored, custom: !!pole.isCustom };
    if (cad > 0) return { sku: cad, custom: true };
    return null;
  }

  function beamCenterPitch(sku) {
    if (typeof window.getBeamEffectiveLengthMm !== "function") return 0;
    const leff = Number(window.getBeamEffectiveLengthMm(sku));
    if (!(leff > 0)) return 0;
    return leff + MEASURE_JB_HORZ;
  }

  function poleCenterPitch(sku) {
    const s = Number(sku);
    if (!(s > 0)) return 0;
    if (typeof window.getPoleProductLengthMm !== "function") return 0;
    const prod = Number(window.getPoleProductLengthMm(s));
    const leff = (typeof window.getPoleEffectiveLengthMm === "function")
      ? Number(window.getPoleEffectiveLengthMm(s))
      : prod;
    const jbJc = (typeof window.getVerticalJointThicknessMm === "function")
      ? Number(window.getVerticalJointThicknessMm())
      : 18.0;
    const jbBody = (typeof window.getVerticalJbHeightMm === "function")
      ? Number(window.getVerticalJbHeightMm())
      : 18.2;
    if (prod > 0 && leff > 0 && Math.abs(prod - leff) <= EPS_COORD) {
      return leff + jbJc;
    }
    return s + jbBody;
  }

  function jbYHalf() {
    if (typeof window.getVerticalJbHalfMm === "function") {
      const n = Number(window.getVerticalJbHalfMm());
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 9.1;
  }

  function floorToJbCenter() {
    if (typeof window.getFloorToBottomJbCenterMm === "function") {
      const n = Number(window.getFloorToBottomJbCenterMm());
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 22.0;
  }

  function topCapH() {
    if (typeof window.getTopCapHeightMm === "function") {
      const n = Number(window.getTopCapHeightMm());
      if (Number.isFinite(n) && n >= 0) return n;
    }
    return 2.2;
  }

  function defaultJointHasTopCap(jointIndex) {
    if (typeof jointIndex !== "number" || jointIndex < 0) return false;
    const js = joints();
    const j = js[jointIndex];
    if (!j) return false;
    if (window.v3Pushrod && typeof window.v3Pushrod.typeOf === "function" && window.v3Pushrod.typeOf(j)) {
      return false;
    }
    const ps = poles();
    const eps = 1e-3;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!p || (p.a !== jointIndex && p.b !== jointIndex)) continue;
      const other = p.a === jointIndex ? p.b : p.a;
      const o = js[other];
      if (!o) continue;
      if (Math.abs(num(o.x) - num(j.x)) < eps && Math.abs(num(o.z) - num(j.z)) < eps && num(o.y) > num(j.y) + eps) {
        return false;
      }
    }
    return true;
  }

  function jointHasSideCap(jointIndex, threeAxis, side) {
    if (threeAxis === "y") return false;
    if (typeof jointIndex !== "number" || jointIndex < 0) return false;
    const js = joints();
    const j = js[jointIndex];
    if (!j) return false;
    const wantMin = side === "min";
    const eps = 1e-3;
    const bs = beams();
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (!b || (b.a !== jointIndex && b.b !== jointIndex)) continue;
      const other = b.a === jointIndex ? b.b : b.a;
      const o = js[other];
      if (!o) continue;
      if (cadAlign(j, o) !== threeAxis) continue;
      const delta = num(o[threeAxis]) - num(j[threeAxis]);
      if (wantMin && delta < -eps) return false;
      if (!wantMin && delta > eps) return false;
    }
    return true;
  }

  function ufParent(p, i) {
    while (p[i] !== i) {
      p[i] = p[p[i]];
      i = p[i];
    }
    return i;
  }

  function ufMerge(p, a, b) {
    const ra = ufParent(p, a);
    const rb = ufParent(p, b);
    if (ra !== rb) p[rb] = ra;
  }

  function memberCadAlign(member, js) {
    if (!member) return null;
    return cadAlign(js[member.a], js[member.b]);
  }

  function buildAxisGraph(axis) {
    const js = joints();
    const n = js.length;
    const parent = new Array(n);
    const exists = new Array(n);
    for (let i = 0; i < n; i++) {
      exists[i] = !!js[i];
      parent[i] = i;
    }

    function mergeIfNotAxis(member) {
      if (!member) return;
      const ia = member.a;
      const ib = member.b;
      if (!exists[ia] || !exists[ib]) return;
      const aligned = memberCadAlign(member, js);
      if (aligned && aligned !== axis) ufMerge(parent, ia, ib);
    }

    const bs = beams();
    const ps = poles();
    for (let i = 0; i < bs.length; i++) mergeIfNotAxis(bs[i]);
    if (axis === "y") {
      for (let i = 0; i < ps.length; i++) mergeIfNotAxis(ps[i]);
    } else {
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (!p || !exists[p.a] || !exists[p.b]) continue;
        ufMerge(parent, p.a, p.b);
      }
    }

    const treeEdges = [];
    function addEdge(ia, ib, pitch, sku, kind) {
      if (!(pitch > 0)) return;
      if (!exists[ia] || !exists[ib]) return;
      const ca = ufParent(parent, ia);
      const cb = ufParent(parent, ib);
      if (ca === cb) return;
      const da = num(js[ia][axis]);
      const db = num(js[ib][axis]);
      const sign = db >= da ? 1 : -1;
      const delta = sign * pitch;
      const ja = js[ia];
      const jb = js[ib];
      treeEdges.push({
        ca: ca,
        cb: cb,
        delta: delta,
        sku: Number(sku) || 0,
        kind: kind || "beam",
        ia: Math.min(ia, ib),
        ib: Math.max(ia, ib),
        ax: Math.min(num(ja && ja.x), num(jb && jb.x)),
        ay: Math.min(num(ja && ja.y), num(jb && jb.y)),
        az: Math.min(num(ja && ja.z), num(jb && jb.z)),
      });
    }

    if (axis === "y") {
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (!p) continue;
        const aligned = memberCadAlign(p, js);
        if (aligned && aligned !== "y") continue;
        const sku = poleSkuOf(p, js);
        if (!sku) continue;
        addEdge(p.a, p.b, poleCenterPitch(sku.sku), sku.sku, "pole");
      }
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i];
        if (!b || memberCadAlign(b, js) !== "y") continue;
        const sku = beamSkuOf(b, js);
        if (!sku) continue;
        addEdge(b.a, b.b, beamCenterPitch(sku.sku), sku.sku, "beam");
      }
    } else {
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i];
        if (!b || memberCadAlign(b, js) !== axis) continue;
        const sku = beamSkuOf(b, js);
        if (!sku) continue;
        addEdge(b.a, b.b, beamCenterPitch(sku.sku), sku.sku, "beam");
      }
    }

    treeEdges.sort(function (a, b) {
      if (a.sku !== b.sku) return a.sku - b.sku;
      if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
      if (a.ax !== b.ax) return a.ax - b.ax;
      if (a.az !== b.az) return a.az - b.az;
      if (a.ay !== b.ay) return a.ay - b.ay;
      if (a.ia !== b.ia) return a.ia - b.ia;
      return a.ib - b.ib;
    });
    const clusterCoord = {};
    const treeParent = {};
    function treeRoot(c) {
      if (treeParent[c] == null) treeParent[c] = c;
      return ufParent(treeParent, c);
    }
    function shiftComponent(root, shift) {
      if (!shift) return;
      const keys = Object.keys(clusterCoord);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (treeRoot(k) === root) clusterCoord[k] += shift;
      }
    }
    let graphResidual = 0;
    for (let e = 0; e < treeEdges.length; e++) {
      const edge = treeEdges[e];
      const ca = edge.ca;
      const cb = edge.cb;
      const aKnown = clusterCoord[ca] != null;
      const bKnown = clusterCoord[cb] != null;
      if (!aKnown && !bKnown) {
        clusterCoord[ca] = 0;
        clusterCoord[cb] = edge.delta;
        treeParent[ca] = ca;
        treeParent[cb] = ca;
        continue;
      }
      if (!aKnown) {
        clusterCoord[ca] = clusterCoord[cb] - edge.delta;
        treeParent[treeRoot(ca)] = treeRoot(cb);
        continue;
      }
      if (!bKnown) {
        clusterCoord[cb] = clusterCoord[ca] + edge.delta;
        treeParent[treeRoot(cb)] = treeRoot(ca);
        continue;
      }
      const ra = treeRoot(ca);
      const rb = treeRoot(cb);
      if (ra !== rb) {
        shiftComponent(rb, clusterCoord[ca] + edge.delta - clusterCoord[cb]);
        treeParent[treeRoot(cb)] = treeRoot(ca);
        continue;
      }
      const diff = Math.abs(clusterCoord[cb] - (clusterCoord[ca] + edge.delta));
      if (diff > graphResidual) graphResidual = diff;
    }

    const coord = new Array(n).fill(null);
    const err = new Array(n).fill(null);
    const comp = new Array(n).fill(-1);
    let compSeq = 0;
    const seenComp = {};
    const conflict = graphResidual > LOOP_TABLE_EPS_MM + 1e-9;
    for (let start = 0; start < n; start++) {
      if (!exists[start]) continue;
      const cl = ufParent(parent, start);
      if (clusterCoord[cl] == null) clusterCoord[cl] = 0;
      if (treeParent[cl] == null) treeParent[cl] = cl;
    }
    for (let start = 0; start < n; start++) {
      if (!exists[start]) continue;
      const cl = ufParent(parent, start);
      const tid = treeRoot(cl);
      if (seenComp[tid] != null) continue;
      const cid = compSeq++;
      seenComp[tid] = cid;
      for (let i = 0; i < n; i++) {
        if (!exists[i]) continue;
        const icl = ufParent(parent, i);
        if (treeRoot(icl) !== tid) continue;
        coord[i] = clusterCoord[icl] != null ? clusterCoord[icl] : 0;
        comp[i] = cid;
        if (conflict) err[i] = "conflict";
      }
    }

    return { coord: coord, err: err, parent: parent, comp: comp, residual: graphResidual || 0 };
  }

  let graphCache = null;
  let graphSig = "";
  let pinMem = {};

  function worldSig() {
    const js = joints();
    const bs = beams();
    const ps = poles();
    let s = js.length + "," + bs.length + "," + ps.length;
    for (let i = 0; i < js.length; i++) {
      const j = js[i];
      if (!j) {
        s += "|.";
        continue;
      }
      s += "|" + num(j.x) + "," + num(j.y) + "," + num(j.z);
    }
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (!b) continue;
      s += "|b" + b.a + "-" + b.b + ":" + (b.lengthMm || "") + ":" + (b.customLength || "") + ":" + (b.isCustom ? 1 : 0);
    }
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!p) continue;
      s += "|p" + p.a + "-" + p.b + ":" + (p.lengthMm || "") + ":" + (p.customLength || "") + ":" + (p.isCustom ? 1 : 0);
    }
    return s;
  }

  function graphs() {
    const sig = worldSig();
    if (graphCache && graphSig === sig) return graphCache;
    graphSig = sig;
    graphCache = {
      x: buildAxisGraph("x"),
      y: buildAxisGraph("y"),
      z: buildAxisGraph("z"),
      _draw: null,
      _worlds: null,
    };
    return graphCache;
  }

  function invalidateGraph() {
    graphCache = null;
    graphSig = "";
  }

  function memberJointIndices(live) {
    if (!live) return [];
    if (live.kind === "joint" || live.kind === "pushrod") {
      return Number.isFinite(live.index) ? [live.index] : [];
    }
    if (live.kind === "beam" || live.kind === "pole") {
      const d = live.data;
      if (d && Number.isFinite(d.a) && Number.isFinite(d.b)) return [d.a, d.b];
      return [];
    }
    if (live.kind === "leg") {
      if (Number.isFinite(live.jointIndex) && live.jointIndex >= 0) return [live.jointIndex];
      const d = live.data;
      if (d && Number.isFinite(d.jointIndex) && d.jointIndex >= 0) return [d.jointIndex];
      if (Number.isFinite(live.index) && window.legs && window.legs[live.index]) {
        const lg = window.legs[live.index];
        const ji = typeof window.resolveLegJointIndex === "function"
          ? window.resolveLegJointIndex(lg)
          : lg.jointIndex;
        if (Number.isFinite(ji) && ji >= 0) return [ji];
      }
      return [];
    }
    return [];
  }

  function liveCadAlign(live) {
    if (!live) return null;
    if (live.kind === "beam" || live.kind === "pole") {
      if (live.a && live.b) return cadAlign(live.a, live.b);
      const d = live.data;
      const js = joints();
      if (d) return cadAlign(js[d.a], js[d.b]);
    }
    return null;
  }

  function fail(reason) {
    return { ok: false, reason: reason || "製品実寸を確定できません" };
  }

  function readJoint(axis, jointIndex) {
    const g = graphs()[axis];
    if (!g) return fail("製品実寸グラフがありません");
    if (!Number.isFinite(jointIndex) || jointIndex < 0) return fail("部材の接続位置が取れません");
    if (g.err[jointIndex] === "conflict") return fail("複数の接続経路で製品実寸が一致しません");
    const c = g.coord[jointIndex];
    if (c == null || !Number.isFinite(c)) return fail("部材が製品実寸の経路でつながっていません");
    return { ok: true, value: c, comp: g.comp[jointIndex] };
  }

  function pairPath(liveA, liveB, axis) {
    const aIdx = memberJointIndices(liveA);
    const bIdx = memberJointIndices(liveB);
    if (!aIdx.length || !bIdx.length) return fail("部材の接続位置が取れません");
    const ra = readJoint(axis, aIdx[0]);
    if (!ra.ok) return ra;
    const rb = readJoint(axis, bIdx[0]);
    if (!rb.ok) return rb;
    if (ra.comp !== rb.comp) {
      const allowSplitY = axis === "y" && (
        (liveA && liveA.kind === "pushrod") || (liveB && liveB.kind === "pushrod")
      );
      if (!allowSplitY) return fail("部材が製品実寸の経路でつながっていません");
    }
    for (let i = 0; i < aIdx.length; i++) {
      const r = readJoint(axis, aIdx[i]);
      if (!r.ok) return r;
    }
    for (let i = 0; i < bIdx.length; i++) {
      const r = readJoint(axis, bIdx[i]);
      if (!r.ok) return r;
    }
    return { ok: true };
  }

  function worldAxisValue(index, axis) {
    const w = getJointWorld(index);
    if (w && Number.isFinite(w[axis])) {
      return { ok: true, value: Number(w[axis]) };
    }
    return readJoint(axis, index);
  }

  function memberCenters(live, axis) {
    const idxs = memberJointIndices(live);
    if (!idxs.length) return fail("部材の接続位置が取れません");
    const vals = [];
    for (let i = 0; i < idxs.length; i++) {
      const r = worldAxisValue(idxs[i], axis);
      if (!r.ok) return r;
      vals.push(r.value);
    }
    const aligned = liveCadAlign(live);
    if (aligned === axis && vals.length === 2) {
      return {
        ok: true,
        value: (vals[0] + vals[1]) / 2,
        min: Math.min(vals[0], vals[1]),
        max: Math.max(vals[0], vals[1]),
        span: true,
        joints: idxs,
      };
    }
    if (vals.length === 2 && Math.abs(vals[0] - vals[1]) > EPS_COORD) {
      return fail("複数の接続経路で製品実寸が一致しません");
    }
    return { ok: true, value: vals[0], min: vals[0], max: vals[0], span: false, joints: idxs };
  }

  function hasTopCapFn(opts) {
    if (opts && typeof opts.jointHasTopCap === "function") return opts.jointHasTopCap;
    return defaultJointHasTopCap;
  }

  function pushrodTypeOf(live) {
    if (!live) return null;
    if (live.pushrodType) {
      return window.v3Pushrod && typeof window.v3Pushrod.typeOf === "function"
        ? window.v3Pushrod.typeOf(live.pushrodType)
        : live.pushrodType;
    }
    const j = live.data || (Number.isFinite(live.index) ? joints()[live.index] : null);
    if (!j || !window.v3Pushrod || typeof window.v3Pushrod.typeOf !== "function") return null;
    return window.v3Pushrod.typeOf(j);
  }

  function pushrodPadExtent(live, axis, ctr) {
    if (axis !== "y") return fail("Pushrodの寸法はパッド上端の高さ方向のみ対応します");
    const t = pushrodTypeOf(live);
    if (!t || !window.v3Pushrod || typeof window.v3Pushrod.rangeOf !== "function") {
      return fail("Pushrodの寸法を取得できません");
    }
    const range = window.v3Pushrod.rangeOf(t);
    if (!range || !Number.isFinite(range.min) || !Number.isFinite(range.max)) {
      return fail("Pushrodの寸法を取得できません");
    }
    const topDatum = ctr.value - jbYHalf();
    const padMin = topDatum + range.min;
    const padMax = topDatum + range.max;
    return {
      ok: true,
      min: padMin,
      max: padMin,
      padMin: padMin,
      padMax: padMax,
      ranging: true,
      center: (padMin + padMax) / 2,
      pushrodType: t,
    };
  }

  function extentStates(e) {
    if (!e || !e.ok) return [];
    if (e.ranging && Number.isFinite(e.padMin) && Number.isFinite(e.padMax)) {
      return [
        { min: e.padMin, max: e.padMin },
        { min: e.padMax, max: e.padMax },
      ];
    }
    return [{ min: e.min, max: e.max }];
  }

  function rangeOuter(ea, eb) {
    const as = extentStates(ea);
    const bs = extentStates(eb);
    let distMin = Infinity;
    let distMax = -Infinity;
    let minPair = null;
    let maxPair = null;
    as.forEach(function (a) {
      bs.forEach(function (b) {
        const lo = Math.min(a.min, b.min);
        const hi = Math.max(a.max, b.max);
        const d = hi - lo;
        if (d < distMin) {
          distMin = d;
          minPair = { a: lo, b: hi };
        }
        if (d > distMax) {
          distMax = d;
          maxPair = { a: lo, b: hi };
        }
      });
    });
    if (!minPair || !maxPair) return null;
    return {
      distMin: distMin,
      distMax: distMax,
      minPair: minPair,
      maxPair: maxPair,
    };
  }

  function productExtent(live, axis, opts) {
    if (!live) return fail("参照部材がありません");
    const ctr = memberCenters(live, axis);
    if (!ctr.ok) return ctr;
    const hasTopCap = hasTopCapFn(opts);

    if (live.kind === "pushrod") {
      return pushrodPadExtent(live, axis, ctr);
    }

    if (live.kind === "leg") {
      const j = ctr.joints[0];
      if (axis === "y") {
        const c = ctr.value;
        let contact = floorToJbCenter();
        if (window.v3LevelingFoot && typeof window.v3LevelingFoot.contactFromJbCenterMm === "function") {
          let foot = live.data || null;
          if (!foot) {
            const list = window.legs || [];
            foot = list.find(function (lg) {
              if (!lg) return false;
              if (typeof window.resolveLegJointIndex === "function") return window.resolveLegJointIndex(lg) === j;
              return lg.jointIndex === j;
            }) || null;
          }
          if (foot) contact = window.v3LevelingFoot.contactFromJbCenterMm(foot);
        }
        const min = c - contact;
        const max = c - jbYHalf();
        return { ok: true, min: min, max: max, center: (min + max) / 2 };
      }
      const r = Number(window.LEG_BASE_R) || 12.5;
      return { ok: true, min: ctr.value - r, max: ctr.value + r, center: ctr.value };
    }

    if (live.kind === "joint") {
      const c = ctr.value;
      const j = live.index;
      if (axis === "y") {
        let min = c - jbYHalf();
        let max = c + jbYHalf();
        if (hasTopCap(j)) max += topCapH();
        return { ok: true, min: min, max: max, center: c };
      }
      const r = MEASURE_JB_HORZ / 2;
      let min = c - r;
      let max = c + r;
      if (jointHasSideCap(j, axis, "min")) min -= MEASURE_SIDECAP;
      if (jointHasSideCap(j, axis, "max")) max += MEASURE_SIDECAP;
      return { ok: true, min: min, max: max, center: c };
    }

    if (live.kind === "beam" || live.kind === "pole") {
      if (ctr.span) {
        return { ok: true, min: ctr.min, max: ctr.max, center: ctr.value };
      }
      const r = PIPE_R;
      return { ok: true, min: ctr.value - r, max: ctr.value + r, center: ctr.value };
    }

    return fail("未対応の部材です");
  }

  function axisValue(kindName, liveA, liveB, threeAxis, opts) {
    if (!liveA || !liveB) return fail("参照部材がありません");
    if (threeAxis !== "x" && threeAxis !== "y" && threeAxis !== "z") {
      return fail("軸が不正です");
    }
    if (typeof window.getBeamEffectiveLengthMm !== "function") {
      return fail("製品有効長を取得できません");
    }
    const path = pairPath(liveA, liveB, threeAxis);
    if (!path.ok) return path;

    const ca = productExtent(liveA, threeAxis, opts);
    const cb = productExtent(liveB, threeAxis, opts);
    if (!ca.ok) return ca;
    if (!cb.ok) return cb;

    const ranging = !!(ca.ranging || cb.ranging);
    if (ranging && kindName === "芯々") {
      return fail("Pushrodはパッド上端の範囲寸法のため芯々は定義しません");
    }
    if (ranging && kindName === "内々") {
      return fail("Pushrodはパッド上端の外々範囲寸法のみ対応します");
    }

    if (kindName === "芯々") {
      return {
        ok: true,
        mm: Math.abs(cb.center - ca.center),
        a: ca.center,
        b: cb.center,
        startSide: "center",
        endSide: "center",
        startLive: liveA,
        endLive: liveB,
      };
    }

    const leftLive = ca.max < cb.min ? liveA : (cb.max < ca.min ? liveB : null);
    const rightLive = leftLive === liveA ? liveB : (leftLive === liveB ? liveA : null);
    const left = leftLive === liveA ? ca : (leftLive === liveB ? cb : null);
    const right = rightLive === liveA ? ca : (rightLive === liveB ? cb : null);
    const lo = Math.min(ca.min, cb.min);
    const hi = Math.max(ca.max, cb.max);
    const startLive = (ca.ranging ? ca.padMin : ca.min) <= (cb.ranging ? cb.padMin : cb.min) ? liveA : liveB;
    const endLive = (ca.ranging ? ca.padMax : ca.max) >= (cb.ranging ? cb.padMax : cb.max) ? liveA : liveB;

    if (kindName === "外々") {
      if (ranging) {
        const r = rangeOuter(ca, cb);
        if (!r) return fail("Pushrodの外々寸法を確定できません");
        return {
          ok: true,
          mm: r.distMin,
          mmMin: r.distMin,
          mmMax: r.distMax,
          ranging: Math.abs(r.distMax - r.distMin) > 0.05,
          a: r.minPair.a,
          b: r.minPair.b,
          aMax: r.maxPair.a,
          bMax: r.maxPair.b,
          startSide: "min",
          endSide: "max",
          startLive: startLive,
          endLive: endLive,
        };
      }
      return {
        ok: true,
        mm: hi - lo,
        a: lo,
        b: hi,
        startSide: "min",
        endSide: "max",
        startLive: startLive,
        endLive: endLive,
      };
    }

    if (!left || !right) {
      return fail("部材が重なっているため内々は一意に決まりません");
    }
    return {
      ok: true,
      mm: right.min - left.max,
      a: left.max,
      b: right.min,
      startSide: "max",
      endSide: "min",
      startLive: leftLive,
      endLive: rightLive,
    };
  }

  function cadComp(p, axis) {
    if (!p) return 0;
    return num(p[axis]);
  }

  function cadOccupancy(live, axis) {
    if (!live) return null;
    if (live.kind === "joint" || live.kind === "leg" || live.kind === "pushrod") {
      const c = cadComp(live.point, axis);
      return { min: c, max: c, center: c, span: false };
    }
    if (live.kind === "beam" || live.kind === "pole") {
      const aligned = liveCadAlign(live);
      if (aligned === axis && live.a && live.b) {
        const c0 = cadComp(live.a, axis);
        const c1 = cadComp(live.b, axis);
        return { min: Math.min(c0, c1), max: Math.max(c0, c1), center: (c0 + c1) / 2, span: true };
      }
      const c = cadComp(live.point, axis);
      return { min: c, max: c, center: c, span: false };
    }
    return null;
  }

  function pairKinds(a, b) {
    const ka = a && a.kind;
    const kb = b && b.kind;
    if (ka === "leg" || kb === "leg") {
      const other = ka === "leg" ? kb : ka;
      if (other === "joint" || other === "beam" || other === "pole" || other === "leg" || other === "pushrod") {
        return { forceY: other !== "leg" || false, legPair: true, other: other };
      }
    }
    if (ka === "pushrod" || kb === "pushrod") {
      return { forceY: true, legPair: false, other: ka === "pushrod" ? kb : ka };
    }
    return { forceY: false, legPair: false };
  }

  function inferMeasureAxes(liveA, liveB) {
    if (!liveA || !liveB) return [];
    const kinds = pairKinds(liveA, liveB);
    if (kinds.legPair && kinds.other !== "leg") return ["y"];
    if (kinds.forceY && (liveA.kind === "pushrod" || liveB.kind === "pushrod")) return ["y"];

    const axisA = liveCadAlign(liveA);
    const axisB = liveCadAlign(liveB);
    const out = [];
    ["x", "y", "z"].forEach(function (ax) {
      if (axisA === ax || axisB === ax) return;
      const oa = cadOccupancy(liveA, ax);
      const ob = cadOccupancy(liveB, ax);
      if (!oa || !ob) return;
      if (Math.abs(oa.center - ob.center) < CAD_SEP) return;
      out.push(ax);
    });
    return out;
  }

  function inferMeasureUserAxes(liveA, liveB) {
    const three = inferMeasureAxes(liveA, liveB);
    const ua = window.v3UserAxes;
    return three.map(function (t) {
      if (ua && typeof ua.userOfThree === "function") return ua.userOfThree(t);
      if (t === "x") return "X";
      if (t === "y") return "Z";
      if (t === "z") return "Y";
      return String(t).toUpperCase();
    }).filter(Boolean);
  }

  function formatMm(mm, extra) {
    if (extra && Number.isFinite(extra.mmMin) && Number.isFinite(extra.mmMax)
        && Math.abs(extra.mmMax - extra.mmMin) > 0.05) {
      return extra.mmMin.toFixed(1) + " ～ " + extra.mmMax.toFixed(1) + " mm";
    }
    const n = Number(mm);
    if (!Number.isFinite(n)) return "-";
    return n.toFixed(1) + " mm";
  }

  function formatRange(mmMin, mmMax) {
    return formatMm(mmMin, { mmMin: mmMin, mmMax: mmMax });
  }

  function solidParent() {
    const js = joints();
    const n = js.length;
    const p = new Array(n);
    for (let i = 0; i < n; i++) p[i] = i;
    function link(member) {
      if (!member || !js[member.a] || !js[member.b]) return;
      ufMerge(p, member.a, member.b);
    }
    const bs = beams();
    const ps = poles();
    for (let i = 0; i < bs.length; i++) link(bs[i]);
    for (let i = 0; i < ps.length; i++) link(ps[i]);
    return p;
  }

  function pickAnchor(indices) {
    const js = joints();
    let best = -1;
    let bx = Infinity;
    let bz = Infinity;
    let by = Infinity;
    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i];
      const j = js[idx];
      if (!j) continue;
      const x = num(j.x);
      const y = num(j.y);
      const z = num(j.z);
      if (x < bx - 1e-9 || (Math.abs(x - bx) <= 1e-9 && (z < bz - 1e-9 || (Math.abs(z - bz) <= 1e-9 && y < by)))) {
        best = idx;
        bx = x;
        by = y;
        bz = z;
      }
    }
    return best;
  }

  function componentConflict(g, indices) {
    if (!g) return { conflict: true, residual: 0 };
    let residual = Number(g.residual) || 0;
    for (let i = 0; i < indices.length; i++) {
      if (g.err[indices[i]] === "conflict") return { conflict: true, residual: residual };
    }
    return { conflict: false, residual: residual };
  }

  function getJointLocal(index) {
    const g = graphs();
    if (!g || !Number.isFinite(index) || index < 0) return null;
    const x = readJoint("x", index);
    const y = readJoint("y", index);
    const z = readJoint("z", index);
    if (!x.ok || !y.ok || !z.ok) return { ok: false, reason: (x.ok ? (y.ok ? z.reason : y.reason) : x.reason) };
    return { ok: true, x: x.value, y: y.value, z: z.value };
  }

  function jointKey(j, index) {
    if (j && typeof j.id === "string" && j.id) return j.id;
    return "#" + index;
  }

  function cadOf(j) {
    return { x: num(j && j.x), y: num(j && j.y), z: num(j && j.z) };
  }

  function chooseComponentPin(js, indices, locals) {
    const known = [];
    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i];
      const local = locals[idx];
      const j = js[idx];
      const mem = j ? pinMem[jointKey(j, idx)] : null;
      if (!j || !mem || !mem.world || !local || !local.ok) continue;
      const cadNow = cadOf(j);
      known.push({
        i: idx,
        local: local,
        world: {
          x: num(mem.world.x) + (cadNow.x - num(mem.cad && mem.cad.x)),
          y: num(mem.world.y) + (cadNow.y - num(mem.cad && mem.cad.y)),
          z: num(mem.world.z) + (cadNow.z - num(mem.cad && mem.cad.z)),
        },
      });
    }
    if (!known.length) {
      const idx = pickAnchor(indices);
      const j = js[idx];
      return {
        index: idx,
        world: cadOf(j),
        fromPin: false,
      };
    }
    let best = known[0];
    let bestErr = Infinity;
    for (let c = 0; c < known.length; c++) {
      const cand = known[c];
      let err = 0;
      for (let o = 0; o < known.length; o++) {
        const other = known[o];
        const px = cand.world.x + (other.local.x - cand.local.x);
        const py = cand.world.y + (other.local.y - cand.local.y);
        const pz = cand.world.z + (other.local.z - cand.local.z);
        err += Math.hypot(px - other.world.x, py - other.world.y, pz - other.world.z);
      }
      if (err < bestErr - 1e-9 || (Math.abs(err - bestErr) <= 1e-9 && cand.i < best.i)) {
        bestErr = err;
        best = cand;
      }
    }
    return { index: best.i, world: best.world, fromPin: true };
  }

  function rememberWorlds(js, worlds) {
    const next = {};
    const live = {};
    for (let i = 0; i < js.length; i++) {
      if (!js[i]) continue;
      const k = jointKey(js[i], i);
      live[k] = true;
      if (!worlds[i]) continue;
      next[k] = {
        cad: cadOf(js[i]),
        world: { x: worlds[i].x, y: worlds[i].y, z: worlds[i].z },
      };
    }
    Object.keys(pinMem).forEach(function (k) {
      if (next[k] || !live[k] || !pinMem[k]) return;
      next[k] = pinMem[k];
    });
    pinMem = next;
  }

  function snapshotPins() {
    const out = {};
    Object.keys(pinMem).forEach(function (k) {
      if (!k || k.charAt(0) === "#") return;
      const m = pinMem[k];
      if (!m || !m.world) return;
      out[k] = {
        cad: cadOf(m.cad),
        world: { x: num(m.world.x), y: num(m.world.y), z: num(m.world.z) },
      };
    });
    return out;
  }

  function loadPins(data) {
    pinMem = {};
    const raw = data && data.productDrawPins;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      invalidateGraph();
      return;
    }
    Object.keys(raw).forEach(function (k) {
      const m = raw[k];
      if (!m || !m.world) return;
      pinMem[k] = {
        cad: cadOf(m.cad),
        world: { x: num(m.world.x), y: num(m.world.y), z: num(m.world.z) },
      };
    });
    invalidateGraph();
  }

  function clearPins() {
    pinMem = {};
    invalidateGraph();
  }

  function getDrawStatus() {
    const g = graphs();
    if (g._draw) return g._draw;
    const js = joints();
    const parent = solidParent();
    const groups = {};
    for (let i = 0; i < js.length; i++) {
      if (!js[i]) continue;
      const r = ufParent(parent, i);
      if (!groups[r]) groups[r] = [];
      groups[r].push(i);
    }
    const components = [];
    let okAll = true;
    Object.keys(groups).forEach(function (key) {
      const indices = groups[key];
      const cx = componentConflict(g.x, indices);
      const cy = componentConflict(g.y, indices);
      const cz = componentConflict(g.z, indices);
      const conflict = cx.conflict || cy.conflict || cz.conflict;
      const residual = Math.max(cx.residual, cy.residual, cz.residual);
      if (conflict) okAll = false;
      const of = {};
      for (let i = 0; i < indices.length; i++) of[indices[i]] = true;
      components.push({
        anchor: pickAnchor(indices),
        indices: indices,
        of: of,
        conflict: conflict,
        residual: residual,
      });
    });
    g._draw = {
      ok: okAll,
      components: components,
      residualX: g.x && g.x.residual || 0,
      residualY: g.y && g.y.residual || 0,
      residualZ: g.z && g.z.residual || 0,
    };
    return g._draw;
  }

  function buildWorlds() {
    const g = graphs();
    if (g._worlds) return g._worlds;
    const js = joints();
    const worlds = new Array(js.length);
    const status = getDrawStatus();
    for (let c = 0; c < status.components.length; c++) {
      const comp = status.components[c];
      if (comp.conflict) continue;
      const locals = {};
      let localOk = true;
      for (let k = 0; k < comp.indices.length; k++) {
        const i = comp.indices[k];
        const local = getJointLocal(i);
        if (!local || !local.ok) {
          localOk = false;
          break;
        }
        locals[i] = local;
      }
      if (!localOk) continue;
      const pin = chooseComponentPin(js, comp.indices, locals);
      const refLocal = locals[pin.index];
      if (!refLocal) continue;
      for (let k = 0; k < comp.indices.length; k++) {
        const i = comp.indices[k];
        const local = locals[i];
        worlds[i] = {
          x: pin.world.x + (local.x - refLocal.x),
          y: pin.world.y + (local.y - refLocal.y),
          z: pin.world.z + (local.z - refLocal.z),
          anchor: pin.index,
        };
      }
    }
    rememberWorlds(js, worlds);
    g._worlds = worlds;
    return worlds;
  }

  function getJointWorld(index) {
    const js = joints();
    if (!js[index]) return null;
    const worlds = buildWorlds();
    return worlds[index] || null;
  }

  function memberWorldEnds(item) {
    if (!item) return null;
    const a = getJointWorld(item.a);
    const b = getJointWorld(item.b);
    if (!a || !b) return null;
    return { a: a, b: b };
  }

  function describeMember(item, kind) {
    if (!item) return null;
    const js = joints();
    if (kind === "pole") {
      const sku = poleSkuOf(item, js);
      if (!sku) return null;
      const pitch = poleCenterPitch(sku.sku);
      const leff = (typeof window.getPoleEffectiveLengthMm === "function")
        ? Number(window.getPoleEffectiveLengthMm(sku.sku))
        : 0;
      return {
        kind: "pole",
        sku: sku.sku,
        custom: !!sku.custom,
        pitch: pitch,
        leff: leff > 0 ? leff : Math.max(0, pitch - 18),
        radius: PIPE_R,
        jbHalf: jbYHalf(),
      };
    }
    const sku = beamSkuOf(item, js);
    if (!sku) return null;
    const pitch = beamCenterPitch(sku.sku);
    const leff = (typeof window.getBeamEffectiveLengthMm === "function")
      ? Number(window.getBeamEffectiveLengthMm(sku.sku))
      : 0;
    return {
      kind: "beam",
      sku: sku.sku,
      custom: !!sku.custom,
      pitch: pitch,
      leff: leff > 0 ? leff : Math.max(0, pitch - MEASURE_JB_HORZ),
      radius: PIPE_R,
      jbHalf: MEASURE_JB_HORZ / 2,
    };
  }

  function cylinderOf(item, kind) {
    const ends = memberWorldEnds(item);
    const desc = describeMember(item, kind);
    if (!ends || !desc) return null;
    const dx = ends.b.x - ends.a.x;
    const dy = ends.b.y - ends.a.y;
    const dz = ends.b.z - ends.a.z;
    const pitch = Math.hypot(dx, dy, dz);
    if (!(pitch > 1e-6)) return null;
    return {
      kind: desc.kind,
      sku: desc.sku,
      ax: ends.a.x,
      ay: ends.a.y,
      az: ends.a.z,
      bx: ends.b.x,
      by: ends.b.y,
      bz: ends.b.z,
      cx: (ends.a.x + ends.b.x) / 2,
      cy: (ends.a.y + ends.b.y) / 2,
      cz: (ends.a.z + ends.b.z) / 2,
      dx: dx,
      dy: dy,
      dz: dz,
      pitch: pitch,
      length: desc.leff,
      radius: desc.radius,
      jbHalf: desc.jbHalf,
    };
  }

  function aabbOfCylinder(cyl) {
    if (!cyl) return null;
    const n = cyl.pitch || Math.hypot(cyl.dx, cyl.dy, cyl.dz);
    if (!(n > 1e-6)) return null;
    const ux = cyl.dx / n;
    const uy = cyl.dy / n;
    const uz = cyl.dz / n;
    const half = cyl.length / 2;
    const r = cyl.radius;
    const hx = Math.abs(ux) * half + r * Math.sqrt(Math.max(0, 1 - ux * ux));
    const hy = Math.abs(uy) * half + r * Math.sqrt(Math.max(0, 1 - uy * uy));
    const hz = Math.abs(uz) * half + r * Math.sqrt(Math.max(0, 1 - uz * uz));
    return {
      minX: cyl.cx - hx,
      maxX: cyl.cx + hx,
      minY: cyl.cy - hy,
      maxY: cyl.cy + hy,
      minZ: cyl.cz - hz,
      maxZ: cyl.cz + hz,
    };
  }

  function jointMeshBox(index) {
    const w = getJointWorld(index);
    if (!w) return null;
    const hx = MEASURE_JB_HORZ / 2;
    const hy = jbYHalf();
    const box = {
      minX: w.x - hx,
      maxX: w.x + hx,
      minY: w.y - hy,
      maxY: w.y + hy,
      minZ: w.z - hx,
      maxZ: w.z + hx,
      cx: w.x,
      cy: w.y,
      cz: w.z,
    };
    if (defaultJointHasTopCap(index)) box.maxY += topCapH();
    if (jointHasSideCap(index, "x", "min")) box.minX -= MEASURE_SIDECAP;
    if (jointHasSideCap(index, "x", "max")) box.maxX += MEASURE_SIDECAP;
    if (jointHasSideCap(index, "z", "min")) box.minZ -= MEASURE_SIDECAP;
    if (jointHasSideCap(index, "z", "max")) box.maxZ += MEASURE_SIDECAP;
    return box;
  }

  function seriesBeam(skus) {
    const list = Array.isArray(skus) ? skus : [];
    let sum = 0;
    for (let i = 0; i < list.length; i++) {
      if (typeof window.getBeamEffectiveLengthMm !== "function") return null;
      const leff = Number(window.getBeamEffectiveLengthMm(list[i]));
      if (!(leff > 0)) return null;
      sum += leff;
    }
    const n = list.length;
    const c2c = sum + n * MEASURE_JB_HORZ;
    return {
      c2c: c2c,
      inner: c2c - PIPE_OD,
      outer: c2c + PIPE_OD,
      jbInner: c2c - MEASURE_JB_HORZ,
      jbOuter: c2c + MEASURE_JB_HORZ,
    };
  }

  window.v3MeasureProduct = {
    MEASURE_JB_HORZ: MEASURE_JB_HORZ,
    MEASURE_SIDECAP: MEASURE_SIDECAP,
    PIPE_OD: PIPE_OD,
    PIPE_R: PIPE_R,
    EPS_COORD: EPS_COORD,
    LOOP_TABLE_EPS_MM: LOOP_TABLE_EPS_MM,
    beamCenterPitch: beamCenterPitch,
    poleCenterPitch: poleCenterPitch,
    beamSkuOf: beamSkuOf,
    poleSkuOf: poleSkuOf,
    jointHasSideCap: jointHasSideCap,
    jointHasTopCap: defaultJointHasTopCap,
    invalidateGraph: invalidateGraph,
    cadAlign: cadAlign,
    axisValue: axisValue,
    productExtent: productExtent,
    rangeOuter: rangeOuter,
    inferMeasureAxes: inferMeasureAxes,
    inferMeasureUserAxes: inferMeasureUserAxes,
    formatMm: formatMm,
    formatRange: formatRange,
    seriesBeam: seriesBeam,
    graphs: graphs,
    getJointLocal: getJointLocal,
    getJointWorld: getJointWorld,
    getDrawStatus: getDrawStatus,
    snapshotPins: snapshotPins,
    loadPins: loadPins,
    clearPins: clearPins,
    memberWorldEnds: memberWorldEnds,
    describeMember: describeMember,
    cylinderOf: cylinderOf,
    aabbOfCylinder: aabbOfCylinder,
    jointMeshBox: jointMeshBox,
  };
})();
