// =========================================================
// 製品実寸描画（B方式・通常動作）
// CAD 内部座標は触らない。InstancedMesh の表示行列だけを製品ワールドへ載せる。
// 通常は常に有効。検証用の旧CAD描画は window.__V3_PRODUCT_DRAW__=false または ?productDraw=0 のみ。
// localStorage は参照しない（旧設定が残っていても通常動作は製品実寸）。
// =========================================================
(function () {
  "use strict";

  const PIPE_OD = 13;
  const PIPE_R = PIPE_OD / 2;
  const CAD_PIPE_R = 4;
  const CAD_JB_R = 10;
  const JB_HORZ = 18.3;
  const JB_HORZ_R = JB_HORZ / 2;
  const PIPE_SCALE = PIPE_R / CAD_PIPE_R;
  // 寸法正本（測定・図面）。視覚球冠の配置には使わない。無断で変えない。
  const SIDECAP = 2.1;
  const TOPCAP_H = 2.2;
  const TOPCAP_R = 7;
  // 視覚: 円柱突出ではなく JB 球面を完結する球冠。z-fight 回避の薄いシェルのみ。
  const CAP_SHELL_EPS = 0.14;
  const CAP_SEAM_TUBE = 0.18;
  const CAP_GROOVE_LEN = 7.2;
  const CAP_GROOVE_DEPTH = 0.22;
  const CAP_GROOVE_WIDTH = 0.42;
  const CAP_POOL0 = 256;

  let wrapped = false;
  let capGroup = null;
  let capShellMesh = null;
  let capSeamMesh = null;
  let capGrooveMesh = null;
  let capShellGeom = null;
  let capSeamGeom = null;
  let capGrooveGeom = null;
  let capShellMat = null;
  let capSeamMat = null;
  let capGrooveMat = null;
  let capGeomHint = null;
  let capCapacity = 0;
  let _capMtx = null;
  let _capPos = null;
  let _capQuat = null;
  let _capQuatX = null;
  let _capScl = null;
  let _capCol = null;
  let lastStatus = { enabled: false, ok: true, conflict: 0, residual: 0 };

  function api() { return window.v3MeasureProduct; }
  function pool() { return window.v3InstancePool; }
  function T() { return window.THREE; }

  function readOffQuery() {
    try {
      if (typeof location === "undefined" || !location.search) return false;
      return /(?:^|[?&])productDraw=0(?:&|$)/.test(location.search);
    } catch (e) {
      return false;
    }
  }

  function isEnabled() {
    if (window.__V3_PRODUCT_DRAW__ === false) return false;
    if (readOffQuery()) return false;
    return true;
  }

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  function jbYHalf() {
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
    return 22.0;
  }

  function topCapH() {
    if (typeof window.getTopCapHeightMm === "function") {
      const n = Number(window.getTopCapHeightMm());
      if (Number.isFinite(n) && n >= 0) return n;
    }
    return TOPCAP_H;
  }

  function displayJoint(index) {
    const prod = api();
    if (isEnabled() && prod && typeof prod.getJointWorld === "function") {
      const w = prod.getJointWorld(index);
      if (w) return w;
    }
    const j = (window.joints || [])[index];
    if (!j) return null;
    return { x: num(j.x), y: num(j.y), z: num(j.z), cad: true };
  }

  function unitFromCad(cadFrom, cadTo) {
    const dx = num(cadTo && cadTo.x) - num(cadFrom && cadFrom.x);
    const dy = num(cadTo && cadTo.y) - num(cadFrom && cadFrom.y);
    const dz = num(cadTo && cadTo.z) - num(cadFrom && cadFrom.z);
    const n = Math.hypot(dx, dy, dz);
    if (!(n > 1e-8)) return null;
    return { x: dx / n, y: dy / n, z: dz / n, cadLen: n };
  }

  function productPitchOf(kind, sku) {
    const prod = api();
    if (!prod) return 0;
    if (kind === "pole" && typeof prod.poleCenterPitch === "function") {
      return num(prod.poleCenterPitch(sku));
    }
    if (typeof prod.beamCenterPitch === "function") {
      return num(prod.beamCenterPitch(sku));
    }
    return 0;
  }

  function productLeffOf(kind, sku) {
    if (kind === "pole" && typeof window.getPoleEffectiveLengthMm === "function") {
      return num(window.getPoleEffectiveLengthMm(sku));
    }
    if (typeof window.getBeamEffectiveLengthMm === "function") {
      return num(window.getBeamEffectiveLengthMm(sku));
    }
    return 0;
  }

  // 取付面 = 球面とパイプ外径φ13円柱の交円の平面。中心からの距離 d = √(R² − r²)。
  // 図面に別の取付面寸法はない。有効長テーブル・測定は触らず、視覚円柱だけこの面まで延ばす。
  function mountFaceFromCenter(kind) {
    const R = kind === "pole" ? jbYHalf() : JB_HORZ_R;
    const d2 = R * R - PIPE_R * PIPE_R;
    if (!(d2 > 1e-8)) return R;
    return Math.sqrt(d2);
  }

  function visualPipeLength(kind, pitch) {
    const d = mountFaceFromCenter(kind);
    const vis = num(pitch) - 2 * d;
    return vis > 1e-6 ? vis : 0;
  }

  function previewVisual(opts) {
    opts = opts || {};
    const cadFrom = opts.cadFrom;
    const cadTo = opts.cadTo;
    if (!cadFrom || !cadTo) return null;
    const kind = opts.kind === "pole" ? "pole" : "beam";
    const sku = num(opts.sku);
    const dispFrom = (typeof opts.fromIndex === "number")
      ? (displayJoint(opts.fromIndex) || cadFrom)
      : cadFrom;
    let dispTo = cadTo;
    if (typeof opts.toIndex === "number" && opts.toIndex >= 0) {
      dispTo = displayJoint(opts.toIndex) || cadTo;
    } else if (isEnabled()) {
      const axis = unitFromCad(cadFrom, cadTo);
      const pitch = productPitchOf(kind, sku);
      if (axis && pitch > 0) {
        dispTo = {
          x: num(dispFrom.x) + axis.x * pitch,
          y: num(dispFrom.y) + axis.y * pitch,
          z: num(dispFrom.z) + axis.z * pitch,
        };
      }
    }

    const dx = num(dispTo.x) - num(dispFrom.x);
    const dy = num(dispTo.y) - num(dispFrom.y);
    const dz = num(dispTo.z) - num(dispFrom.z);
    const span = Math.hypot(dx, dy, dz);
    if (!(span > 1e-8)) return null;
    const ux = dx / span;
    const uy = dy / span;
    const uz = dz / span;
    let pipeLen = span;
    let jbSx = 1;
    let jbSy = 1;
    let mountFace = 0;
    if (isEnabled()) {
      mountFace = mountFaceFromCenter(kind);
      const vis = visualPipeLength(kind, span);
      if (vis > 0) pipeLen = vis;
      jbSx = JB_HORZ_R / CAD_JB_R;
      jbSy = jbYHalf() / CAD_JB_R;
    }
    const half = pipeLen / 2;
    const cx = (num(dispFrom.x) + num(dispTo.x)) / 2;
    const cy = (num(dispFrom.y) + num(dispTo.y)) / 2;
    const cz = (num(dispFrom.z) + num(dispTo.z)) / 2;
    return {
      from: { x: num(dispFrom.x), y: num(dispFrom.y), z: num(dispFrom.z) },
      to: { x: num(dispTo.x), y: num(dispTo.y), z: num(dispTo.z) },
      pipeA: { x: cx - ux * half, y: cy - uy * half, z: cz - uz * half },
      pipeB: { x: cx + ux * half, y: cy + uy * half, z: cz + uz * half },
      pipeLen: pipeLen,
      mountFace: mountFace,
      jbSx: jbSx,
      jbSy: jbSy,
      kind: kind,
      sku: sku,
    };
  }

  function quatFromDir(dx, dy, dz) {
    const THREE = T();
    if (!THREE) return null;
    const len = Math.hypot(dx, dy, dz);
    if (!(len > 1e-8)) return new THREE.Quaternion();
    return new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(dx / len, dy / len, dz / len)
    );
  }

  function applyHandle(handle, px, py, pz, qx, qy, qz, qw, sx, sy, sz) {
    const p = pool();
    if (!p || typeof p.composeInstance !== "function" || !handle) return false;
    return p.composeInstance(handle, {
      x: px, y: py, z: pz,
      qx: qx, qy: qy, qz: qz, qw: qw,
      sx: sx, sy: sy, sz: sz,
    });
  }

  function applyCylinder(handle, cyl) {
    if (!handle || !cyl) return false;
    const q = quatFromDir(cyl.dx, cyl.dy, cyl.dz);
    if (!q) return false;
    const kind = cyl.kind === "pole" ? "pole" : "beam";
    let visLen = visualPipeLength(kind, cyl.pitch);
    if (!(visLen > 0)) visLen = cyl.length;
    return applyHandle(
      handle,
      cyl.cx, cyl.cy, cyl.cz,
      q.x, q.y, q.z, q.w,
      PIPE_SCALE, visLen, PIPE_SCALE
    );
  }

  function ensureCapGroup() {
    const THREE = T();
    const parent = window.rackGroup || window.scene;
    if (!THREE || !parent) return null;
    if (capGroup && capGroup.parent) return capGroup;
    capGroup = new THREE.Group();
    capGroup.name = "v3-product-caps";
    capGroup.userData.v3ProductCaps = true;
    parent.add(capGroup);
    if (capShellMesh && !capShellMesh.parent) capGroup.add(capShellMesh);
    if (capSeamMesh && !capSeamMesh.parent) capGroup.add(capSeamMesh);
    if (capGrooveMesh && !capGrooveMesh.parent) capGroup.add(capGrooveMesh);
    return capGroup;
  }

  function capTemps() {
    const THREE = T();
    if (!THREE || _capMtx) return;
    _capMtx = new THREE.Matrix4();
    _capPos = new THREE.Vector3();
    _capQuat = new THREE.Quaternion();
    _capQuatX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    _capScl = new THREE.Vector3(1, 1, 1);
    _capCol = new THREE.Color();
  }

  function nextCapCap(need) {
    let n = CAP_POOL0;
    while (n < need) n *= 2;
    return n;
  }

  function allocCapColors(mesh, cap, hex) {
    const THREE = T();
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    if (typeof attr.setUsage === "function" && typeof THREE.DynamicDrawUsage === "number") {
      attr.setUsage(THREE.DynamicDrawUsage);
    }
    const c = new THREE.Color(hex || 0x2c2c32);
    for (let i = 0; i < cap; i++) c.toArray(attr.array, i * 3);
    mesh.instanceColor = attr;
    attr.needsUpdate = true;
  }

  function makeCapMaterial(kind) {
    const THREE = T();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: kind === "groove" ? 0.22 : (kind === "seam" ? 0.38 : 0.48),
      roughness: kind === "groove" ? 0.72 : (kind === "seam" ? 0.52 : 0.42),
      polygonOffset: kind === "shell",
      polygonOffsetFactor: kind === "shell" ? -2 : 0,
      polygonOffsetUnits: kind === "shell" ? -2 : 0,
    });
    const code = (typeof window.getPartTypeMaterial === "function")
      ? window.getPartTypeMaterial("sideCap")
      : "IRON";
    if (typeof window.applyMaterialFinish === "function") {
      window.applyMaterialFinish(mat, code);
    }
    if (!code || code === "IRON") {
      mat.metalness = kind === "groove" ? 0.22 : (kind === "seam" ? 0.38 : 0.48);
      mat.roughness = kind === "groove" ? 0.72 : (kind === "seam" ? 0.52 : 0.42);
    }
    mat.color.setHex(0xffffff);
    return mat;
  }

  function ensureCapGeoms() {
    const THREE = T();
    if (capShellGeom) return capGeomHint;
    const rShell = JB_HORZ_R + CAP_SHELL_EPS;
    const sinA = Math.min(0.999, PIPE_R / rShell);
    const theta = Math.asin(sinA);
    capShellGeom = new THREE.SphereGeometry(rShell, 16, 8, 0, Math.PI * 2, 0, theta);
    capShellGeom.userData.v3Shared = true;
    capSeamGeom = new THREE.TorusGeometry(PIPE_R, CAP_SEAM_TUBE, 6, 20);
    capSeamGeom.userData.v3Shared = true;
    capGrooveGeom = new THREE.BoxGeometry(CAP_GROOVE_LEN, CAP_GROOVE_DEPTH, CAP_GROOVE_WIDTH);
    capGrooveGeom.userData.v3Shared = true;
    capGeomHint = {
      r: rShell,
      theta: theta,
      w: 16,
      h: 8,
      major: PIPE_R,
      tube: CAP_SEAM_TUBE,
      lx: CAP_GROOVE_LEN,
      ly: CAP_GROOVE_DEPTH,
      lz: CAP_GROOVE_WIDTH,
      alongSeam: rShell * Math.cos(theta),
      alongGroove: rShell - CAP_GROOVE_DEPTH * 0.55,
    };
    return capGeomHint;
  }

  function hideCapMeshes() {
    function hide(mesh) {
      if (!mesh) return;
      mesh.count = 0;
      mesh.visible = false;
    }
    hide(capShellMesh);
    hide(capSeamMesh);
    hide(capGrooveMesh);
  }

  function clearCaps() {
    hideCapMeshes();
  }

  function ensureCapInstanced(need) {
    const THREE = T();
    const g = ensureCapGroup();
    if (!THREE || !g) return false;
    ensureCapGeoms();
    capTemps();
    const cap = nextCapCap(Math.max(1, need));
    function make(geom, mat, old) {
      if (old && capCapacity >= need) return old;
      if (old && old.parent) old.parent.remove(old);
      const mesh = new THREE.InstancedMesh(geom, mat, cap);
      mesh.frustumCulled = false;
      if (mesh.instanceMatrix && typeof THREE.DynamicDrawUsage === "number") {
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      }
      allocCapColors(mesh, cap, 0x2c2c32);
      mesh.count = 0;
      mesh.visible = false;
      mesh.raycast = function () {};
      mesh.userData.v3ProductCap = true;
      g.add(mesh);
      return mesh;
    }
    if (!capShellMat) capShellMat = makeCapMaterial("shell");
    if (!capSeamMat) capSeamMat = makeCapMaterial("seam");
    if (!capGrooveMat) capGrooveMat = makeCapMaterial("groove");
    const rebuild = !capShellMesh || capCapacity < need;
    capShellMesh = make(capShellGeom, capShellMat, capShellMesh);
    capSeamMesh = make(capSeamGeom, capSeamMat, capSeamMesh);
    capGrooveMesh = make(capGrooveGeom, capGrooveMat, capGrooveMesh);
    if (rebuild) capCapacity = cap;
    return true;
  }

  function shadeHex(hex, f) {
    const h = hex >>> 0;
    const r = Math.max(0, Math.min(255, Math.round(((h >> 16) & 255) * f)));
    const g = Math.max(0, Math.min(255, Math.round(((h >> 8) & 255) * f)));
    const b = Math.max(0, Math.min(255, Math.round((h & 255) * f)));
    return (r << 16) | (g << 8) | b;
  }

  function jointHighlightHex(jointIndex) {
    if (window.selectedJointIndex === jointIndex) return 0xef4444;
    const handle = (window.jointMeshes || [])[jointIndex];
    const ud = handle && handle.userData;
    if (ud && typeof ud._v3MeasHL === "number") return ud._v3MeasHL;
    const mat = handle && handle.material;
    const m0 = Array.isArray(mat) ? mat[0] : mat;
    if (m0 && m0.emissive && (m0.emissiveIntensity || 0) > 0.2 && typeof m0.emissive.getHex === "function") {
      return m0.emissive.getHex();
    }
    return 0;
  }

  function capBaseHex(role) {
    const type = role === "top" ? "topCap" : "sideCap";
    const code = (typeof window.getPartTypeMaterial === "function")
      ? window.getPartTypeMaterial(type)
      : "IRON";
    const map = window.MATERIAL_COLOR || {};
    if (code === "BS" && typeof map.BS === "number") return map.BS;
    if (code === "SUS" && typeof map.SUS === "number") return map.SUS;
    return 0x2c2c32;
  }

  function capHexFor(jointIndex, role, part) {
    const hl = jointHighlightHex(jointIndex);
    if (hl) return part === "shell" ? hl : shadeHex(hl, part === "groove" ? 0.45 : 0.62);
    const base = capBaseHex(role);
    if (part === "seam") return shadeHex(base, 0.38);
    if (part === "groove") return shadeHex(base, 0.22);
    return base;
  }

  function pushCap(list, w, dx, dy, dz, along, hex, extraX) {
    const q = quatFromDir(dx, dy, dz);
    if (!q) return;
    if (extraX && _capQuatX) {
      _capQuat.copy(q).multiply(_capQuatX);
      list.push({
        x: w.x + dx * along,
        y: w.y + dy * along,
        z: w.z + dz * along,
        qx: _capQuat.x, qy: _capQuat.y, qz: _capQuat.z, qw: _capQuat.w,
        hex: hex,
      });
      return;
    }
    list.push({
      x: w.x + dx * along,
      y: w.y + dy * along,
      z: w.z + dz * along,
      qx: q.x, qy: q.y, qz: q.z, qw: q.w,
      hex: hex,
    });
  }

  function writeCapInstances(mesh, items) {
    if (!mesh) return;
    const n = items.length;
    mesh.count = n;
    mesh.visible = n > 0;
    for (let i = 0; i < n; i++) {
      const it = items[i];
      _capPos.set(it.x, it.y, it.z);
      _capQuat.set(it.qx, it.qy, it.qz, it.qw);
      _capMtx.compose(_capPos, _capQuat, _capScl);
      mesh.setMatrixAt(i, _capMtx);
      _capCol.setHex(it.hex);
      mesh.setColorAt(i, _capCol);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function placeCaps(prod) {
    const THREE = T();
    if (!THREE || !prod) {
      hideCapMeshes();
      return;
    }
    const hint = ensureCapGeoms();
    capTemps();
    const js = window.joints || [];
    const hasTop = typeof prod.jointHasTopCap === "function"
      ? function (i) { return prod.jointHasTopCap(i); }
      : function () { return false; };
    const hasSide = typeof prod.jointHasSideCap === "function"
      ? function (i, ax, side) { return prod.jointHasSideCap(i, ax, side); }
      : function () { return false; };
    const shells = [];
    const seams = [];
    const grooves = [];
    const faces = [["x", "min", -1, 0, 0], ["x", "max", 1, 0, 0], ["z", "min", 0, 0, -1], ["z", "max", 0, 0, 1]];
    for (let i = 0; i < js.length; i++) {
      const w = prod.getJointWorld(i);
      if (!w) continue;
      if (hasTop(i)) {
        pushCap(shells, w, 0, 1, 0, 0, capHexFor(i, "top", "shell"), false);
        pushCap(seams, w, 0, 1, 0, hint.alongSeam, capHexFor(i, "top", "seam"), true);
        pushCap(grooves, w, 0, 1, 0, hint.alongGroove, capHexFor(i, "top", "groove"), false);
      }
      for (let f = 0; f < faces.length; f++) {
        const row = faces[f];
        if (!hasSide(i, row[0], row[1])) continue;
        pushCap(shells, w, row[2], row[3], row[4], 0, capHexFor(i, "side", "shell"), false);
        pushCap(seams, w, row[2], row[3], row[4], hint.alongSeam, capHexFor(i, "side", "seam"), true);
      }
    }
    const need = Math.max(shells.length, seams.length, grooves.length, 1);
    if (!ensureCapInstanced(need)) return;
    writeCapInstances(capShellMesh, shells);
    writeCapInstances(capSeamMesh, seams);
    writeCapInstances(capGrooveMesh, grooves);
  }

  function exportCapSnapshot() {
    const groups = [];
    const hint = capGeomHint || ensureCapGeoms();
    function dump(mesh, kind) {
      if (!mesh || !mesh.count) return;
      const n = mesh.count;
      const matrices = new Array(n * 16);
      const colors = new Array(n * 3);
      for (let i = 0; i < n; i++) {
        mesh.getMatrixAt(i, _capMtx);
        _capMtx.toArray(matrices, i * 16);
        if (mesh.instanceColor) {
          _capCol.fromBufferAttribute(mesh.instanceColor, i);
          colors[i * 3] = _capCol.r;
          colors[i * 3 + 1] = _capCol.g;
          colors[i * 3 + 2] = _capCol.b;
        } else {
          colors[i * 3] = 0.17;
          colors[i * 3 + 1] = 0.17;
          colors[i * 3 + 2] = 0.20;
        }
      }
      groups.push({
        kind: kind,
        mat: "IRON",
        count: n,
        matrices: matrices,
        colors: colors,
        geomHint: hint,
      });
    }
    capTemps();
    dump(capShellMesh, "capShell");
    dump(capSeamMesh, "capSeam");
    dump(capGrooveMesh, "capGroove");
    return groups;
  }

  function applyBoards(prod) {
    if (!prod) return;
    function restyle(list) {
      if (!Array.isArray(list)) return;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const mesh = item && item.mesh;
        const j4 = item && item.j4;
        if (!mesh || !j4 || j4.length !== 4) continue;
        const pts = [];
        for (let k = 0; k < 4; k++) {
          const w = prod.getJointWorld(j4[k]);
          if (!w) { pts.length = 0; break; }
          pts.push(w);
        }
        if (pts.length !== 4) continue;
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let k = 0; k < 4; k++) {
          minX = Math.min(minX, pts[k].x); maxX = Math.max(maxX, pts[k].x);
          minY = Math.min(minY, pts[k].y); maxY = Math.max(maxY, pts[k].y);
          minZ = Math.min(minZ, pts[k].z); maxZ = Math.max(maxZ, pts[k].z);
        }
        // boards.js は実寸 BoxGeometry を持つ。製品AABBを scale に乗せて寸法を壊さない。
        // 位置だけ製品ワールドの4点中心へ移し、既存の幅・奥行・厚み定義を維持する。
        mesh.position.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
        mesh.scale.set(1, 1, 1);
      }
    }
    restyle(window.shelves);
    restyle(window.panels);
  }

  function applyProductMatrices() {
    const p = pool();
    const prod = api();
    if (!p) return;
    if (!isEnabled() || !prod) {
      p.productPreviewApplied = false;
      clearCaps();
      lastStatus = { enabled: false, ok: true, conflict: 0, residual: 0 };
      if (window.v3Pushrod && typeof window.v3Pushrod.syncMeshes === "function") {
        window.v3Pushrod.syncMeshes();
      }
      updateBadge();
      return;
    }
    const status = prod.getDrawStatus ? prod.getDrawStatus() : { ok: false, components: [] };
    lastStatus = {
      enabled: true,
      ok: !!status.ok,
      conflict: (status.components || []).filter(function (c) { return c.conflict; }).length,
      residual: Math.max(status.residualX || 0, status.residualY || 0, status.residualZ || 0),
    };
    const THREE = T();
    if (!THREE || typeof p.composeInstance !== "function") {
      updateBadge();
      return;
    }

    const jointMeshes = window.jointMeshes || [];
    for (let i = 0; i < jointMeshes.length; i++) {
      const h = jointMeshes[i];
      const w = prod.getJointWorld(i);
      if (!h || !w) continue;
      const sy = jbYHalf() / CAD_JB_R;
      const sx = JB_HORZ_R / CAD_JB_R;
      applyHandle(h, w.x, w.y, w.z, 0, 0, 0, 1, sx, sy, sx);
    }

    const beams = window.beams || [];
    for (let i = 0; i < beams.length; i++) {
      const item = beams[i];
      if (!item || !item.mesh) continue;
      const cyl = prod.cylinderOf(item, "beam");
      if (cyl) applyCylinder(item.mesh, cyl);
    }
    const poles = window.poles || [];
    for (let i = 0; i < poles.length; i++) {
      const item = poles[i];
      if (!item || !item.mesh) continue;
      const cyl = prod.cylinderOf(item, "pole");
      if (cyl) applyCylinder(item.mesh, cyl);
    }

    const legs = window.legs || [];
    const baseH = Number(window.LEG_BASE_H) || 5;
    const coneH = Number(window.LEG_CONE_H) || 7.9;
    const total = baseH + coneH;
    const qI = { x: 0, y: 0, z: 0, w: 1 };
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      const group = leg && leg.mesh;
      if (!group) continue;
      let jidx = -1;
      if (typeof window.resolveLegJointIndex === "function") jidx = window.resolveLegJointIndex(leg);
      else if (typeof leg.jointIndex === "number") jidx = leg.jointIndex;
      const w = prod.getJointWorld(jidx);
      if (!w) continue;
      if (group.userData && group.userData.v3Leveling && window.v3LevelingFoot) {
        group.position.set(w.x, w.y, w.z);
        window.v3LevelingFoot.placeAtJoint(leg, jidx);
        continue;
      }
      const floorY = w.y - floorToCenter();
      const base = group.userData && group.userData.v3LegBase;
      const cone = group.userData && group.userData.v3LegCone;
      const baseY = floorY + baseH / 2;
      const coneY = baseY + baseH / 2 + coneH / 2;
      if (base) applyHandle(base, w.x, baseY, w.z, qI.x, qI.y, qI.z, qI.w, 1, 1, 1);
      if (cone) applyHandle(cone, w.x, coneY, w.z, qI.x, qI.y, qI.z, qI.w, 1, 1, 1);
      void total;
    }
    if (window.v3Pushrod && typeof window.v3Pushrod.syncMeshes === "function") {
      window.v3Pushrod.syncMeshes();
    }

    placeCaps(prod);
    applyBoards(prod);
    p.productPreviewApplied = true;
    updateBadge();
  }

  function inspectMeshes() {
    const prod = api();
    if (!prod) return { ok: false, reason: "no-product-api" };
    const status = prod.getDrawStatus();
    const beams = window.beams || [];
    const poles = window.poles || [];
    const js = window.joints || [];
    const beamBoxes = [];
    const poleBoxes = [];
    for (let i = 0; i < beams.length; i++) {
      const cyl = prod.cylinderOf(beams[i], "beam");
      const box = prod.aabbOfCylinder(cyl);
      if (box) beamBoxes.push({ index: i, cyl: cyl, box: box });
    }
    for (let i = 0; i < poles.length; i++) {
      const cyl = prod.cylinderOf(poles[i], "pole");
      const box = prod.aabbOfCylinder(cyl);
      if (box) poleBoxes.push({ index: i, cyl: cyl, box: box });
    }
    const jointBoxes = [];
    for (let i = 0; i < js.length; i++) {
      const box = prod.jointMeshBox(i);
      if (box) jointBoxes.push({ index: i, box: box, world: prod.getJointWorld(i) });
    }
    return {
      ok: !!(status && status.ok),
      status: status,
      pipeOd: PIPE_OD,
      jbHorz: JB_HORZ,
      jbVert: jbYHalf() * 2,
      beams: beamBoxes,
      poles: poleBoxes,
      joints: jointBoxes,
    };
  }

  function unionAxis(boxes, axis) {
    let lo = Infinity;
    let hi = -Infinity;
    const minK = "min" + axis;
    const maxK = "max" + axis;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i].box || boxes[i];
      if (!b) continue;
      lo = Math.min(lo, b[minK]);
      hi = Math.max(hi, b[maxK]);
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
    return hi - lo;
  }

  function badgeEl() {
    if (typeof document === "undefined") return null;
    let el = document.getElementById("v3-product-draw-badge");
    if (el) return el;
    el = document.createElement("div");
    el.id = "v3-product-draw-badge";
    el.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:80;padding:4px 8px;border-radius:6px;font:12px/1.4 sans-serif;background:#0f172a;color:#e2e8f0;pointer-events:none;display:none;";
    if (document.body) document.body.appendChild(el);
    return el;
  }

  function updateBadge() {
    const el = badgeEl();
    if (!el) return;
    if (!lastStatus.enabled) {
      el.style.display = "none";
      return;
    }
    el.style.display = "block";
    if (lastStatus.ok) {
      el.textContent = "製品実寸描画 ON（残差 " + Number(lastStatus.residual).toFixed(1) + "mm）";
      el.style.background = "#14532d";
    } else {
      el.textContent = "製品実寸描画 一部未確定（CAD描画混在）。構造物との正確な位置関係は検証できません。残差 " + Number(lastStatus.residual).toFixed(1) + "mm";
      el.style.background = "#7c2d12";
    }
  }

  function wrapPool() {
    const p = pool();
    if (!p || wrapped || typeof p.sync !== "function") return;
    const orig = p.sync;
    p.sync = function (force) {
      orig.call(p, force);
      applyProductMatrices();
    };
    wrapped = true;
  }

  window.v3ProductDraw = {
    isEnabled: isEnabled,
    displayJoint: displayJoint,
    previewVisual: previewVisual,
    inspectMeshes: inspectMeshes,
    unionAxis: unionAxis,
    applyNow: applyProductMatrices,
    exportCapSnapshot: exportCapSnapshot,
    lastStatus: function () { return lastStatus; },
    PIPE_OD: PIPE_OD,
    JB_HORZ: JB_HORZ,
    PIPE_SCALE: PIPE_SCALE,
    SIDECAP: SIDECAP,
    TOPCAP_H: TOPCAP_H,
    TOPCAP_R: TOPCAP_R,
    mountFaceFromCenter: mountFaceFromCenter,
    visualPipeLength: visualPipeLength,
  };

  wrapPool();
  if (typeof window.addEventListener === "function") {
    window.addEventListener("load", wrapPool);
  }
})();
