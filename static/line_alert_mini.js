window.createMiniLineAlert = function createMiniLineAlert({
  canvas,
  series,
  priceToY,
  coordToPrice,
  getTime,
  timeToX,
  getSymbol,
  onRequestRender,
  onLockChart,
}) {
  let drawing = false;
  let draft = null;
  let lines = [];
  let dragState = null;

  const lastTickBySymbol = new Map();

  let audioCtx = null;
  let beepTimer = null;
  let deleteMenuEl = null;
  let toastContainerEl = null;

  function ensureDeleteMenu() {
    if (deleteMenuEl) return deleteMenuEl;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Xoá";
    btn.style.cssText = [
      "position:fixed",
      "z-index:99999",
      "display:none",
      "padding:5px 12px",
      "background:#1e222d",
      "color:#ffffff",
      "border:1px solid #434651",
      "border-radius:6px",
      "font-size:12px",
      "font-weight:600",
      "cursor:pointer",
      "box-shadow:0 4px 12px rgba(0,0,0,0.35)",
    ].join(";");
    document.body.appendChild(btn);
    deleteMenuEl = btn;
    return deleteMenuEl;
  }

  function hideDeleteMenu() {
    if (deleteMenuEl) {
      deleteMenuEl.style.display = "none";
      deleteMenuEl.dataset.lineIndex = "";
    }
  }

  function showDeleteMenu(clientX, clientY, index) {
    const menu = ensureDeleteMenu();
    menu.dataset.lineIndex = String(index);
    menu.style.left = `${Math.round(clientX)}px`;
    menu.style.top = `${Math.round(clientY)}px`;
    menu.style.display = "block";
  }

  function ensureToastContainer() {
    if (toastContainerEl) return toastContainerEl;
    const box = document.createElement("div");
    box.style.cssText = [
      "position:fixed",
      "top:16px",
      "right:16px",
      "z-index:99998",
      "display:flex",
      "flex-direction:column",
      "gap:8px",
      "pointer-events:none",
    ].join(";");
    document.body.appendChild(box);
    toastContainerEl = box;
    return toastContainerEl;
  }

  function showAlertToast(symbol, priceVal) {
    const container = ensureToastContainer();
    const item = document.createElement("div");
    const priceText = Number.isFinite(Number(priceVal))
      ? Number(priceVal).toFixed(5).replace(/\.?0+$/, "")
      : "";
    item.textContent = `🔔 ${symbol || "Cặp tiền"} đã chạm đường báo giá${priceText ? ` (${priceText})` : ""}`;
    item.style.cssText = [
      "padding:10px 14px",
      "background:#131722",
      "color:#ffffff",
      "border-left:4px solid #ff6d00",
      "border-radius:6px",
      "font-size:13px",
      "font-weight:600",
      "box-shadow:0 6px 18px rgba(0,0,0,0.35)",
    ].join(";");
    container.appendChild(item);

    setTimeout(() => {
      item.remove();
    }, 10000);
  }

  function stopBeep() {
    if (beepTimer) {
      clearInterval(beepTimer);
      beepTimer = null;
    }
  }

  function playOnce(ctx) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1050, now);
    osc.frequency.setValueAtTime(1400, now + 0.14);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  async function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }

      stopBeep();
      playOnce(audioCtx);

      const endAt = Date.now() + 10000;
      beepTimer = setInterval(() => {
        if (Date.now() >= endAt) {
          stopBeep();
          return;
        }
        if (audioCtx.state === "suspended") {
          audioCtx.resume().catch(() => {});
        }
        playOnce(audioCtx);
      }, 650);
    } catch {}
  }

  function currentSymbolSafe() {
    if (typeof getSymbol === "function") {
      const s = getSymbol();
      if (s) return String(s);
    }
    return "DEFAULT";
  }

  function safeTimeToX(t) {
    if (t == null || !Number.isFinite(Number(t))) return null;
    if (typeof timeToX === "function") {
      const x = timeToX(Number(t));
      if (x != null && Number.isFinite(Number(x))) return Number(x);
    }
    return null;
  }

  function safePriceToY(p) {
    if (p == null || !Number.isFinite(Number(p))) return null;
    if (typeof priceToY === "function") {
      const y = priceToY(Number(p));
      if (y != null && Number.isFinite(Number(y))) return Number(y);
    }
    if (series && typeof series.priceToCoordinate === "function") {
      const y = series.priceToCoordinate(Number(p));
      if (y != null && Number.isFinite(Number(y))) return Number(y);
    }
    return null;
  }

  function safeCoordToPrice(y) {
    if (y == null || !Number.isFinite(Number(y))) return 0;
    if (typeof coordToPrice === "function") {
      const p = coordToPrice(Number(y));
      if (p != null && Number.isFinite(Number(p))) return Number(p);
    }
    if (series && typeof series.coordinateToPrice === "function") {
      const p = series.coordinateToPrice(Number(y));
      if (p != null && Number.isFinite(Number(p))) return Number(p);
    }
    return 0;
  }

  function safeXToTime(x) {
    if (typeof getTime === "function") {
      const t = getTime(x);
      if (t != null && Number.isFinite(Number(t))) return Number(t);
    }
    return null;
  }

  // Khi đang vẽ hoặc kéo, dùng pixel trực tiếp để không giật; khi chart cuộn/zoom thì quy đổi từ time/price
  function toPx(pt, preferPixel = false) {
    if (!pt) return null;
    const py = safePriceToY(pt.price);
    const tx = safeTimeToX(pt.time);

    let x = null;
    let y = null;

    if (preferPixel) {
      x = Number.isFinite(Number(pt.x)) ? Number(pt.x) : tx;
      y = Number.isFinite(Number(pt.y)) ? Number(pt.y) : py;
    } else {
      x = tx != null ? tx : Number.isFinite(Number(pt.x)) ? Number(pt.x) : null;
      y = py != null ? py : Number.isFinite(Number(pt.y)) ? Number(pt.y) : null;
    }

    if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) {
      return null;
    }
    return { x, y };
  }

  function snapStraightPx(anchorPx, curX, curY) {
    const dx = curX - anchorPx.x;
    const dy = curY - anchorPx.y;
    const dist = Math.hypot(dx, dy);
    if (dist === 0) return { x: curX, y: curY };

    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const snappedDeg = Math.round(angleDeg / 45) * 45;
    const rad = (snappedDeg * Math.PI) / 180;

    if (Math.abs(snappedDeg) === 0 || Math.abs(snappedDeg) === 180) {
      return { x: curX, y: anchorPx.y };
    }
    if (Math.abs(snappedDeg) === 90) {
      return { x: anchorPx.x, y: curY };
    }
    const projLen = dx * Math.cos(rad) + dy * Math.sin(rad);
    return {
      x: anchorPx.x + projLen * Math.cos(rad),
      y: anchorPx.y + projLen * Math.sin(rad),
    };
  }

  function makePointFromPx(x, y) {
    const time = safeXToTime(x);
    const price = safeCoordToPrice(y);
    return {
      x: Number(x),
      y: Number(y),
      time,
      price,
    };
  }

  function targetPriceAt(line, t) {
    const p1 = line.p1.price;
    const p2 = line.p2.price;
    const t1 = line.p1.time;
    const t2 = line.p2.time;
    if (t1 == null || t2 == null || t == null) {
      return p2 != null ? p2 : p1;
    }
    if (t2 === t1) return (p1 + p2) / 2;
    const minT = Math.min(t1, t2);
    const maxT = Math.max(t1, t2);
    const clampedT = Math.max(minT, Math.min(maxT, t));
    return p1 + ((clampedT - t1) / (t2 - t1)) * (p2 - p1);
  }

  function getPointFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    return makePointFromPx(x, y);
  }

  function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - ax, py - ay);
    let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const projX = ax + t * dx;
    const projY = ay + t * dy;
    return Math.hypot(px - projX, py - projY);
  }

  function hitTestLine(x, y) {
    const activeSym = currentSymbolSafe();
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].symbol !== activeSym) continue;
      const a = toPx(lines[i].p1, false);
      const b = toPx(lines[i].p2, false);
      if (!a || !b) continue;
      if (Math.hypot(x - a.x, y - a.y) <= 12) return { index: i, mode: "p1" };
      if (Math.hypot(x - b.x, y - b.y) <= 12) return { index: i, mode: "p2" };
      if (distToSegment(x, y, a.x, a.y, b.x, b.y) <= 11) return { index: i, mode: "move" };
    }
    return null;
  }

  function unlockCanvas() {
    if (!canvas) return;
    canvas.style.pointerEvents = "none";
    canvas.style.cursor = "";
    if (typeof onLockChart === "function") onLockChart(false);
  }

  function removeLineAt(index) {
    if (index < 0 || index >= lines.length) return;
    lines.splice(index, 1);
    if (dragState && dragState.index === index) {
      dragState = null;
      unlockCanvas();
    }
    if (lines.length === 0) {
      stopBeep();
    }
    hideDeleteMenu();
    if (typeof onRequestRender === "function") onRequestRender();
  }

  ensureDeleteMenu().addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const idx = Number(deleteMenuEl.dataset.lineIndex);
    if (Number.isInteger(idx)) {
      removeLineAt(idx);
    }
  });

  window.addEventListener(
    "pointerdown",
    (e) => {
      if (deleteMenuEl && deleteMenuEl.style.display !== "none" && e.target !== deleteMenuEl) {
        hideDeleteMenu();
      }

      if (e.button === 2 && canvas) {
        const rect = canvas.getBoundingClientRect();
        if (
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom
        ) {
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          const hit = hitTestLine(x, y);
          if (hit) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === "function") {
              e.stopImmediatePropagation();
            }
            showDeleteMenu(e.clientX, e.clientY, hit.index);
          }
        }
      }
    },
    true
  );

  window.addEventListener(
    "contextmenu",
    (e) => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const hit = hitTestLine(x, y);
        if (hit) {
          e.preventDefault();
          e.stopPropagation();
          if (typeof e.stopImmediatePropagation === "function") {
            e.stopImmediatePropagation();
          }
          showDeleteMenu(e.clientX, e.clientY, hit.index);
        }
      }
    },
    true
  );

  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      ) {
        return;
      }

      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (drawing) {
        e.preventDefault();
        e.stopPropagation();
        const pt = getPointFromEvent(e);
        draft = { symbol: currentSymbolSafe(), p1: pt, p2: pt, rang: false };
        if (typeof onRequestRender === "function") onRequestRender();
        return;
      }

      const hit = hitTestLine(x, y);
      if (hit) {
        e.preventDefault();
        e.stopPropagation();
        const target = lines[hit.index];
        const a0 = toPx(target.p1, false) || { x: target.p1.x, y: target.p1.y };
        const b0 = toPx(target.p2, false) || { x: target.p2.x, y: target.p2.y };
        canvas.style.pointerEvents = "auto";
        canvas.style.cursor = hit.mode === "move" ? "grabbing" : "nwse-resize";
        if (typeof onLockChart === "function") onLockChart(true);
        dragState = {
          index: hit.index,
          mode: hit.mode,
          startX: x,
          startY: y,
          origA: a0,
          origB: b0,
        };
        if (typeof onRequestRender === "function") onRequestRender();
      }
    },
    true
  );

  window.addEventListener(
    "pointermove",
    (e) => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (drawing && draft) {
        e.preventDefault();
        const anchor = toPx(draft.p1, true) || { x: draft.p1.x, y: draft.p1.y };
        const snapped = e.shiftKey ? snapStraightPx(anchor, x, y) : { x, y };
        draft.p2 = makePointFromPx(snapped.x, snapped.y);
        if (typeof onRequestRender === "function") onRequestRender();
        return;
      }

      if (dragState) {
        e.preventDefault();
        const line = lines[dragState.index];
        if (!line) return;

        if (dragState.mode === "p1") {
          const snapped = e.shiftKey ? snapStraightPx(dragState.origB, x, y) : { x, y };
          line.p1 = makePointFromPx(snapped.x, snapped.y);
        } else if (dragState.mode === "p2") {
          const snapped = e.shiftKey ? snapStraightPx(dragState.origA, x, y) : { x, y };
          line.p2 = makePointFromPx(snapped.x, snapped.y);
        } else if (dragState.mode === "move") {
          let dx = x - dragState.startX;
          let dy = y - dragState.startY;
          if (e.shiftKey) {
            if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
            else dx = 0;
          }
          line.p1 = makePointFromPx(dragState.origA.x + dx, dragState.origA.y + dy);
          line.p2 = makePointFromPx(dragState.origB.x + dx, dragState.origB.y + dy);
        }

        line.rang = false;
        if (typeof onRequestRender === "function") onRequestRender();
      }
    },
    true
  );

  window.addEventListener(
    "pointerup",
    (e) => {
      if (!canvas) return;

      if (draft) {
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const anchor = toPx(draft.p1, true) || { x: draft.p1.x, y: draft.p1.y };
        const snapped = e.shiftKey ? snapStraightPx(anchor, x, y) : { x, y };
        draft.p2 = makePointFromPx(snapped.x, snapped.y);

        if (Math.hypot(draft.p2.x - draft.p1.x, draft.p2.y - draft.p1.y) > 4) {
          lines.push({
            symbol: draft.symbol || currentSymbolSafe(),
            p1: { ...draft.p1 },
            p2: { ...draft.p2 },
            rang: false,
          });
        }
        draft = null;
        drawing = false;
        unlockCanvas();
        if (typeof onRequestRender === "function") onRequestRender();
        return;
      }

      if (dragState) {
        dragState = null;
        unlockCanvas();
        if (typeof onRequestRender === "function") onRequestRender();
      }
    },
    true
  );

  return {
    startDraw() {
      if (!canvas) return;
      hideDeleteMenu();
      drawing = true;
      dragState = null;
      canvas.style.pointerEvents = "auto";
      canvas.style.cursor = "crosshair";
      if (typeof onLockChart === "function") onLockChart(true);
    },
    onTick(price, time, symbol) {
      const p = Number(price);
      if (!Number.isFinite(p)) return;
      const sym = symbol ? String(symbol) : currentSymbolSafe();
      const prev = lastTickBySymbol.get(sym);
      const t =
        time != null && Number.isFinite(Number(time))
          ? Number(time)
          : prev
          ? prev.time
          : Math.floor(Date.now() / 1000);

      if (!prev) {
        lastTickBySymbol.set(sym, { price: p, time: t });
        return;
      }

      const prevPrice = prev.price;
      const prevTime = prev.time;

      for (const line of lines) {
        if (line.rang) continue;
        if (line.symbol !== sym) continue;

        const targetPrev = targetPriceAt(line, prevTime ?? t);
        const targetCurr = targetPriceAt(line, t);
        if (targetPrev == null || targetCurr == null) continue;

        const hitUp = prevPrice < targetPrev && p >= targetCurr;
        const hitDown = prevPrice > targetPrev && p <= targetCurr;
        if (hitUp || hitDown || p === targetCurr) {
          line.rang = true;
          beep();
          showAlertToast(sym, p);
          if (line.symbol === currentSymbolSafe() && typeof onRequestRender === "function") {
            onRequestRender();
          }
        }
      }

      lastTickBySymbol.set(sym, { price: p, time: t });
    },
    draw(ctx) {
      const activeSym = currentSymbolSafe();
      const visibleLines = lines.filter((l) => l.symbol === activeSym);
      const list = draft ? [...visibleLines, draft] : visibleLines;

      for (const line of list) {
        const isEditingThis =
          Boolean(draft && line === draft) ||
          Boolean(dragState && lines[dragState.index] === line);
        const a = toPx(line.p1, isEditingThis);
        const b = toPx(line.p2, isEditingThis);
        if (!a || !b) continue;

        ctx.save();
        ctx.strokeStyle = line.rang ? "#888" : "#ff6d00";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        for (const pt of [a, b]) {
          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = line.rang ? "#888" : "#ff6d00";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    },
    clearAll() {
      stopBeep();
      hideDeleteMenu();
      const activeSym = currentSymbolSafe();
      lines = lines.filter((l) => l.symbol !== activeSym);
      draft = null;
      dragState = null;
      drawing = false;
      unlockCanvas();
      if (typeof onRequestRender === "function") onRequestRender();
    },
  };
};