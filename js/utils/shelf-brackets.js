// =========================================================
// Shelf Bracket Resolver (V1.1.1)
// - 棚板の左右金物（標準/凸/凹）を隣接関係から決定
// - 隣接は「棚受の取付対象BEAMを共有」した場合のみ
// - 角のJB共有や同一ラック所属だけでは隣接にしない
// - 価格は形状に依存しない（幅だけ）
// =========================================================

(function initShelfBracketResolver(){
  function getShelfBoundsMm(shelf) {
    const joints = window.joints || [];
    const pts = (shelf?.j4 || []).map(i => joints[i]).filter(Boolean);
    if (pts.length !== 4) return null;

    let minX=Infinity, minY=Infinity, minZ=Infinity;
    let maxX=-Infinity, maxY=-Infinity, maxZ=-Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    return { minX, maxX, minY, maxY, minZ, maxZ };
  }

  function getNominalWidthKeyFromShelf(shelf) {
    const wNom = Number(shelf?.nominalW || 0);
    if (wNom) return String(wNom);

    const b = getShelfBoundsMm(shelf);
    if (!b) return "100";

    // 既存仕様維持：幅キーは Z スパンから推定
    const w = Math.abs(b.maxZ - b.minZ);
    const cand = [
      { key:"100", mm: 91 },
      { key:"200", mm: 200 },
      { key:"300", mm: 306.5 },
      { key:"400", mm: 417 },
      { key:"600", mm: 600 },
    ];
    let best = cand[0], bestD = Infinity;
    for (const c of cand) {
      const d = Math.abs(w - c.mm);
      if (d < bestD) { best = c; bestD = d; }
    }
    return best.key;
  }

  function edgeKey(a, b) {
    const i = Number(a);
    const j = Number(b);
    return i < j ? (i + "|" + j) : (j + "|" + i);
  }

  function hasBeamBetween(i, j) {
    const beams = window.beams || [];
    const ia = Number(i);
    const ib = Number(j);
    for (let n = 0; n < beams.length; n++) {
      const beam = beams[n];
      if (!beam) continue;
      const a = Number(beam.a);
      const b = Number(beam.b);
      if ((a === ia && b === ib) || (a === ib && b === ia)) return true;
    }
    return false;
  }

  // 棚板外周の水平BEAM辺（角JBだけの共有は辺にならない）
  function getPerimeterBeamEdges(shelf) {
    const joints = window.joints || [];
    const j4 = shelf && shelf.j4;
    if (!Array.isArray(j4) || j4.length !== 4) return [];

    const pairs = [
      [j4[0], j4[1]],
      [j4[1], j4[2]],
      [j4[2], j4[3]],
      [j4[3], j4[0]],
    ];
    const edges = [];
    for (let e = 0; e < pairs.length; e++) {
      const ia = pairs[e][0];
      const ib = pairs[e][1];
      const a = joints[ia];
      const b = joints[ib];
      if (!a || !b) continue;
      if (!hasBeamBetween(ia, ib)) continue;
      const dx = Math.abs(b.x - a.x);
      const dy = Math.abs(b.y - a.y);
      const dz = Math.abs(b.z - a.z);
      if (dy >= 1) continue;
      if (dx < 1 && dz < 1) continue;
      edges.push({
        key: edgeKey(ia, ib),
        midX: (a.x + b.x) * 0.5,
        midZ: (a.z + b.z) * 0.5,
        alongX: dx >= dz,
      });
    }
    return edges;
  }

  // 共有BEAMが棚板のどちら側の取付辺か（回転後もワールド相対で判定）
  // 辺に直交する水平軸で、棚板中心から見て min 側 / max 側を返す。
  function mountSideForEdge(bounds, edge) {
    if (!bounds || !edge) return null;
    if (edge.alongX) {
      // 辺は X 方向 → 取付の左右は Z
      const c = (bounds.minZ + bounds.maxZ) * 0.5;
      return edge.midZ >= c ? "right" : "left";
    }
    // 辺は Z 方向 → 取付の左右は X（回転後の幅方向）
    const c = (bounds.minX + bounds.maxX) * 0.5;
    return edge.midX >= c ? "right" : "left";
  }

  // 形状決定：標準 / 凸 / 凹
  // 連結面は「左棚板=凸（右側）」「右棚板=凹（左側）」
  // 同一の外周BEAM（取付対象辺）を共有する棚板同士のみ隣接。
  window.resolveShelfBracketShapes = function resolveShelfBracketShapes(shelves) {
    const list = shelves || window.shelves || [];
    const info = list.map(function (s, idx) {
      return {
        s: s,
        idx: idx,
        b: getShelfBoundsMm(s),
        edges: getPerimeterBeamEdges(s),
      };
    });

    const result = new Map();
    for (let i = 0; i < info.length; i++) {
      const it = info[i];
      result.set(it.idx, {
        leftShape: "STD",
        rightShape: "STD",
        widthKey: getNominalWidthKeyFromShelf(it.s),
      });
    }

    // beamKey -> [{ idx, side }]
    const owners = new Map();
    for (let i = 0; i < info.length; i++) {
      const it = info[i];
      if (!it.b || !it.edges || !it.edges.length) continue;
      for (let e = 0; e < it.edges.length; e++) {
        const edge = it.edges[e];
        const side = mountSideForEdge(it.b, edge);
        if (!side) continue;
        const arr = owners.get(edge.key) || [];
        arr.push({ idx: it.idx, side: side });
        owners.set(edge.key, arr);
      }
    }

    owners.forEach(function (arr) {
      if (!arr || arr.length < 2) return;

      const uniq = [];
      const seen = new Set();
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        if (seen.has(item.idx)) continue;
        seen.add(item.idx);
        uniq.push(item);
      }
      if (uniq.length < 2) return;

      for (let i = 0; i < uniq.length; i++) {
        for (let j = i + 1; j < uniq.length; j++) {
          const a = uniq[i];
          const b = uniq[j];
          const ra = result.get(a.idx);
          const rb = result.get(b.idx);
          if (!ra || !rb) continue;

          // 対向する取付辺のみ：右同士・左同士は隣接の凹凸対象外
          if (a.side === "right" && b.side === "left") {
            ra.rightShape = "CONVEX";
            rb.leftShape = "CONCAVE";
          } else if (a.side === "left" && b.side === "right") {
            ra.leftShape = "CONCAVE";
            rb.rightShape = "CONVEX";
          }
        }
      }
    });

    return result;
  };

  // 見積用：幅別の金物数量を集計（形状内訳も返す）
  window.countShelfBracketsForEstimate = function countShelfBracketsForEstimate() {
    const shelves = window.shelves || [];
    const map = window.resolveShelfBracketShapes(shelves);

    const agg = {}; // widthKey -> { qty, STD, CONVEX, CONCAVE }
    for (let i = 0; i < shelves.length; i++) {
      const r = map.get(i);
      if (!r) continue;

      const k = r.widthKey || "100";
      if (!agg[k]) agg[k] = { qty: 0, STD: 0, CONVEX: 0, CONCAVE: 0 };

      // 棚板1枚につき左右1個ずつ
      agg[k].qty += 2;

      agg[k][r.leftShape] = (agg[k][r.leftShape] || 0) + 1;
      agg[k][r.rightShape] = (agg[k][r.rightShape] || 0) + 1;
    }
    return agg;
  };
})();

// =========================================================
// Wall Brackets (V1.1.1)
// - 壁板1枚につき両側2本（価格は幅別）
// - 金物はPOLE側（高さ方向）につく
// =========================================================
(function initWallBracketCounter(){
  function getPanelBoundsMm(panel) {
    const joints = window.joints || [];
    const pts = (panel?.j4 || []).map(i => joints[i]).filter(Boolean);
    if (pts.length !== 4) return null;

    let minX=Infinity, minY=Infinity, minZ=Infinity;
    let maxX=-Infinity, maxY=-Infinity, maxZ=-Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    return { minX, maxX, minY, maxY, minZ, maxZ };
  }

  window.getNominalWidthKeyFromPanel = function(panel) {
    const wNom = Number(panel?.nominalW || 0);
    if (wNom) return String(wNom);

    if (typeof window.computeBoardBoundsFromJoints === "function") {
      const b = window.computeBoardBoundsFromJoints(panel.j4, true);
      if (b && b.heightMm > 0) {
        const h = b.heightMm + 4;
        const cand = [
          { key:"100", mm: 100 },
          { key:"200", mm: 200 },
          { key:"300", mm: 300 },
          { key:"400", mm: 400 },
          { key:"600", mm: 600 },
          { key:"800", mm: 800 },
        ];
        let best = cand[0], bestD = Infinity;
        for (const c of cand) {
          const d = Math.abs(h - c.mm);
          if (d < bestD) { best = c; bestD = d; }
        }
        return best.key;
      }
    }

    const b = getPanelBoundsMm(panel);
    if (!b) return "100";
    const h = Math.abs(b.maxY - b.minY);
    const cand = [
      { key:"100", mm: 100 },
      { key:"200", mm: 200 },
      { key:"300", mm: 300 },
      { key:"400", mm: 400 },
      { key:"600", mm: 600 },
      { key:"800", mm: 800 },
    ];
    let best = cand[0], bestD = Infinity;
    for (const c of cand) {
      const d = Math.abs(h - c.mm);
      if (d < bestD) { best = c; bestD = d; }
    }
    return best.key;
  };

  window.countWallBracketsForEstimate = function() {
    const panels = window.panels || [];
    const agg = {};
    for (const p of panels) {
      const k = window.getNominalWidthKeyFromPanel(p);
      if (!agg[k]) agg[k] = 0;
      agg[k] += 2;
    }
    return agg;
  };
})();
