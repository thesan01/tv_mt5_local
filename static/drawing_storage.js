window.createDrawingStorage = function createDrawingStorage() {
  const PREFIX = "tv_mt5_drawings_v2_";

  function sanitizeSymbol(symbol) {
    return String(symbol || "DEFAULT")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_.-]/g, "_");
  }

  function localKey(symbol) {
    return PREFIX + sanitizeSymbol(symbol);
  }

  function loadLocal(symbol) {
    try {
      const raw = localStorage.getItem(localKey(symbol));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveLocal(symbol, drawings) {
    try {
      const key = localKey(symbol);
      if (!Array.isArray(drawings) || drawings.length === 0) {
        localStorage.removeItem(key);
        return;
      }
      localStorage.setItem(key, JSON.stringify(drawings));
    } catch {}
  }

  async function load(symbol) {
    const safeSym = sanitizeSymbol(symbol);
    const cached = loadLocal(safeSym);
    try {
      const res = await fetch(`/api/drawings/${encodeURIComponent(safeSym)}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          saveLocal(safeSym, data);
          return data;
        }
      }
    } catch {}
    return cached;
  }

  async function save(symbol, drawings) {
    const safeSym = sanitizeSymbol(symbol);
    const list = Array.isArray(drawings) ? drawings : [];
    saveLocal(safeSym, list);
    try {
      await fetch(`/api/drawings/${encodeURIComponent(safeSym)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ drawings: list }),
      });
    } catch {}
  }

  return {
    load,
    save,
    loadLocal,
    saveLocal,
  };
};