window.createBoxCoords = function createBoxCoords(opts) {
  const { canvas, chart, series, getCandles } = opts || {};

  let cachedRect = null;
  let framePriceCache = null;
  let frameTimeCache = null;

  function refreshCanvasRect() {
    if (canvas && typeof canvas.getBoundingClientRect === "function") {
      const r = canvas.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0) {
        cachedRect = r;
      } else {
        cachedRect = r;
      }
    }
    return cachedRect;
  }

  function getCanvasRect() {
    if (!cachedRect || cachedRect.width <= 0 || cachedRect.height <= 0) {
      return refreshCanvasRect();
    }
    return cachedRect;
  }

  window.addEventListener("resize", refreshCanvasRect, { passive: true });
  setTimeout(refreshCanvasRect, 0);

  function beginFrameCache() {
    framePriceCache = new Map();
    frameTimeCache = new Map();
  }

  function endFrameCache() {
    framePriceCache = null;
    frameTimeCache = null;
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
    if (!Number.isFinite(Number(x))) return Math.round(Date.now() / 1000);
    const numX = Number(x);
    const ts = getTimeScale();
    if (ts && typeof ts.coordinateToTime === "function") {
      try {
        const sec = toUnixSec(ts.coordinateToTime(numX));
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
          return Math.round(tLast + ((numX - Number(xLast)) / dx) * dt);
        }
      } catch {}
    }

    return Math.round(Date.now() / 1000);
  }

  function timeToX(targetSec) {
    if (targetSec == null || !Number.isFinite(Number(targetSec))) return null;
    const sec = Number(targetSec);
    if (frameTimeCache && frameTimeCache.has(sec)) {
      return frameTimeCache.get(sec);
    }

    const ts = getTimeScale();
    if (!ts) return null;

    let resultX = null;

    if (typeof ts.timeToCoordinate === "function") {
      try {
        const directX = ts.timeToCoordinate(sec);
        if (directX != null && Number.isFinite(Number(directX))) {
          resultX = Number(directX);
        }
      } catch {}
    }

    if (resultX == null) {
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
            resultX = Number(x1) + ((sec - t1) / (t2 - t1)) * (Number(x2) - Number(x1));
          }
        } catch {}
      }
    }

    if (frameTimeCache) {
      frameTimeCache.set(sec, resultX);
    }
    return resultX;
  }

  function safePriceToY(price) {
    if (price == null || !Number.isFinite(Number(price))) return null;
    const numPrice = Number(price);
    if (framePriceCache && framePriceCache.has(numPrice)) {
      return framePriceCache.get(numPrice);
    }
    if (!series || typeof series.priceToCoordinate !== "function") return null;
    let resultY = null;
    try {
      const y = series.priceToCoordinate(numPrice);
      if (y != null && Number.isFinite(Number(y))) resultY = Number(y);
    } catch {}
    if (framePriceCache) {
      framePriceCache.set(numPrice, resultY);
    }
    return resultY;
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

  function anchorToX(anchor) {
    if (!anchor) return null;
    const sec = toUnixSec(anchor.time);
    const byTime = timeToX(sec);
    if (byTime != null && Number.isFinite(byTime)) return byTime;
    if (typeof anchor.x === "number" && Number.isFinite(anchor.x)) {
      return anchor.x;
    }
    return null;
  }

  function toPixel(anchor) {
    if (!anchor) return null;
    let y = safePriceToY(anchor.price);
    if (y == null && typeof anchor.y === "number" && Number.isFinite(anchor.y)) {
      y = anchor.y;
    }
    if (y == null || !Number.isFinite(y)) return null;

    let x = anchorToX(anchor);
    if (x == null && typeof anchor.x === "number" && Number.isFinite(anchor.x)) {
      x = anchor.x;
    }
    if (x == null || !Number.isFinite(x)) return null;

    return { x: Number(x), y: Number(y) };
  }

  function toPoint(e) {
    const rect = refreshCanvasRect() || getCanvasRect();
    const left = rect && Number.isFinite(rect.left) ? rect.left : 0;
    const top = rect && Number.isFinite(rect.top) ? rect.top : 0;
    const x = e.clientX - left;
    const y = e.clientY - top;
    const time = xToTime(x);
    const price = safeCoordToPrice(y);
    return { x, y, time, price };
  }

  function isInsideCanvas(clientX, clientY) {
    const rect = refreshCanvasRect() || getCanvasRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;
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

  function resolveCtrlCandlePoint(rawPt, ctrlKey, onSnapChange) {
    if (!ctrlKey) {
      if (typeof onSnapChange === "function") onSnapChange(null);
      return {
        x: rawPt.x,
        y: rawPt.y,
        time: rawPt.time,
        price: rawPt.price,
        snapped: false,
      };
    }

    const hit = findCandleAtX(rawPt.x);
    if (!hit || !hit.candle) {
      if (typeof onSnapChange === "function") onSnapChange(null);
      return {
        x: rawPt.x,
        y: rawPt.y,
        time: rawPt.time,
        price: rawPt.price,
        snapped: false,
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
      if (typeof onSnapChange === "function") onSnapChange(null);
      return {
        x: rawPt.x,
        y: rawPt.y,
        time: rawPt.time,
        price: rawPt.price,
        snapped: false,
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

    if (typeof onSnapChange === "function") {
      onSnapChange({
        x: snappedX,
        y: snappedY,
        label: chosen.label,
      });
    }

    return {
      x: snappedX,
      y: snappedY,
      time: snappedTime,
      price: chosen.val,
      snapped: true,
      label: chosen.label,
    };
  }

  return {
    refreshCanvasRect,
    getCanvasRect,
    beginFrameCache,
    endFrameCache,
    toUnixSec,
    xToTime,
    timeToX,
    safePriceToY,
    safeCoordToPrice,
    anchorToX,
    toPixel,
    toPoint,
    isInsideCanvas,
    findCandleAtX,
    resolveCtrlCandlePoint,
  };
};