window.createLineNoteStore = function createLineNoteStore(options) {
  const {
    stageEl,
    onSaveNote,
    storageKey = "tv_mt5_saved_line_notes_v1",
    maxItems = 40,
  } = options || {};

  let savedNotes = [];
  let activeLineIdx = -1;
  let isPicking = false;

  function loadNotes() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          savedNotes = parsed.map((s) => String(s || "").trim()).filter(Boolean);
          return;
        }
      }
    } catch {}
    savedNotes = [];
  }

  function saveNotesToStorage() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(savedNotes));
    } catch {}
  }

  function addNotePreset(text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    savedNotes = [clean, ...savedNotes.filter((item) => item !== clean)].slice(0, maxItems);
    saveNotesToStorage();
  }

  function removeNotePreset(text) {
    const clean = String(text || "").trim();
    savedNotes = savedNotes.filter((item) => item !== clean);
    saveNotesToStorage();
  }

  const boxEl = document.createElement("div");
  boxEl.className = "tv-line-note-box";
  boxEl.style.display = "none";
  boxEl.style.position = "absolute";
  boxEl.style.zIndex = "36";

  const headEl = document.createElement("div");
  headEl.className = "tv-line-note-head";
  headEl.innerHTML = `<span>Ghi chú Line</span><button type="button" class="tv-line-note-close" title="Đóng">×</button>`;

  const inputEl = document.createElement("input");
  inputEl.type = "text";
  inputEl.className = "tv-line-note-input";
  inputEl.placeholder = "Nhập chữ rồi Enter để lưu...";
  inputEl.autocomplete = "off";

  const listEl = document.createElement("div");
  listEl.className = "tv-line-note-list";

  boxEl.appendChild(headEl);
  boxEl.appendChild(inputEl);
  boxEl.appendChild(listEl);

  const hostEl = stageEl || document.body;
  hostEl.appendChild(boxEl);

  function renderPresetList(filterText = "") {
    listEl.innerHTML = "";
    if (savedNotes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "tv-line-note-empty";
      empty.textContent = "Chưa có mẫu ghi chú nào.";
      listEl.appendChild(empty);
      return;
    }

    const q = String(filterText || "").trim().toLowerCase();
    const matches = q
      ? savedNotes.filter((item) => item.toLowerCase().includes(q))
      : savedNotes;
    const items = matches.length > 0 ? matches : savedNotes;

    for (const noteText of items) {
      const row = document.createElement("div");
      row.className = "tv-line-note-item";

      const pickBtn = document.createElement("button");
      pickBtn.type = "button";
      pickBtn.className = "tv-line-note-pick";
      pickBtn.textContent = noteText;
      pickBtn.title = "Gắn mẫu này vào line";
      pickBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        isPicking = true;
        inputEl.value = noteText;
        finishEdit(true);
        setTimeout(() => {
          isPicking = false;
        }, 0);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "tv-line-note-del";
      delBtn.textContent = "×";
      delBtn.title = "Xóa mẫu";
      delBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        removeNotePreset(noteText);
        renderPresetList(inputEl.value);
      });

      row.appendChild(pickBtn);
      row.appendChild(delBtn);
      listEl.appendChild(row);
    }
  }

  function finishEdit(save) {
    if (activeLineIdx < 0) {
      boxEl.style.display = "none";
      return;
    }
    const idx = activeLineIdx;
    const val = String(inputEl.value || "").trim();
    activeLineIdx = -1;
    boxEl.style.display = "none";
    inputEl.value = "";

    if (save) {
      if (val) {
        addNotePreset(val);
      }
      if (typeof onSaveNote === "function") {
        onSaveNote(idx, val);
      }
    }
  }

  function positionNearAnchor(anchor) {
    const hRect = hostEl.getBoundingClientRect();
    const pad = 8;

    let baseX = 120;
    let baseY = 60;

    if (anchor && typeof anchor.clientX === "number" && typeof anchor.clientY === "number") {
      baseX = anchor.clientX - hRect.left + 8;
      baseY = anchor.clientY - hRect.top + 8;
    } else if (anchor && typeof anchor.x === "number" && typeof anchor.y === "number") {
      baseX = anchor.x + 8;
      baseY = anchor.y + 8;
    }

    const boxW = boxEl.offsetWidth || 220;
    const boxH = boxEl.offsetHeight || 190;
    const maxLeft = Math.max(pad, hRect.width - boxW - pad);
    const maxTop = Math.max(pad, hRect.height - boxH - pad);

    const clampedLeft = Math.min(Math.max(pad, baseX), maxLeft);
    const clampedTop = Math.min(Math.max(pad, baseY), maxTop);

    boxEl.style.left = `${Math.round(clampedLeft)}px`;
    boxEl.style.top = `${Math.round(clampedTop)}px`;
    boxEl.style.right = "auto";
    boxEl.style.bottom = "auto";
  }

  function openForLine(lineIdx, currentNote, anchor) {
    if (lineIdx < 0) return;
    activeLineIdx = lineIdx;
    inputEl.value = currentNote || "";

    boxEl.style.display = "flex";
    renderPresetList(inputEl.value);
    positionNearAnchor(anchor);

    requestAnimationFrame(() => {
      if (activeLineIdx >= 0) {
        positionNearAnchor(anchor);
      }
    });

    setTimeout(() => {
      inputEl.focus();
      inputEl.select();
    }, 0);
  }

  headEl.querySelector(".tv-line-note-close").addEventListener("click", (e) => {
    e.stopPropagation();
    finishEdit(false);
  });

  inputEl.addEventListener("input", () => {
    renderPresetList(inputEl.value);
  });

  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      finishEdit(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      finishEdit(false);
    }
  });

  boxEl.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
  });

  boxEl.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  inputEl.addEventListener("blur", () => {
    if (isPicking) return;
    setTimeout(() => {
      if (activeLineIdx >= 0 && !boxEl.contains(document.activeElement)) {
        finishEdit(true);
      }
    }, 80);
  });

  loadNotes();

  return {
    openForLine,
    close: () => finishEdit(false),
    getSavedNotes: () => [...savedNotes],
    drawNotesOnCanvas(ctx, lines, selectedIdx, getLinePixel) {
      if (!Array.isArray(lines) || lines.length === 0) return;

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const text = line && typeof line.note === "string" ? line.note.trim() : "";
        if (!text || typeof getLinePixel !== "function") continue;

        const a = getLinePixel(line.p1);
        const b = getLinePixel(line.p2);
        if (!a || !b) continue;

        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        if (!Number.isFinite(midX) || !Number.isFinite(midY)) continue;

        const isSel = i === selectedIdx;
        ctx.save();
        ctx.font = "600 11px -apple-system, BlinkMacSystemFont, Roboto, sans-serif";
        const w = Math.ceil(ctx.measureText(text).width + 12);
        const h = 19;
        const x = midX - w / 2;
        const y = midY - h - 6;

        ctx.fillStyle = isSel ? "#2962ff" : "#131722";
        ctx.fillRect(x, y, w, h);

        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
        ctx.restore();
      }
    },
  };
};

window.createLineTool = function createLineTool(options) {
  const {
    canvas,
    chart,
    series,
    getSymbol,
    getCandles,
    onRequestRender,
    onLockChart,
  } = options;

  const storage = window.createDrawingStorage ? window.createDrawingStorage() : null;
  const DEFAULT_COLOR = "#131722";
  const LOCAL_PREFIX = "tv_mt5_lines_v1__";

  let activeTool = "cursor";
  let lines = [];
  let draftLine = null;
  let selectedIdx = -1;
  let dragState = null;
  let ctrlSnapPreview = null;
  let currentSym = normalizeSym(getSymbol ? getSymbol() : "DEFAULT");
  let cachedRect = null;

  function normalizeSym(sym) {
    const raw = String(sym || "DEFAULT").trim();
    return raw || "DEFAULT";
  }

  function isLineToolName(tool) {
    return tool === "line" || tool === "trendline" || tool === "trend";
  }

  function sanitizeLineList(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter((l) => l && l.p1 && l.p2)
      .map((l) => ({
        type: "line",
        color: l.color || DEFAULT_COLOR,
        note: typeof l.note === "string" ? l.note : "",
        p1: {
          time: l.p1.time,
          price: Number(l.p1.price),
          ...(typeof l.p1.x === "number" ? { x: l.p1.x } : {}),
          ...(typeof l.p1.y === "number" ? { y: l.p1.y } : {}),
        },
        p2: {
          time: l.p2.time,
          price: Number(l.p2.price),
          ...(typeof l.p2.x === "number" ? { x: l.p2.x } : {}),
          ...(typeof l.p2.y === "number" ? { y: l.p2.y } : {}),
        },
      }));
  }

  function refreshCanvasRect() {
    if (canvas) {
      cachedRect = canvas.getBoundingClientRect();
    }
    return cachedRect;
  }

  function getCanvasRect() {
    if (!cachedRect || cachedRect.width === 0 || cachedRect.height === 0) {
      return refreshCanvasRect();
    }
    return cachedRect;
  }

  window.addEventListener("resize", refreshCanvasRect, { passive: true });
  setTimeout(refreshCanvasRect, 0);

  function requestRender() {
    refreshCanvasRect();
    if (typeof onRequestRender === "function") {
      onRequestRender();
    }
  }

  function setLocked(locked) {
    if (typeof onLockChart === "function") {
      onLockChart(locked);
    }
  }

  function persist() {
    const clean = sanitizeLineList(lines);
    try {
      localStorage.setItem(`${LOCAL_PREFIX}${currentSym}`, JSON.stringify(clean));
    } catch {}

    if (!storage) return;
    try {
      if (typeof storage.saveLines === "function") {
        storage.saveLines(currentSym, clean);
      } else if (typeof storage.save === "function") {
        storage.save(`${currentSym}__lines`, clean);
      }
    } catch {}
  }

  function loadLineList(sym) {
    const keySym = normalizeSym(sym);

    if (storage) {
      try {
        if (typeof storage.loadLinesLocal === "function") {
          const list = storage.loadLinesLocal(keySym);
          if (Array.isArray(list) && list.length > 0) {
            return sanitizeLineList(list);
          }
        }
        if (typeof storage.loadLocal === "function") {
          const raw = storage.loadLocal(`${keySym}__lines`);
          if (Array.isArray(raw) && raw.length > 0) {
            return sanitizeLineList(raw);
          }
        }
      } catch {}
    }

    try {
      const saved = localStorage.getItem(`${LOCAL_PREFIX}${keySym}`);
      if (saved != null) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return sanitizeLineList(parsed);
        }
      }
    } catch {}

    return [];
  }

  function applyDrawingModeState(enabled) {
    if (!canvas) return;
    if (enabled) {
      canvas.classList.add("drawing-active");
      canvas.style.pointerEvents = "auto";
      canvas.style.cursor = "crosshair";
      canvas.style.zIndex = "20";
      setLocked(true);
    } else if (activeTool === "cursor") {
      if (!dragState) {
        canvas.classList.remove("drawing-active");
        canvas.style.pointerEvents = "none";
        canvas.style.cursor = "";
        canvas.style.zIndex = "4";
        setLocked(false);
      }
    }
  }

  function reloadSymbol(sym) {
    hideLineCtxMenu();
    refreshCanvasRect();
    const nextSym = normalizeSym(sym != null ? sym : getSymbol ? getSymbol() : "DEFAULT");
    const symChanged = nextSym !== currentSym;
    currentSym = nextSym;
    dragState = null;
    draftLine = null;
    ctrlSnapPreview = null;
    if (noteStore) {
      noteStore.close();
    }
    if (symChanged) {
      selectedIdx = -1;
      lines = loadLineList(currentSym);
    } else {
      const fresh = loadLineList(currentSym);
      if (fresh.length > 0 || lines.length === 0) {
        lines = fresh;
      }
      if (selectedIdx >= lines.length) {
        selectedIdx = -1;
      }
    }
    applyDrawingModeState(isLineToolName(activeTool));
    requestRender();
  }

  function toUnixSec(t) {
    if (t == null) return null;
    if (typeof t === "number" && Number.isFinite(t)) return t;
    if (typeof t === "object" && t.year && t.month && t.day) {
      return Math.floor(Date.UTC(t.year, t.month - 1, t.day) / 1000);
    }
    const parsed = Number(t);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function getTimeScale() {
    return chart && typeof chart.timeScale === "function" ? chart.timeScale() : null;
  }

  function findNearestCandleIndex(candles, targetSec) {
    let lo = 0;
    let hi = candles.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const tMid = toUnixSec(candles[mid] && candles[mid].time);
      if (tMid == null || tMid < targetSec) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    if (lo > 0) {
      const tPrev = toUnixSec(candles[lo - 1] && candles[lo - 1].time);
      const tCurr = toUnixSec(candles[lo] && candles[lo].time);
      if (tPrev != null && tCurr != null && Math.abs(targetSec - tPrev) < Math.abs(tCurr - targetSec)) {
        return lo - 1;
      }
    }
    return lo;
  }

  function xToTime(x) {
    const ts = getTimeScale();
    if (ts && typeof ts.coordinateToTime === "function") {
      try {
        const sec = toUnixSec(ts.coordinateToTime(x));
        if (sec != null) return sec;
      } catch {}
    }

    const candles = typeof getCandles === "function" ? getCandles() : [];
    if (ts && Array.isArray(candles) && candles.length >= 2 && typeof ts.timeToCoordinate === "function") {
      try {
        const lastBar = candles[candles.length - 1];
        const prevBar = candles[candles.length - 2];
        const tLast = toUnixSec(lastBar && lastBar.time);
        const tPrev = toUnixSec(prevBar && prevBar.time);
        const xLast = ts.timeToCoordinate(lastBar.time);
        const xPrev = ts.timeToCoordinate(prevBar.time);
        if (
          tLast != null &&
          tPrev != null &&
          xLast != null &&
          xPrev != null &&
          Number.isFinite(Number(xLast)) &&
          Number.isFinite(Number(xPrev)) &&
          tLast !== tPrev &&
          Math.abs(Number(xLast) - Number(xPrev)) > 0.01
        ) {
          const dt = tLast - tPrev;
          const dx = Number(xLast) - Number(xPrev);
          return Math.round(tLast + ((x - Number(xLast)) / dx) * dt);
        }
      } catch {}
    }

    return Math.round(Date.now() / 1000);
  }

  function timeToX(targetSec) {
    if (targetSec == null || !Number.isFinite(Number(targetSec))) return null;
    const sec = Number(targetSec);
    const ts = getTimeScale();
    if (!ts) return null;

    if (typeof ts.timeToCoordinate === "function") {
      try {
        const directX = ts.timeToCoordinate(sec);
        if (directX != null && Number.isFinite(Number(directX))) {
          return Number(directX);
        }
      } catch {}
    }

    const candles = typeof getCandles === "function" ? getCandles() : [];
    if (Array.isArray(candles) && candles.length >= 2 && typeof ts.timeToCoordinate === "function") {
      try {
        const idx = findNearestCandleIndex(candles, sec);
        const i1 = Math.max(0, Math.min(candles.length - 2, idx));
        const i2 = i1 + 1;
        const b1 = candles[i1];
        const b2 = candles[i2];
        const t1 = toUnixSec(b1 && b1.time);
        const t2 = toUnixSec(b2 && b2.time);
        const x1 = b1 ? ts.timeToCoordinate(b1.time) : null;
        const x2 = b2 ? ts.timeToCoordinate(b2.time) : null;

        if (
          t1 != null &&
          t2 != null &&
          x1 != null &&
          x2 != null &&
          Number.isFinite(Number(x1)) &&
          Number.isFinite(Number(x2)) &&
          t2 !== t1
        ) {
          return Number(x1) + ((sec - t1) / (t2 - t1)) * (Number(x2) - Number(x1));
        }
      } catch {}
    }

    return null;
  }

  function safePriceToY(price) {
    if (price == null || !Number.isFinite(Number(price))) return null;
    if (!series || typeof series.priceToCoordinate !== "function") return null;
    try {
      const y = series.priceToCoordinate(Number(price));
      if (y != null && Number.isFinite(Number(y))) return Number(y);
    } catch {}
    return null;
  }

  function safeCoordToPrice(y) {
    if (y == null || !Number.isFinite(Number(y))) return 0;
    if (!series || typeof series.coordinateToPrice !== "function") return 0;
    try {
      const p = series.coordinateToPrice(Number(y));
      if (p != null && Number.isFinite(Number(p))) return Number(p);
    } catch {}
    return 0;
  }

  function toPixel(anchor) {
    if (!anchor) return null;
    let y = safePriceToY(anchor.price);
    if (y == null && typeof anchor.y === "number" && Number.isFinite(anchor.y)) {
      y = anchor.y;
    }
    if (y == null || !Number.isFinite(y)) return null;

    const sec = toUnixSec(anchor.time);
    let x = timeToX(sec);
    if ((x == null || !Number.isFinite(x)) && typeof anchor.x === "number" && Number.isFinite(anchor.x)) {
      x = anchor.x;
    }
    if (x == null || !Number.isFinite(x)) return null;

    return { x: Number(x), y: Number(y) };
  }

  function toPoint(e) {
    const rect = getCanvasRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    return {
      x,
      y,
      time: xToTime(x),
      price: safeCoordToPrice(y),
    };
  }

  function isInsideCanvas(clientX, clientY) {
    const rect = getCanvasRect();
    if (!rect) return false;
    return (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    );
  }

  function findCandleAtX(x) {
    const candles = typeof getCandles === "function" ? getCandles() : [];
    const ts = getTimeScale();
    if (!Array.isArray(candles) || candles.length === 0) return null;

    const approxTime = xToTime(x);
    const centerIdx = findNearestCandleIndex(candles, approxTime);
    const start = Math.max(0, centerIdx - 2);
    const end = Math.min(candles.length - 1, centerIdx + 2);

    let bestCandle = null;
    let bestDist = Infinity;
    let bestBarX = null;

    for (let i = start; i <= end; i++) {
      const bar = candles[i];
      if (!bar) continue;
      let bx = null;
      if (ts && typeof ts.timeToCoordinate === "function") {
        try {
          const c = ts.timeToCoordinate(bar.time);
          if (c != null && Number.isFinite(Number(c))) bx = Number(c);
        } catch {}
      }
      if (bx == null) continue;

      const dist = Math.abs(bx - x);
      if (dist < bestDist) {
        bestDist = dist;
        bestCandle = bar;
        bestBarX = bx;
      }
    }

    if (!bestCandle || bestBarX == null || bestDist > 24) return null;
    return { candle: bestCandle, barX: bestBarX };
  }

  function resolveCtrlCandlePoint(rawPt, ctrlKey) {
    if (!ctrlKey) {
      ctrlSnapPreview = null;
      return {
        x: rawPt.x,
        y: rawPt.y,
        time: rawPt.time,
        price: rawPt.price,
      };
    }

    const hit = findCandleAtX(rawPt.x);
    if (!hit || !hit.candle) {
      ctrlSnapPreview = null;
      return {
        x: rawPt.x,
        y: rawPt.y,
        time: rawPt.time,
        price: rawPt.price,
      };
    }

    const c = hit.candle;
    const candidates = [
      { label: "H", val: Number(c.high) },
      { label: "L", val: Number(c.low) },
      { label: "O", val: Number(c.open) },
      { label: "C", val: Number(c.close) },
    ].filter((item) => Number.isFinite(item.val));

    if (candidates.length === 0) {
      ctrlSnapPreview = null;
      return {
        x: rawPt.x,
        y: rawPt.y,
        time: rawPt.time,
        price: rawPt.price,
      };
    }

    let chosen = candidates[0];
    let minPyDiff = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const py = safePriceToY(candidates[i].val);
      if (py != null) {
        const diff = Math.abs(py - rawPt.y);
        if (diff < minPyDiff) {
          minPyDiff = diff;
          chosen = candidates[i];
        }
      }
    }

    const snappedY = safePriceToY(chosen.val) ?? rawPt.y;
    const snappedX = hit.barX;
    const snappedTime = toUnixSec(c.time) ?? xToTime(snappedX);

    ctrlSnapPreview = {
      x: snappedX,
      y: snappedY,
      label: chosen.label,
    };

    return {
      x: snappedX,
      y: snappedY,
      time: snappedTime,
      price: chosen.val,
    };
  }

  function applyShiftAngleLock(startPx, curPt, shiftKey) {
    if (!shiftKey || !startPx) return curPt;
    const dx = curPt.x - startPx.x;
    const dy = curPt.y - startPx.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) return curPt;
    const rawAngle = Math.atan2(dy, dx);
    const step = Math.PI / 4;
    const snappedAngle = Math.round(rawAngle / step) * step;
    const nextX = startPx.x + Math.cos(snappedAngle) * dist;
    const nextY = startPx.y + Math.sin(snappedAngle) * dist;
    return {
      x: nextX,
      y: nextY,
      time: xToTime(nextX),
      price: safeCoordToPrice(nextY),
    };
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
  }

  function findEndpointAt(line, x, y) {
    const a = toPixel(line.p1);
    const b = toPixel(line.p2);
    if (a && Math.hypot(x - a.x, y - a.y) <= 10) return "p1";
    if (b && Math.hypot(x - b.x, y - b.y) <= 10) return "p2";
    return null;
  }

  function hitTestLine(line, x, y) {
    if (findEndpointAt(line, x, y)) return true;
    const a = toPixel(line.p1);
    const b = toPixel(line.p2);
    if (!a || !b) return false;
    return distToSegment(x, y, a.x, a.y, b.x, b.y) <= 7;
  }

  function findLineAt(x, y) {
    if (selectedIdx >= 0 && lines[selectedIdx] && hitTestLine(lines[selectedIdx], x, y)) {
      return selectedIdx;
    }
    for (let i = lines.length - 1; i >= 0; i--) {
      if (hitTestLine(lines[i], x, y)) {
        return i;
      }
    }
    return -1;
  }

  const noteStore = window.createLineNoteStore({
    stageEl: canvas ? canvas.parentElement : document.body,
    onSaveNote(idx, text) {
      if (idx < 0 || !lines[idx]) return;
      lines[idx].note = text;
      persist();
      requestRender();
    },
  });

  // Menu chuột phải 2 tùy chọn: 1. Xoá | 2. Thêm lưu
  const lineCtxMenu = document.createElement("div");
  lineCtxMenu.className = "tv-ctx-menu";
  lineCtxMenu.style.minWidth = "140px";
  lineCtxMenu.innerHTML = `
    <button type="button" class="tv-ctx-item tv-ctx-danger" data-line-act="delete">
      <span>Xoá</span>
    </button>
    <button type="button" class="tv-ctx-item" data-line-act="save-note">
      <span>Thêm lưu</span>
    </button>
  `;
  document.body.appendChild(lineCtxMenu);

  let ctxLineIdx = -1;
  let ctxLineAnchor = null;

  function hideLineCtxMenu() {
    lineCtxMenu.classList.remove("open");
    ctxLineIdx = -1;
    ctxLineAnchor = null;
  }

  function showLineCtxMenu(idx, anchor) {
    ctxLineIdx = idx;
    ctxLineAnchor = anchor;

    const pad = 8;
    const w = 150;
    const h = 76;
    const left = Math.max(pad, Math.min(anchor.clientX, window.innerWidth - w - pad));
    const top = Math.max(pad, Math.min(anchor.clientY, window.innerHeight - h - pad));
    lineCtxMenu.style.left = `${Math.round(left)}px`;
    lineCtxMenu.style.top = `${Math.round(top)}px`;
    lineCtxMenu.classList.add("open");
  }

  lineCtxMenu.addEventListener("click", (e) => {
    const actBtn = e.target && e.target.closest ? e.target.closest("[data-line-act]") : null;
    if (!actBtn || ctxLineIdx < 0 || !lines[ctxLineIdx]) {
      hideLineCtxMenu();
      return;
    }

    const idx = ctxLineIdx;
    const anchor = ctxLineAnchor;
    const act = actBtn.dataset.lineAct;
    hideLineCtxMenu();

    if (act === "delete") {
      lines.splice(idx, 1);
      if (selectedIdx === idx) selectedIdx = -1;
      else if (selectedIdx > idx) selectedIdx -= 1;
      if (noteStore) noteStore.close();
      persist();
      requestRender();
    } else if (act === "save-note") {
      selectedIdx = idx;
      requestRender();
      if (noteStore) {
        noteStore.openForLine(idx, lines[idx].note || "", anchor);
      }
    }
  });

  function setToolInternal(tool) {
    hideLineCtxMenu();
    refreshCanvasRect();
    activeTool = tool;
    draftLine = null;
    dragState = null;
    ctrlSnapPreview = null;
    applyDrawingModeState(isLineToolName(tool));
    requestRender();
  }

  function resetToCursor() {
    setToolInternal("cursor");
    document.querySelectorAll(".tv-tool[data-tool]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tool === "cursor");
    });
  }

  document.addEventListener(
    "click",
    (e) => {
      const btn = e.target && e.target.closest ? e.target.closest(".tv-tool[data-tool]") : null;
      if (!btn) return;
      const t = btn.dataset.tool;
      if (t) {
        setToolInternal(t);
      }
    },
    true
  );

  window.addEventListener("pointerdown", (e) => {
    if (lineCtxMenu.classList.contains("open") && !lineCtxMenu.contains(e.target)) {
      hideLineCtxMenu();
    }
  });

  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      refreshCanvasRect();
      if (!isInsideCanvas(e.clientX, e.clientY)) return;

      const rawPt = toPoint(e);
      const useCtrl = Boolean(e.ctrlKey || e.metaKey);
      const pt = resolveCtrlCandlePoint(rawPt, useCtrl);

      if (isLineToolName(activeTool) && !dragState) {
        setLocked(true);
        e.preventDefault();
        e.stopPropagation();

        const anchor = {
          time: pt.time,
          price: pt.price,
          x: pt.x,
          y: pt.y,
        };

        draftLine = {
          type: "line",
          color: DEFAULT_COLOR,
          note: "",
          p1: { ...anchor },
          p2: { ...anchor },
        };
        requestRender();
        return;
      }

      if (activeTool === "cursor" && !dragState && !draftLine && lines.length > 0) {
        if (selectedIdx >= 0 && lines[selectedIdx]) {
          const ep = findEndpointAt(lines[selectedIdx], rawPt.x, rawPt.y);
          if (ep) {
            dragState = {
              mode: "endpoint",
              endpoint: ep,
              index: selectedIdx,
              hasMoved: false,
            };
            canvas.style.pointerEvents = "auto";
            canvas.style.cursor = "grabbing";
            setLocked(true);
            e.preventDefault();
            e.stopPropagation();
            requestRender();
            return;
          }
        }

        const idx = findLineAt(rawPt.x, rawPt.y);
        if (idx >= 0) {
          selectedIdx = idx;
          const target = lines[idx];
          const ep = findEndpointAt(target, rawPt.x, rawPt.y);
          if (ep) {
            dragState = {
              mode: "endpoint",
              endpoint: ep,
              index: idx,
              hasMoved: false,
            };
          } else {
            const p1Px = toPixel(target.p1);
            const p2Px = toPixel(target.p2);
            dragState = {
              mode: "move",
              index: idx,
              startX: rawPt.x,
              startY: rawPt.y,
              startP1X: p1Px ? p1Px.x : rawPt.x,
              startP2X: p2Px ? p2Px.x : rawPt.x,
              origP1: { ...target.p1 },
              origP2: { ...target.p2 },
              hasMoved: false,
            };
          }
          canvas.style.pointerEvents = "auto";
          canvas.style.cursor = "grabbing";
          setLocked(true);
          e.preventDefault();
          e.stopPropagation();
          requestRender();
          return;
        }

        if (selectedIdx !== -1) {
          selectedIdx = -1;
          canvas.style.cursor = "";
          requestRender();
        }
      }
    },
    true
  );

  window.addEventListener(
    "contextmenu",
    (e) => {
      refreshCanvasRect();
      if (!isInsideCanvas(e.clientX, e.clientY)) {
        hideLineCtxMenu();
        return;
      }
      const rawPt = toPoint(e);
      const idx = findLineAt(rawPt.x, rawPt.y);
      if (idx < 0 || !lines[idx]) {
        hideLineCtxMenu();
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      selectedIdx = idx;
      requestRender();
      showLineCtxMenu(idx, {
        clientX: e.clientX,
        clientY: e.clientY,
        x: rawPt.x,
        y: rawPt.y,
      });
    },
    true
  );

  window.addEventListener(
    "pointermove",
    (e) => {
      if (
        !dragState &&
        !draftLine &&
        !(activeTool === "cursor" && lines.length > 0) &&
        !(isLineToolName(activeTool) && (e.ctrlKey || e.metaKey))
      ) {
        return;
      }

      if (!dragState && !draftLine && !isInsideCanvas(e.clientX, e.clientY)) {
        if (ctrlSnapPreview) {
          ctrlSnapPreview = null;
          requestRender();
        }
        return;
      }

      const rawPt = toPoint(e);
      const useCtrl = Boolean(e.ctrlKey || e.metaKey);
      let pt = resolveCtrlCandlePoint(rawPt, useCtrl);

      if (dragState && lines[dragState.index]) {
        e.preventDefault();
        const item = lines[dragState.index];
        if (dragState.mode === "endpoint") {
          const anchorPx = toPixel(dragState.endpoint === "p1" ? item.p2 : item.p1);
          pt = applyShiftAngleLock(anchorPx, pt, Boolean(e.shiftKey));
          dragState.hasMoved = true;
          item[dragState.endpoint] = {
            time: pt.time,
            price: pt.price,
            x: pt.x,
            y: pt.y,
          };
          requestRender();
          return;
        }

        const dx = rawPt.x - dragState.startX;
        const dy = rawPt.y - dragState.startY;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          dragState.hasMoved = true;
        }
        const nextP1X = dragState.startP1X + dx;
        const nextP2X = dragState.startP2X + dx;
        const nextP1Y = (safePriceToY(dragState.origP1.price) ?? dragState.origP1.y ?? rawPt.y) + dy;
        const nextP2Y = (safePriceToY(dragState.origP2.price) ?? dragState.origP2.y ?? rawPt.y) + dy;

        item.p1 = {
          time: xToTime(nextP1X),
          price: safeCoordToPrice(nextP1Y),
          x: nextP1X,
          y: nextP1Y,
        };
        item.p2 = {
          time: xToTime(nextP2X),
          price: safeCoordToPrice(nextP2Y),
          x: nextP2X,
          y: nextP2Y,
        };
        requestRender();
        return;
      }

      if (draftLine) {
        e.preventDefault();
        const startPx = toPixel(draftLine.p1);
        pt = applyShiftAngleLock(startPx, pt, Boolean(e.shiftKey));
        draftLine.p2 = {
          time: pt.time,
          price: pt.price,
          x: pt.x,
          y: pt.y,
        };
        requestRender();
        return;
      }

      if (isLineToolName(activeTool) && useCtrl) {
        requestRender();
      }

      if (activeTool === "cursor" && lines.length > 0 && isInsideCanvas(e.clientX, e.clientY)) {
        const idx = findLineAt(rawPt.x, rawPt.y);
        canvas.style.cursor = idx >= 0 ? "grab" : "";
      }
    },
    true
  );

  function finishPointer(e) {
    ctrlSnapPreview = null;

    if (dragState) {
      if (dragState.hasMoved) {
        persist();
      }
      dragState = null;
      if (activeTool === "cursor") {
        canvas.style.pointerEvents = "none";
        canvas.style.cursor = "";
        setLocked(false);
      } else {
        setLocked(false);
      }
      requestRender();
      return;
    }

    if (!draftLine) return;
    const rawPt = toPoint(e);
    const useCtrl = Boolean(e.ctrlKey || e.metaKey);
    const startPx = toPixel(draftLine.p1);
    const pt = applyShiftAngleLock(
      startPx,
      resolveCtrlCandlePoint(rawPt, useCtrl),
      Boolean(e.shiftKey)
    );
    draftLine.p2 = {
      time: pt.time,
      price: pt.price,
      x: pt.x,
      y: pt.y,
    };

    const a = toPixel(draftLine.p1);
    const b = toPixel(draftLine.p2);
    if (a && b && Math.hypot(b.x - a.x, b.y - a.y) > 4) {
      lines.push({
        type: "line",
        color: draftLine.color || DEFAULT_COLOR,
        note: draftLine.note || "",
        p1: { time: draftLine.p1.time, price: draftLine.p1.price },
        p2: { time: draftLine.p2.time, price: draftLine.p2.price },
      });
      selectedIdx = lines.length - 1;
      persist();
    }

    draftLine = null;
    requestRender();
    resetToCursor();
  }

  window.addEventListener("pointerup", finishPointer, true);
  window.addEventListener("pointercancel", finishPointer, true);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideLineCtxMenu();
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      if (
        document.activeElement &&
        ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (selectedIdx >= 0 && selectedIdx < lines.length) {
        lines.splice(selectedIdx, 1);
        selectedIdx = -1;
        if (noteStore) {
          noteStore.close();
        }
        persist();
        requestRender();
      }
    }
  });

  function drawSingleLine(ctx, line, isDraft, isSelected) {
    const a = toPixel(line.p1);
    const b = toPixel(line.p2);
    if (!a || !b) return;

    const color = line && line.color ? line.color : DEFAULT_COLOR;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelected ? 2.2 : isDraft ? 1.6 : 1.5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    if (isSelected && !isDraft) {
      [a, b].forEach((pt) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = color;
        ctx.stroke();
      });
    }
    ctx.restore();
  }

  function drawCtrlSnapIndicator(ctx) {
    if (!ctrlSnapPreview) return;
    const { x, y, label } = ctrlSnapPreview;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(41, 98, 255, 0.25)";
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = "#2962ff";
    ctx.stroke();

    if (label) {
      ctx.font = "700 10px -apple-system, BlinkMacSystemFont, Roboto, sans-serif";
      ctx.fillStyle = "#2962ff";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(label, x + 8, y - 4);
    }
    ctx.restore();
  }

  return {
    setTool(tool) {
      setToolInternal(tool);
    },
    draw(ctx) {
      for (let i = 0; i < lines.length; i++) {
        drawSingleLine(ctx, lines[i], false, i === selectedIdx);
      }
      if (draftLine) {
        drawSingleLine(ctx, draftLine, true, false);
      }
      if (noteStore && typeof noteStore.drawNotesOnCanvas === "function") {
        noteStore.drawNotesOnCanvas(ctx, lines, selectedIdx, toPixel);
      }
      drawCtrlSnapIndicator(ctx);
    },
    clearAll() {
      hideLineCtxMenu();
      ctrlSnapPreview = null;
      const hadLines = lines.length > 0;
      lines = [];
      draftLine = null;
      dragState = null;
      selectedIdx = -1;
      if (noteStore) {
        noteStore.close();
      }
      applyDrawingModeState(false);
      if (hadLines) {
        persist();
      }
      requestRender();
    },
    reloadContext(sym) {
      reloadSymbol(sym);
    },
  };
};