// CAD ↔ 図面ウィンドウの受け渡し。古い localStorage 図面を自動表示しない。
(function (root) {
  "use strict";

  const KEY = "__cr_drawing_handoff";
  const LEGACY_KEY = "__cr_drawing_payload";
  const WINDOW_NAME = "CubeRackDrawing";
  const FRESH_MS = 30000;
  const OPENER_FRESH_MS = 8000;

  function num(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function isPlainObject(v) {
    return !!v && typeof v === "object" && !Array.isArray(v);
  }

  function parseEnvelope(raw) {
    if (!raw) return null;
    let obj = raw;
    if (typeof raw === "string") {
      try { obj = JSON.parse(raw); } catch (e) { return null; }
    }
    if (!isPlainObject(obj)) return null;
    if (isPlainObject(obj.payload)) {
      return {
        requestId: obj.requestId ? String(obj.requestId) : "",
        generatedAt: num(obj.generatedAt),
        payload: obj.payload,
      };
    }
    if (Array.isArray(obj.joints)) {
      return {
        requestId: obj.requestId ? String(obj.requestId) : (obj.meta && obj.meta.requestId ? String(obj.meta.requestId) : ""),
        generatedAt: num(obj.generatedAt || (obj.meta && obj.meta.generatedAt)),
        payload: obj,
      };
    }
    return null;
  }

  function generatedAtOf(payload, envelope) {
    if (envelope && num(envelope.generatedAt)) return num(envelope.generatedAt);
    if (!payload || typeof payload !== "object") return 0;
    if (num(payload.generatedAt)) return num(payload.generatedAt);
    if (payload.meta && num(payload.meta.generatedAt)) return num(payload.meta.generatedAt);
    return 0;
  }

  function requestIdOf(payload, envelope) {
    if (envelope && envelope.requestId) return String(envelope.requestId);
    if (!payload || typeof payload !== "object") return "";
    if (payload.requestId) return String(payload.requestId);
    if (payload.meta && payload.meta.requestId) return String(payload.meta.requestId);
    return "";
  }

  function isNewerThan(nextGen, appliedGen) {
    const next = num(nextGen);
    const applied = num(appliedGen);
    if (!applied) return true;
    if (!next) return false;
    return next >= applied;
  }

  function shouldAcceptHandoff(envelope, opts) {
    const o = opts || {};
    if (!envelope || !isPlainObject(envelope.payload)) return false;
    const now = num(o.now) || Date.now();
    const gen = num(envelope.generatedAt);
    if (!gen) return false;
    if (now - gen > FRESH_MS) return false;
    const urlReq = o.urlRequestId ? String(o.urlRequestId) : "";
    if (urlReq) return envelope.requestId === urlReq;
    if (o.hasOpener) return (now - gen) <= OPENER_FRESH_MS;
    return false;
  }

  function stampPayload(payload, requestId, generatedAt) {
    const p = payload && typeof payload === "object" ? payload : {};
    p.requestId = requestId;
    p.generatedAt = generatedAt;
    if (!isPlainObject(p.meta)) p.meta = {};
    p.meta.requestId = requestId;
    p.meta.generatedAt = generatedAt;
    return p;
  }

  function writeHandoff(storage, payload, requestId, generatedAt) {
    if (!storage || typeof storage.setItem !== "function") return null;
    const stamped = stampPayload(payload, requestId, generatedAt);
    const envelope = {
      requestId: String(requestId || ""),
      generatedAt: num(generatedAt) || Date.now(),
      payload: stamped,
    };
    try { storage.setItem(KEY, JSON.stringify(envelope)); } catch (e) {}
    try { storage.removeItem(LEGACY_KEY); } catch (e2) {}
    return envelope;
  }

  function readHandoff(storage) {
    if (!storage || typeof storage.getItem !== "function") return null;
    try {
      return parseEnvelope(storage.getItem(KEY));
    } catch (e) {
      return null;
    }
  }

  root.v3DrawingHandoff = {
    KEY: KEY,
    LEGACY_KEY: LEGACY_KEY,
    WINDOW_NAME: WINDOW_NAME,
    FRESH_MS: FRESH_MS,
    OPENER_FRESH_MS: OPENER_FRESH_MS,
    parseEnvelope: parseEnvelope,
    generatedAtOf: generatedAtOf,
    requestIdOf: requestIdOf,
    isNewerThan: isNewerThan,
    shouldAcceptHandoff: shouldAcceptHandoff,
    stampPayload: stampPayload,
    writeHandoff: writeHandoff,
    readHandoff: readHandoff,
  };
})(typeof window !== "undefined" ? window : globalThis);
