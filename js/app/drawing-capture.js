// =========================================================
// 図面用 3D キャプチャ（ソリッド表示）
// - 既存 scene / rackGroup / InstancedMesh を再利用する
// - 図面専用モデルは作らない
// - メインカメラ・選択・材質・CAD renderer は恒久変更しない
// =========================================================
(function () {
  const SEL_HEX = {
    0xef4444: 1,
    0x00ff00: 1,
    0x38bdf8: 1,
  };
  const POOL_CYL_R = 4;
  const PRODUCT_CYL_R = 6.5;
  const perfLog = [];

  function pushPerf(row) {
    const item = Object.assign({ t: Date.now() }, row || {});
    perfLog.push(item);
    if (perfLog.length > 40) perfLog.shift();
    window.__crDrawPerf = perfLog;
  }

  function boxFromRack() {
    const THREERef = window.THREE;
    const box = new THREERef.Box3();
    const joints = window.joints || [];
    if (!joints.length) {
      box.set(new THREERef.Vector3(-200, 0, -200), new THREERef.Vector3(200, 200, 200));
      return box;
    }
    joints.forEach(function (j) {
      if (j) box.expandByPoint(new THREERef.Vector3(j.x, j.y, j.z));
    });
    try {
      const worlds = exportWorldJoints();
      worlds.forEach(function (j) {
        if (j && Number.isFinite(j.x) && Number.isFinite(j.y) && Number.isFinite(j.z)) {
          box.expandByPoint(new THREERef.Vector3(j.x, j.y, j.z));
        }
      });
    } catch (eWorldBox) {}
    const legs = window.legs || [];
    legs.forEach(function (lg) {
      const j = joints[lg && lg.jointIndex];
      if (!j) return;
      const contact = (window.v3LevelingFoot && typeof window.v3LevelingFoot.contactFromJbCenterMm === "function")
        ? window.v3LevelingFoot.contactFromJbCenterMm(lg)
        : 22;
      box.expandByPoint(new THREERef.Vector3(j.x, j.y - contact, j.z));
    });
    if (window.v3LevelingFoot && typeof window.v3LevelingFoot.expandBox === "function") {
      window.v3LevelingFoot.expandBox(box, THREERef);
    }
    if (window.v3Pushrod && typeof window.v3Pushrod.expandBox === "function") {
      window.v3Pushrod.expandBox(box, THREERef);
    } else if (window.v3Pushrod && typeof window.v3Pushrod.maxPadY === "function") {
      const padY = window.v3Pushrod.maxPadY();
      if (Number.isFinite(padY)) {
        const js0 = joints[0];
        box.expandByPoint(new THREERef.Vector3(js0 ? js0.x : 0, padY, js0 ? js0.z : 0));
      }
    }
    box.expandByScalar(PRODUCT_CYL_R + 8);
    return box;
  }

  function hideOverlays() {
    const hidden = [];
    const scene = window.scene;
    if (!scene) return hidden;
    scene.traverse(function (obj) {
      if (!obj || obj.visible === false) return;
      if (obj.isInstancedMesh || obj.isMesh && obj.userData && obj.userData.v3InstancedRoot) return;
      const ud = obj.userData || {};
      const n = String(obj.name || "");
      const nl = n.toLowerCase();
      const type = String(obj.type || "");
      const isOverlayLine = obj.isGridHelper || obj.isAxesHelper || type === "GridHelper" || type === "AxesHelper"
        || (obj.parent === scene && (obj.isLine || obj.isLineSegments || type === "Line" || type === "LineSegments"));
      if (
        isOverlayLine ||
        n === "__v3SelOutline" ||
        ud.v3Gizmo ||
        ud.v3Measure ||
        ud.v3Hud ||
        ud.v3Dim ||
        ud.v3UserAxis ||
        ud.isPreview ||
        nl.indexOf("gizmo") >= 0 ||
        nl.indexOf("measure") >= 0 ||
        nl.indexOf("preview") >= 0 ||
        nl.indexOf("grid") >= 0
      ) {
        hidden.push(obj);
        obj.visible = false;
      }
    });
    ["grid25", "grid50", "grid100", "grid200", "groundRingMesh"].forEach(function (name) {
      const obj = window[name];
      if (obj && obj.visible) {
        hidden.push(obj);
        obj.visible = false;
      }
    });
    return hidden;
  }

  function muteSelection(scene) {
    const saved = [];
    if (!scene) return saved;
    scene.traverse(function (obj) {
      const mats = obj && obj.material;
      const list = Array.isArray(mats) ? mats : (mats ? [mats] : []);
      list.forEach(function (mat) {
        if (!mat || !mat.emissive || typeof mat.emissive.getHex !== "function") return;
        const hex = mat.emissive.getHex();
        if (!SEL_HEX[hex]) return;
        saved.push({ mat: mat, hex: hex, intensity: mat.emissiveIntensity });
        mat.emissive.setHex(0x000000);
        if (typeof mat.emissiveIntensity === "number") mat.emissiveIntensity = 0;
      });
    });
    return saved;
  }

  function restoreSelection(saved) {
    saved.forEach(function (item) {
      try {
        item.mat.emissive.setHex(item.hex);
        if (typeof item.mat.emissiveIntensity === "number") item.mat.emissiveIntensity = item.intensity;
      } catch (e) {}
    });
  }

  function withProductThickness(fn) {
    const saved = [];
    const ratio = PRODUCT_CYL_R / POOL_CYL_R;
    function bump(list) {
      (list || []).forEach(function (item) {
        const m = item && item.mesh;
        if (!m || !m.scale) return;
        saved.push({ m: m, x: m.scale.x, y: m.scale.y, z: m.scale.z });
        m.scale.x *= ratio;
        m.scale.z *= ratio;
      });
    }
    bump(window.beams);
    bump(window.poles);
    const pool = window.v3InstancePool;
    if (pool && typeof pool.sync === "function") pool.sync(true);
    try {
      return fn();
    } finally {
      saved.forEach(function (s) {
        try { s.m.scale.set(s.x, s.y, s.z); } catch (e) {}
      });
      if (pool && typeof pool.sync === "function") pool.sync(true);
    }
  }

  function withCaptureMaterials(scene, fn) {
    const swapped = [];
    const colorChart = !!window.isColorChartOn;
    if (scene) {
      scene.traverse(function (obj) {
        if (!obj || !obj.isInstancedMesh || !obj.material) return;
        const old = obj.material;
        if (!old || typeof old.clone !== "function") return;
        let neu;
        if (colorChart && window.THREE && window.THREE.MeshBasicMaterial) {
          neu = new window.THREE.MeshBasicMaterial({ color: 0xffffff });
        } else {
          neu = old.clone();
          const matCode = (obj.userData && obj.userData.v3PoolMat) || "IRON";
          if (typeof window.applyMaterialFinish === "function") {
            window.applyMaterialFinish(neu, matCode);
          }
        }
        neu.flatShading = false;
        neu.wireframe = false;
        neu.transparent = false;
        neu.opacity = 1;
        neu.depthTest = true;
        neu.depthWrite = true;
        neu.needsUpdate = true;
        obj.material = neu;
        swapped.push({ obj: obj, old: old, neu: neu });
      });
    }
    try {
      return fn();
    } finally {
      swapped.forEach(function (s) {
        try { s.obj.material = s.old; } catch (e) {}
        try { if (s.neu && s.neu.dispose) s.neu.dispose(); } catch (e2) {}
      });
    }
  }

  function addStudioLights(scene, THREERef, center, size, colorChart) {
    const group = new THREERef.Group();
    group.name = "__crDrawLights";
    const hemi = new THREERef.HemisphereLight(0xffffff, colorChart ? 0xe8e8ea : 0x8a8680, colorChart ? 1.05 : 0.52);
    group.add(hemi);
    const key = new THREERef.DirectionalLight(0xffffff, colorChart ? 0.95 : 0.62);
    key.position.set(center.x + size.x * 0.85, center.y + size.y * 1.7, center.z + size.z * 0.55);
    group.add(key);
    const fill = new THREERef.DirectionalLight(0xffffff, colorChart ? 0.62 : 0.28);
    fill.position.set(center.x - size.x * 1.1, center.y + size.y * 0.45, center.z - size.z * 0.4);
    group.add(fill);
    const rim = new THREERef.DirectionalLight(0xfffaf4, colorChart ? 0.32 : 0.12);
    rim.position.set(center.x - size.x * 0.15, center.y + size.y * 0.9, center.z + size.z * 1.2);
    group.add(rim);
    scene.add(group);
    return group;
  }

  function removeStudioLights(scene, group) {
    if (!group) return;
    if (group.parent) group.parent.remove(group);
    group.traverse(function (obj) {
      if (obj && typeof obj.dispose === "function") {
        try { obj.dispose(); } catch (e) {}
      }
    });
  }

  function getOffscreenRenderer(THREERef, w, h) {
    if (!window.__crDrawOff || !window.__crDrawOff.renderer) {
      const canvas = document.createElement("canvas");
      const renderer = new THREERef.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
      renderer.sortObjects = true;
      if (THREERef.SRGBColorSpace && renderer.outputColorSpace !== undefined) {
        renderer.outputColorSpace = THREERef.SRGBColorSpace;
      } else if (typeof THREERef.sRGBEncoding === "number") {
        renderer.outputEncoding = THREERef.sRGBEncoding;
      }
      if (typeof THREERef.ACESFilmicToneMapping === "number") {
        renderer.toneMapping = THREERef.ACESFilmicToneMapping;
        renderer.toneMappingExposure = window.isColorChartOn ? 1.22 : 1.12;
      }
      window.__crDrawOff = { renderer: renderer, canvas: canvas };
    }
    const renderer = window.__crDrawOff.renderer;
    const colorChart = !!window.isColorChartOn;
    if (colorChart && THREERef.NoToneMapping != null) {
      renderer.toneMapping = THREERef.NoToneMapping;
      renderer.toneMappingExposure = 1;
    } else if (typeof THREERef.ACESFilmicToneMapping === "number") {
      renderer.toneMapping = THREERef.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1.5));
    renderer.setSize(w, h, false);
    return renderer;
  }

  function hideOrphanInstances(box, THREERef) {
    const restored = [];
    const scene = window.scene;
    if (!scene || !box || !THREERef) return restored;
    const pad = 90;
    const minx = box.min.x - pad;
    const miny = box.min.y - pad;
    const minz = box.min.z - pad;
    const maxx = box.max.x + pad;
    const maxy = box.max.y + pad;
    const maxz = box.max.z + pad;
    const mtx = new THREERef.Matrix4();
    const pos = new THREERef.Vector3();
    const quat = new THREERef.Quaternion();
    const scl = new THREERef.Vector3();
    const zero = new THREERef.Matrix4().makeScale(0, 0, 0);
    scene.traverse(function (obj) {
      if (!obj || !obj.isInstancedMesh || !obj.count) return;
      let dirty = false;
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, mtx);
        mtx.decompose(pos, quat, scl);
        if (pos.x < minx || pos.x > maxx || pos.y < miny || pos.y > maxy || pos.z < minz || pos.z > maxz) {
          restored.push({ mesh: obj, index: i, mtx: mtx.clone() });
          obj.setMatrixAt(i, zero);
          dirty = true;
        }
      }
      if (dirty) obj.instanceMatrix.needsUpdate = true;
    });
    return restored;
  }

  function restoreOrphanInstances(saved) {
    (saved || []).forEach(function (item) {
      try {
        item.mesh.setMatrixAt(item.index, item.mtx);
        item.mesh.instanceMatrix.needsUpdate = true;
      } catch (e) {}
    });
  }

  function viewApi() {
    return window.v3DrawingView;
  }

  function sessionView() {
    return window.__crDrawCam || null;
  }

  function storeSessionView(view) {
    window.__crDrawCam = view;
    return view;
  }

  function boxPlain(box) {
    return {
      min: { x: box.min.x, y: box.min.y, z: box.min.z },
      max: { x: box.max.x, y: box.max.y, z: box.max.z },
    };
  }

  function measureNdc(cam, box, THREERef) {
    const corners = [];
    const xs = [box.min.x, box.max.x];
    const ys = [box.min.y, box.max.y];
    const zs = [box.min.z, box.max.z];
    xs.forEach(function (x) {
      ys.forEach(function (y) {
        zs.forEach(function (z) {
          corners.push(new THREERef.Vector3(x, y, z));
        });
      });
    });
    const ndc = new THREERef.Vector3();
    let m = 0;
    corners.forEach(function (p) {
      ndc.copy(p).project(cam);
      m = Math.max(m, Math.abs(ndc.x), Math.abs(ndc.y));
    });
    return m || 1;
  }

  function applyDrawCamera(cam, box, THREERef, viewIn, aspect, refineFit) {
    const math = viewApi();
    const plain = boxPlain(box);
    let view = math
      ? math.normalize(viewIn, plain, aspect)
      : { theta: Math.PI / 4, phi: 1.1, radius: 1800, zoom: 1, fitRadius: 1800, target: box.getCenter(new THREERef.Vector3()), preset: "iso", aspect: aspect };
    if (math && (!viewIn || viewIn.fitRadius == null) && (view.preset !== "free" || !viewIn)) {
      view = math.fitKeepAngle(view, plain, aspect);
    }
    function place(v) {
      const pose = math ? math.cameraPose(v) : null;
      const p = pose ? pose.position : { x: 0, y: 0, z: 0 };
      const t = pose ? pose.target : v.target;
      cam.fov = (math && math.FOV_DEG) || 30;
      cam.aspect = aspect || v.aspect || 1.6;
      cam.position.set(p.x, p.y, p.z);
      if (Math.abs((pose && pose.offset.y) || 0) / Math.max(1, v.radius) > 0.98) {
        cam.up.set(0, 0, ((pose && pose.offset.y) || 1) > 0 ? -1 : 1);
      } else {
        cam.up.set(0, 1, 0);
      }
      cam.lookAt(t.x, t.y, t.z);
      cam.near = Math.max(1, v.radius / 220);
      cam.far = v.radius * 28;
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
    }
    place(view);
    let ndcMax = measureNdc(cam, box, THREERef);
    const targetNdc = (math && math.FIT_NDC) || 0.86;
    if (refineFit && Math.abs(view.zoom - 1) < 0.02 && ndcMax > 0.001) {
      view.fitRadius = view.radius * (ndcMax / targetNdc);
      view.zoom = 1;
      view.radius = view.fitRadius;
      place(view);
      ndcMax = measureNdc(cam, box, THREERef);
    }
    return { view: view, ndcMax: ndcMax, size: box.getSize(new THREERef.Vector3()), center: box.getCenter(new THREERef.Vector3()) };
  }

  function captureView(kind, width, height, opts) {
    const scene = window.scene;
    const mainCam = window.camera;
    const cadRenderer = window.renderer;
    if (!scene || !mainCam || !window.THREE) return "";

    const options = opts && typeof opts === "object" ? opts : {};
    const preview = options.quality === "preview";
    const w = Math.max(preview ? 320 : 960, Math.round(width || (preview ? 720 : 2000)));
    const h = Math.max(preview ? 200 : 600, Math.round(height || (preview ? 450 : 1250)));
    const THREERef = window.THREE;
    const box = boxFromRack();
    const aspect = w / h;

    const cam = mainCam.clone();
    cam.aspect = aspect;
    const framed = applyDrawCamera(cam, box, THREERef, options.view || sessionView(), aspect, !!options.refineFit);
    storeSessionView(framed.view);

    const pool = window.v3InstancePool;
    if (pool && typeof pool.sync === "function") pool.sync(true);

    const hidden = hideOverlays();
    const orphans = hideOrphanInstances(box, THREERef);
    const muted = muteSelection(scene);
    try { window.v3Pushrod && window.v3Pushrod.setRangeVisible && window.v3Pushrod.setRangeVisible(false); } catch (eRod) {}
    const prevBg = scene.background;
    const paperBg = 0xffffff;
    scene.background = new THREERef.Color(paperBg);
    const lightGroup = addStudioLights(scene, THREERef, framed.center, framed.size, !!window.isColorChartOn);
    const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();

    let url = "";
    function renderOnce(quality) {
      const jpeg = quality === "preview" ? 0.55 : 0.92;
      try {
        const off = getOffscreenRenderer(THREERef, w, h);
        if (window.isColorChartOn && THREERef.NoToneMapping != null) {
          off.toneMapping = THREERef.NoToneMapping;
          off.toneMappingExposure = 1;
        } else if (typeof THREERef.ACESFilmicToneMapping === "number") {
          off.toneMapping = THREERef.ACESFilmicToneMapping;
          off.toneMappingExposure = 1.12;
        }
        off.setPixelRatio(quality === "preview" ? 1 : Math.min(2, window.devicePixelRatio || 1.5));
        off.setSize(w, h, false);
        off.setClearColor(paperBg, 1);
        const tR0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        off.render(scene, cam);
        const tR1 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        const data = off.domElement.toDataURL("image/jpeg", jpeg);
        const tR2 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        pushPerf({
          quality: quality,
          w: w,
          h: h,
          msSetup: tR0 - t0,
          msRender: tR1 - tR0,
          msJpeg: tR2 - tR1,
          bytes: data.length,
        });
        return data;
      } catch (err) {
        console.warn("[drawing-capture] offscreen failed, fallback", err);
        try {
          if (cadRenderer) {
            const prevPr = cadRenderer.getPixelRatio();
            const prevSize = new THREERef.Vector2();
            cadRenderer.getSize(prevSize);
            cadRenderer.setPixelRatio(1);
            cadRenderer.setSize(w, h, false);
            cadRenderer.render(scene, cam);
            const data = cadRenderer.domElement.toDataURL("image/jpeg", jpeg);
            cadRenderer.setPixelRatio(prevPr || 1);
            if (window.viewEl) {
              cadRenderer.setSize(Math.max(1, window.viewEl.clientWidth), Math.max(1, window.viewEl.clientHeight), false);
            } else {
              cadRenderer.setSize(prevSize.x || 800, prevSize.y || 600, false);
            }
            return data;
          }
        } catch (err2) {
          console.warn("[drawing-capture] fallback failed", err2);
        }
      }
      return "";
    }

    if (preview) {
      url = renderOnce("preview");
    } else {
      withProductThickness(function () {
        withCaptureMaterials(scene, function () {
          url = renderOnce("high");
        });
      });
    }

    scene.background = prevBg;
    removeStudioLights(scene, lightGroup);
    restoreSelection(muted);
    restoreOrphanInstances(orphans);
    hidden.forEach(function (obj) { obj.visible = true; });
    try { window.v3Pushrod && window.v3Pushrod.setRangeVisible && window.v3Pushrod.setRangeVisible(true); } catch (eRod2) {}
    try {
      if (cadRenderer) cadRenderer.render(scene, mainCam);
    } catch (e) {}
    if (options.asObject) {
      return {
        image: url,
        view: viewApi() ? viewApi().serialize(framed.view) : framed.view,
        overflow: framed.ndcMax > 1.02,
        ndcMax: framed.ndcMax,
        quality: preview ? "preview" : "high",
      };
    }
    return url;
  }

  function lengthOf(item) {
    if (typeof window.getBeamNominalLengthMmSafe === "function") {
      const n = window.getBeamNominalLengthMmSafe(item);
      if (n > 0) return n;
    }
    const n = Number(item && item.lengthMm);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function addCount(map, key, row) {
    const cur = map.get(key);
    if (cur) cur.qty += row.qty;
    else map.set(key, row);
  }

  function buildModelBom() {
    const map = new Map();
    const matOf = function (item, fallback) {
      const raw = (item && item.material) || fallback || "IRON";
      return typeof window.normalizeMaterial === "function" ? window.normalizeMaterial(raw) : raw;
    };
    (window.beams || []).forEach(function (b) {
      if (!b) return;
      const len = lengthOf(b);
      const mat = matOf(b, "IRON");
      const key = "Beam|" + len + "|" + mat;
      addCount(map, key, {
        key: "beam_" + len,
        kind: "Beam",
        name: "Beam " + (window.v3DrawingMath ? window.v3DrawingMath.formatDesignMm(len) : len) + "mm",
        lengthMm: len,
        material: mat,
        qty: 1,
      });
    });
    (window.poles || []).forEach(function (p) {
      if (!p) return;
      const len = lengthOf(p);
      const mat = matOf(p, "IRON");
      const key = "Pole|" + len + "|" + mat;
      addCount(map, key, {
        key: "pole_" + len,
        kind: "Pole",
        name: "Pole " + (window.v3DrawingMath ? window.v3DrawingMath.formatDesignMm(len) : len) + "mm",
        lengthMm: len,
        material: mat,
        qty: 1,
      });
    });
    const joints = window.joints || [];
    const jointCount = joints.filter(Boolean).length;
    if (jointCount) {
      const mat = matOf(joints.find(Boolean), "IRON");
      addCount(map, "JointBall|" + mat, {
        key: "jointBall",
        kind: "JointBall",
        name: "JointBall",
        lengthMm: null,
        material: mat,
        qty: jointCount,
      });
    }
    const legs = window.legs || [];
    if (legs.length) {
      const counted = (window.v3LevelingFoot && typeof window.v3LevelingFoot.countParts === "function")
        ? window.v3LevelingFoot.countParts(legs)
        : { leg: legs.length, levelingFootA: 0, levelingFootB: 0 };
      if (counted.leg) {
        const std = legs.find(function (lg) { return !(window.v3LevelingFoot && window.v3LevelingFoot.isLeveling(lg)); }) || legs[0];
        const mat = matOf(std, "IRON");
        addCount(map, "Leg|" + mat, {
          key: "leg",
          kind: "Leg",
          name: "Leg",
          lengthMm: std && std.lengthMm ? std.lengthMm : 16,
          material: mat,
          qty: counted.leg,
        });
      }
      if (counted.levelingFootA) {
        addCount(map, "levelingFootA|IRON", {
          key: "levelingFootA",
          kind: "LevelingFoot_Base",
          name: "LevelingFoot_Base",
          lengthMm: null,
          material: "IRON",
          qty: counted.levelingFootA,
        });
      }
      if (counted.levelingFootB) {
        addCount(map, "levelingFootB|IRON", {
          key: "levelingFootB",
          kind: "LevelingFoot_Extension",
          name: "LevelingFoot_Extension",
          lengthMm: null,
          material: "IRON",
          qty: counted.levelingFootB,
        });
      }
    }
    if (window.v3Pushrod && typeof window.v3Pushrod.countParts === "function") {
      const rods = window.v3Pushrod.countParts(joints);
      if (rods.pushrodS) {
        addCount(map, "pushrodS|IRON", {
          key: "pushrodS",
          kind: "Pushrod S",
          name: "Pushrod S",
          lengthMm: null,
          material: "IRON",
          qty: rods.pushrodS,
        });
      }
      if (rods.pushrodL) {
        addCount(map, "pushrodL|IRON", {
          key: "pushrodL",
          kind: "Pushrod L",
          name: "Pushrod L",
          lengthMm: null,
          material: "IRON",
          qty: rods.pushrodL,
        });
      }
    }
    return Array.from(map.values());
  }

  function exportLengthColors() {
    const map = {};
    const keys = [25, 50, 100, 150, 200, 300, 400, 500, 600, 800];
    if (typeof window.getLengthColor === "function") {
      keys.forEach(function (k) { map[String(k)] = window.getLengthColor(k); });
      map.order = window.getLengthColor(9999);
    }
    return map;
  }

  function exportFinishes() {
    return {
      IRON: { metalness: 0.10, roughness: 0.92, emissive: 0x000000, emissiveIntensity: 0 },
      BS: { metalness: 0.98, roughness: 0.15, emissive: 0xFFD700, emissiveIntensity: 0.4 },
      SUS: { metalness: 0.55, roughness: 0.45, emissive: 0x000000, emissiveIntensity: 0 },
      WOOD: { metalness: 0.0, roughness: 0.7, emissive: 0x000000, emissiveIntensity: 0 },
    };
  }

  function exportUsedLengths() {
    const map = exportLengthColors();
    const used = {};
    function addItem(item, lenFn) {
      if (!item) return;
      if (item.isCustom || item.isOrder) {
        used.order = map.order || "#7c3aed";
        return;
      }
      const len = typeof lenFn === "function" ? lenFn(item) : Number(item.lengthMm);
      if (!Number.isFinite(len) || len <= 0) return;
      const hex = typeof window.getLengthColor === "function" ? window.getLengthColor(len) : null;
      const keys = Object.keys(map);
      let key = "order";
      for (let i = 0; i < keys.length; i++) {
        if (keys[i] === "order") continue;
        if (Math.abs(Number(keys[i]) - len) <= 1e-3) {
          key = keys[i];
          break;
        }
      }
      used[key] = hex || map[key] || map.order;
    }
    (window.beams || []).forEach(function (b) { addItem(b, window.getBeamLength); });
    (window.poles || []).forEach(function (p) {
      addItem(p, function (item) {
        const cad = typeof window.getPoleLength === "function" ? window.getPoleLength(item) : Number(item && item.lengthMm);
        if (typeof window.getPoleColorLengthMm === "function") return window.getPoleColorLengthMm(item, cad);
        return Number(item && item.lengthMm) > 0 ? Number(item.lengthMm) : cad;
      });
    });
    const order = [25, 50, 100, 150, 200, 300, 400, 500, 600, 800].map(String);
    const rows = [];
    order.forEach(function (k) {
      if (used[k]) rows.push({ key: k, color: used[k], label: k + " mm" });
    });
    if (used.order) rows.push({ key: "order", color: used.order, label: "オーダー" });
    return rows;
  }

  function syncDrawingSource() {
    try {
      if (window.v3ProductDraw && typeof window.v3ProductDraw.applyNow === "function") {
        window.v3ProductDraw.applyNow();
      }
    } catch (eApply) {}
    try { window.v3Pushrod && window.v3Pushrod.syncMeshes && window.v3Pushrod.syncMeshes(); } catch (eSync) {}
    try { window.v3LevelingFoot && window.v3LevelingFoot.syncMeshes && window.v3LevelingFoot.syncMeshes(); } catch (eFoot) {}
  }

  function buildPreviewSnapshot() {
    const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    syncDrawingSource();
    const pool = window.v3InstancePool;
    const groups = pool && typeof pool.exportSnapshot === "function" ? pool.exportSnapshot() : [];
    const draw = window.v3ProductDraw;
    if (draw && typeof draw.exportCapSnapshot === "function") {
      const caps = draw.exportCapSnapshot() || [];
      for (let i = 0; i < caps.length; i++) groups.push(caps[i]);
    }
    if (window.v3Pushrod && typeof window.v3Pushrod.exportSnapshot === "function") {
      const rods = window.v3Pushrod.exportSnapshot() || [];
      for (let i = 0; i < rods.length; i++) groups.push(rods[i]);
    }
    if (window.v3LevelingFoot && typeof window.v3LevelingFoot.exportSnapshot === "function") {
      const feet = window.v3LevelingFoot.exportSnapshot() || [];
      for (let i = 0; i < feet.length; i++) groups.push(feet[i]);
    }
    if (window.v3ShelfProduct && typeof window.v3ShelfProduct.exportSnapshot === "function") {
      const shelves = window.v3ShelfProduct.exportSnapshot() || [];
      for (let i = 0; i < shelves.length; i++) groups.push(shelves[i]);
    }
    const box = boxFromRack();
    const snap = {
      box: boxPlain(box),
      colorChartOn: !!window.isColorChartOn,
      lengthColors: exportLengthColors(),
      usedLengths: exportUsedLengths(),
      materials: window.MATERIAL_COLOR || {},
      finishes: exportFinishes(),
      groups: groups,
    };
    const t1 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    let bytes = 0;
    groups.forEach(function (g) {
      bytes += ((g.matrices && g.matrices.length) || 0) + ((g.colors && g.colors.length) || 0);
    });
    pushPerf({ quality: "snapshot", msRender: t1 - t0, bytes: bytes, groups: groups.length });
    return snap;
  }

  function postToDrawingChannel(payload) {
    try {
      if (window.__crDrawChannel) window.__crDrawChannel.postMessage(payload);
    } catch (e) {}
  }

  function computeOverallFromCad() {
    const math = window.v3DrawingMath;
    const dims = computeDims();
    // span 芯々を外寸の初期値にしない（単独JBで W/D=0 になる）
    let overall = {
      W: null,
      D: null,
      H: null,
    };
    try {
      const computed = math && typeof math.computeRackOverall === "function"
        ? math.computeRackOverall({
            joints: window.joints || [],
            beams: window.beams || [],
            poles: window.poles || [],
            legs: window.legs || [],
          }, {
            beamEffective: function (b) {
              const nom = typeof window.getBeamNominalLengthMmSafe === "function"
                ? window.getBeamNominalLengthMmSafe(b)
                : Number(b && b.lengthMm);
              if (typeof window.getBeamEffectiveLengthMm === "function") return window.getBeamEffectiveLengthMm(nom);
              return nom;
            },
            poleNominal: function (p) {
              if (typeof window.getPoleLength === "function") return window.getPoleLength(p);
              return Number(p && p.lengthMm);
            },
            poleOuter: typeof window.calcPoleOuterHeightMm === "function"
              ? function (noms) { return window.calcPoleOuterHeightMm(noms); }
              : null,
            hasLeg: !!(window.legs && window.legs.length),
            legMm: typeof window.getLegHeightMm === "function" ? window.getLegHeightMm() : 0,
          })
        : null;
      if (computed) {
        if (computed.W != null) overall.W = computed.W;
        if (computed.D != null) overall.D = computed.D;
        if (computed.H != null) overall.H = computed.H;
        if (computed.Htext) overall.Htext = computed.Htext;
      }
    } catch (e) {}
    return { dims: dims, overall: overall };
  }

  function exportWorldJoints() {
    const js = window.joints || [];
    const prod = window.v3MeasureProduct;
    const out = new Array(js.length);
    for (let i = 0; i < js.length; i++) {
      const j = js[i];
      if (!j) {
        out[i] = null;
        continue;
      }
      let w = null;
      try {
        if (prod && typeof prod.getJointWorld === "function") w = prod.getJointWorld(i);
      } catch (eW) {
        w = null;
      }
      if (w && Number.isFinite(Number(w.x)) && Number.isFinite(Number(w.y)) && Number.isFinite(Number(w.z))) {
        out[i] = { x: Number(w.x), y: Number(w.y), z: Number(w.z) };
      } else {
        out[i] = { x: j.x, y: j.y, z: j.z };
      }
    }
    return out;
  }

  function computeOverallDatums() {
    const math = window.v3DrawingMath;
    const js = window.joints || [];
    const worldJs = exportWorldJoints();
    let minY = Infinity;
    let maxY = -Infinity;
    js.forEach(function (j) {
      if (!j || typeof j.y !== "number") return;
      if (j.y < minY) minY = j.y;
      if (j.y > maxY) maxY = j.y;
    });
    // 脚なし: JB下端（半高）。脚あり: 各脚の実接地面。共通グリッド床(-22)をラベルHに無理当てしない。
    const jbHalfY = (typeof window.getVerticalJbHalfMm === "function")
      ? Number(window.getVerticalJbHalfMm())
      : 9.1;
    const legList = window.legs || [];
    let y0 = null;
    if (isFinite(minY)) {
      if (!legList.length) {
        y0 = minY - (Number.isFinite(jbHalfY) && jbHalfY > 0 ? jbHalfY : 9.1);
      } else {
        y0 = (typeof window.getFloorYFromBottomJointMm === "function")
          ? window.getFloorYFromBottomJointMm(minY)
          : (minY - 22);
        legList.forEach(function (lg) {
          const j = js[lg && lg.jointIndex];
          if (!j) return;
          const contact = (window.v3LevelingFoot && typeof window.v3LevelingFoot.contactFromJbCenterMm === "function")
            ? window.v3LevelingFoot.contactFromJbCenterMm(lg)
            : ((typeof window.getFloorToBottomJbCenterMm === "function") ? window.getFloorToBottomJbCenterMm() : 22);
          const cy = j.y - contact;
          if (Number.isFinite(cy) && (y0 == null || cy < y0)) y0 = cy;
        });
      }
    }
    let y1 = (typeof window.getTopOuterYFromJointMm === "function" && isFinite(maxY))
      ? window.getTopOuterYFromJointMm(maxY, true)
      : (isFinite(maxY) ? maxY + 9.1 + 2.2 : null);
    let y1Max = y1;
    if (window.v3Pushrod && typeof window.v3Pushrod.overallOuterHeight === "function") {
      const rod = window.v3Pushrod.overallOuterHeight();
      if (rod && Number.isFinite(rod.topMinY)) {
        y1 = rod.topMinY;
        if (Number.isFinite(rod.topMaxY)) y1Max = rod.topMaxY;
      }
    }
    const seed = {
      joints: js,
      worldJoints: worldJs,
      beams: window.beams || [],
      poles: window.poles || [],
      legs: window.legs || [],
      overall: computeOverallFromCad().overall,
      overallDatums: { y0: y0, y1: y1, y1Max: y1Max },
    };
    return math && typeof math.overallDatums === "function" ? math.overallDatums(seed) : seed.overallDatums;
  }

  function sendSnapshot(source) {
    const snap = buildPreviewSnapshot();
    const dimPack = computeOverallFromCad();
    const msg = {
      type: "CUBERACK_DRAWING_SNAPSHOT",
      preview: snap,
      colorChartOn: snap.colorChartOn,
      dims: dimPack.dims,
      overall: dimPack.overall,
      overallDatums: computeOverallDatums(),
      worldJoints: exportWorldJoints(),
    };
    if (source && typeof source.postMessage === "function") {
      try { source.postMessage(msg, "*"); } catch (e) {}
    }
    postToDrawingChannel(msg);
    return snap;
  }

  function handleColorChartRequest(msg, source) {
    if (typeof window.toggleColorChart === "function") {
      window.toggleColorChart(!!msg.on);
    } else {
      window.isColorChartOn = !!msg.on;
      if (typeof window.reapplyConnectorVisuals === "function") {
        window.reapplyConnectorVisuals("drawing-colorchart");
      }
    }
    sendSnapshot(source);
    const result = runCapture({
      quality: "high",
      view: sessionView(),
      aspect: msg.aspect > 0 ? msg.aspect : 1.6,
      refineFit: false,
    });
    replyToDrawing(source, msg.requestId, result);
    postToDrawingChannel({
      type: "CUBERACK_DRAWING_FRAME",
      requestId: msg.requestId,
      image: result && result.image,
      view: result && result.view,
      overflow: !!(result && result.overflow),
      ndcMax: result && result.ndcMax,
      quality: result && result.quality,
    });
  }

  function estimateRows() {
    return (window.currentEstimateParts || []).map(function (p) {
      return {
        key: p.key,
        kind: "Part",
        name: p.name || p.key,
        lengthMm: null,
        material: p.material,
        qty: p.qty,
      };
    });
  }

  function computeDims() {
    const math = window.v3DrawingMath;
    const joints = window.joints || [];
    const axes = math ? math.designAxes(joints) : { xs: [], ys: [], zs: [] };
    return {
      axes: axes,
      bayX: math ? math.baySpans(axes.xs) : [],
      bayZ: math ? math.baySpans(axes.zs) : [],
      levels: math ? math.baySpans(axes.ys) : [],
      spanX: axes.xs.length ? axes.xs[axes.xs.length - 1] - axes.xs[0] : 0,
      spanY: axes.ys.length ? axes.ys[axes.ys.length - 1] - axes.ys[0] : 0,
      spanZ: axes.zs.length ? axes.zs[axes.zs.length - 1] - axes.zs[0] : 0,
    };
  }

  let captureBusy = false;
  let captureQueued = null;

  function runCapture(opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const quality = options.quality === "preview" ? "preview" : "high";
    const aspect = options.aspect > 0 ? options.aspect : 1.6;
    const w = quality === "preview" ? 720 : 2000;
    const h = Math.max(quality === "preview" ? 240 : 800, Math.round(w / aspect));
    return captureView(options.kind || "iso", w, h, {
      quality: quality,
      view: options.view,
      asObject: true,
      refineFit: !!options.refineFit,
    });
  }

  function handleViewRequest(msg) {
    const math = viewApi();
    const box = boxFromRack();
    const plain = boxPlain(box);
    const aspect = msg.aspect > 0 ? msg.aspect : 1.6;
    let view = sessionView();
    const action = msg.action || "capture";
    if (action === "reset" || action === "preset" && (!msg.preset || msg.preset === "iso")) {
      view = math ? math.applyPreset(msg.preset || "iso", plain, aspect, view) : view;
    } else if (action === "preset") {
      view = math ? math.applyPreset(msg.preset, plain, aspect, view) : view;
    } else if (action === "fit") {
      view = math ? math.fitKeepAngle(math.normalize(msg.view || view, plain, aspect), plain, aspect) : view;
    } else if (msg.view) {
      view = math ? math.normalize(msg.view, plain, aspect) : msg.view;
    }
    storeSessionView(view);
    const result = runCapture({
      quality: msg.quality,
      view: view,
      aspect: aspect,
      kind: view && view.preset,
      refineFit: action === "fit" || action === "preset" || action === "reset",
    });
    return result;
  }

  function replyToDrawing(source, requestId, result) {
    if (!source || typeof source.postMessage !== "function") return;
    try {
      source.postMessage({
        type: "CUBERACK_DRAWING_FRAME",
        requestId: requestId,
        image: result && result.image,
        view: result && result.view,
        overflow: !!(result && result.overflow),
        ndcMax: result && result.ndcMax,
        quality: result && result.quality,
      }, "*");
    } catch (e) {}
  }

  function enqueueViewRequest(msg, source) {
    captureQueued = { msg: msg, source: source };
    if (captureBusy) return;
    while (captureQueued) {
      const job = captureQueued;
      captureQueued = null;
      captureBusy = true;
      try {
        const result = handleViewRequest(job.msg);
        replyToDrawing(job.source, job.msg && job.msg.requestId, result);
      } catch (err) {
        console.warn("[drawing-capture] view request failed", err);
        replyToDrawing(job.source, job.msg && job.msg.requestId, { image: "", overflow: false, quality: "high" });
      } finally {
        captureBusy = false;
      }
    }
  }

  window.addEventListener("message", function (ev) {
    const msg = ev.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "CUBERACK_DRAWING_COLORCHART") {
      handleColorChartRequest(msg, ev.source);
      return;
    }
    if (msg.type === "CUBERACK_DRAWING_SNAPSHOT_REQ") {
      sendSnapshot(ev.source);
      return;
    }
    if (msg.type !== "CUBERACK_DRAWING_VIEW") return;
    enqueueViewRequest(msg, ev.source);
  });

  try {
    window.__crDrawChannel = new BroadcastChannel("cuberack-drawing");
    window.__crDrawChannel.onmessage = function (ev) {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === "CUBERACK_DRAWING_COLORCHART") {
        handleColorChartRequest(msg, {
          postMessage: function (payload) {
            try { window.__crDrawChannel.postMessage(payload); } catch (e) {}
          },
        });
        return;
      }
      if (msg.type === "CUBERACK_DRAWING_SNAPSHOT_REQ") {
        sendSnapshot({
          postMessage: function (payload) {
            try { window.__crDrawChannel.postMessage(payload); } catch (e) {}
          },
        });
        return;
      }
      if (msg.type !== "CUBERACK_DRAWING_VIEW") return;
      enqueueViewRequest(msg, {
        postMessage: function (payload) {
          try { window.__crDrawChannel.postMessage(payload); } catch (e) {}
        },
      });
    };
  } catch (e) {}

  window.v3CaptureDrawingViews = function v3CaptureDrawingViews() {
    const result = runCapture({
      quality: "high",
      view: sessionView(),
      aspect: 1.6,
      kind: "iso",
      refineFit: !sessionView() || sessionView().preset !== "free",
    });
    return {
      iso: result && result.image ? result.image : captureView("iso", 2000, 1250),
      view: result && result.view,
      overflow: !!(result && result.overflow),
      front: "",
      side: "",
      top: "",
    };
  };

  window.v3DrawingCapture = {
    captureView: captureView,
    runCapture: runCapture,
    sessionView: sessionView,
    storeSessionView: storeSessionView,
    handleViewRequest: handleViewRequest,
  };

  window.v3BuildDrawingExtras = function v3BuildDrawingExtras() {
    syncDrawingSource();
    const math = window.v3DrawingMath;
    const modelBom = buildModelBom();
    const bom = math ? math.mergeBom(modelBom, estimateRows()) : modelBom.concat(estimateRows());
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, "0");
    const d = String(today.getDate()).padStart(2, "0");
    const dimPack = computeOverallFromCad();
    return {
      meta: {
        title: (window.currentFileName || "未保存のデザイン"),
        drawingNo: "D-" + y + m + d,
        date: y + "-" + m + "-" + d,
        project: window.currentFileName || "未保存のデザイン",
      },
      bom: bom,
      dims: dimPack.dims,
      overall: dimPack.overall,
      overallDatums: computeOverallDatums(),
      worldJoints: exportWorldJoints(),
      captures: window.v3CaptureDrawingViews(),
      preview: buildPreviewSnapshot(),
      colorChartOn: !!window.isColorChartOn,
      measures: (function () {
        if (!window.v3Measure || typeof window.v3Measure.list !== "function") return [];
        const api = window.v3MeasureProduct;
        return window.v3Measure.list().filter(function (d) {
          return d && d.saved && !d.invalid;
        }).map(function (d) {
          const faces = (d.startFace && d.endFace)
            ? (d.startFace.member + " " + d.startFace.plane + " → " + d.endFace.member + " " + d.endFace.plane)
            : "";
          const mmText = (window.v3Measure.measureMmText
            ? window.v3Measure.measureMmText(d, d.mm)
            : (api && api.formatMm ? api.formatMm(d.mm, d) : ((Number(d.mm) || 0).toFixed(1) + " mm")));
          const text = (window.v3Measure.measureLabelText
            ? window.v3Measure.measureLabelText(d, d.mm, { withAxis: true })
            : mmText);
          const geom = (window.v3Measure && typeof window.v3Measure.drawingGeom === "function")
            ? window.v3Measure.drawingGeom(d)
            : null;
          return {
            id: d.id,
            kind: d.kind,
            userAxis: d.userAxis,
            threeAxis: d.threeAxis || (geom && geom.axis) || null,
            mm: d.mm,
            mmMin: Number.isFinite(d.mmMin) ? d.mmMin : null,
            mmMax: Number.isFinite(d.mmMax) ? d.mmMax : null,
            ranging: !!d.ranging,
            text: text,
            caption: faces,
            visible: d.visible !== false,
            geom: geom,
          };
        });
      })(),
    };
  };

  window.v3DrawingCapture.buildPreviewSnapshot = buildPreviewSnapshot;
  window.v3DrawingCapture.syncDrawingSource = syncDrawingSource;
  window.v3DrawingCapture.sendSnapshot = sendSnapshot;
  window.v3DrawingCapture.measure = function () {
    const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const preview = runCapture({ quality: "preview", aspect: 1.6 });
    const t1 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const high = runCapture({ quality: "high", aspect: 1.6 });
    const t2 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const snapT0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const snap = buildPreviewSnapshot();
    const snapT1 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    return {
      previewMs: t1 - t0,
      highMs: t2 - t1,
      snapshotMs: snapT1 - snapT0,
      previewBytes: (preview && preview.image || "").length,
      highBytes: (high && high.image || "").length,
      groups: (snap && snap.groups && snap.groups.length) || 0,
      log: perfLog.slice(),
    };
  };
})();
