(function () {
  const SPEED_MS = [1000, 500, 200, 80];
  const SPEED_LABELS = ["1x", "2x", "5x", "10x"];

  window.createBarReplay = function createBarReplay(opts) {
    const {
      chartStage,
      chart,
      candleSeries,
      getCandles,
      setActiveCandles,
      onUpdateUi,
      onRenderOverlays,
    } = opts;

    let active = false;
    let pickingCut = false;
    let clockFrozen = false;
    let playing = false;
    let speedIdx = 1;
    let fullHistory = [];
    let cutIndex = 0;
    let currentIdx = 0;
    let timerId = null;

    const topbar = document.querySelector(".tv-topbar");
    const host = topbar || chartStage || document.body;

    if (topbar) {
      const pos = getComputedStyle(topbar).position;
      if (!pos || pos === "static") {
        topbar.style.position = "relative";
      }
    }

    const centerWrap = document.createElement("div");
    centerWrap.id = "tvReplayTopCenter";
    centerWrap.style.cssText = [
      "position:fixed",
      "top:6px",
      "left:50%",
      "transform:translateX(-50%)",
      "display:inline-flex",
      "align-items:center",
      "justify-content:center",
      "z-index:50",
      "pointer-events:auto",
    ].join(";");

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.id = "tvReplayOpenBtn";
    openBtn.textContent = "⏪ Replay";
    openBtn.title = "Bật Replay và chọn nến cắt trên chart";
    openBtn.style.cssText = [
      "background:#131722",
      "color:#ffffff",
      "border:1.5px solid rgba(255,255,255,0.38)",
      "border-radius:8px",
      "padding:5px 14px",
      "font-size:12px",
      "font-weight:700",
      "letter-spacing:0.2px",
      "line-height:1.2",
      "cursor:pointer",
      "user-select:none",
      "white-space:nowrap",
      "box-shadow:0 4px 14px rgba(0,0,0,0.35)",
    ].join(";");

    const barEl = document.createElement("div");
    barEl.id = "tvReplayBar";
    barEl.style.cssText = [
      "display:none",
      "align-items:center",
      "gap:6px",
      "padding:4px 8px",
      "border-radius:6px",
      "background:rgba(19,23,34,0.96)",
      "color:#f3f4f6",
      "font-size:12px",
      "font-family:sans-serif",
      "box-shadow:0 4px 14px rgba(0,0,0,0.32)",
      "user-select:none",
      "white-space:nowrap",
    ].join(";");

    const btnCss = [
      "background:#283044",
      "color:#f3f4f6",
      "border:1px solid rgba(255,255,255,0.16)",
      "border-radius:4px",
      "padding:3px 8px",
      "cursor:pointer",
      "font-size:12px",
      "font-weight:600",
    ].join(";");

    const pickBtn = document.createElement("button");
    pickBtn.type = "button";
    pickBtn.textContent = "✂ Chọn điểm tua";
    pickBtn.style.cssText = btnCss;

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.textContent = "⏮ -1";
    prevBtn.title = "Tua lùi 1 nến";
    prevBtn.style.cssText = btnCss;

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.textContent = "▶ Play";
    playBtn.style.cssText = btnCss;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.textContent = "⏭ +1";
    nextBtn.style.cssText = btnCss;

    const speedBtn = document.createElement("button");
    speedBtn.type = "button";
    speedBtn.textContent = SPEED_LABELS[speedIdx];
    speedBtn.style.cssText = btnCss;

    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "1";
    slider.max = "100";
    slider.value = "1";
    slider.style.cssText = "width:110px;cursor:pointer;";

    const counterEl = document.createElement("span");
    counterEl.textContent = "0/0";
    counterEl.style.cssText =
      "font-family:monospace;font-size:11px;min-width:74px;text-align:center;";

    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.textContent = "✕ Thoát";
    exitBtn.style.cssText =
      btnCss + ";background:#7f1d1d;border-color:rgba(248,113,113,0.45);";

    barEl.append(
      pickBtn,
      prevBtn,
      playBtn,
      nextBtn,
      speedBtn,
      slider,
      counterEl,
      exitBtn
    );

    centerWrap.append(openBtn, barEl);
    host.append(centerWrap);

    function syncPickButtonUi() {
      pickBtn.style.background = pickingCut ? "#1d4ed8" : "#283044";
      pickBtn.textContent = pickingCut ? "✂ Đang chọn nến..." : "✂ Chọn điểm tua";
    }

    function stopTimer() {
      if (timerId != null) {
        clearInterval(timerId);
        timerId = null;
      }
      playing = false;
      playBtn.textContent = "▶ Play";
    }

    function focusReplayRightEdge(sliceLen) {
      if (!chart || sliceLen <= 0) return;
      const range = chart.timeScale().getVisibleLogicalRange();
      const span =
        range && Number.isFinite(range.from) && Number.isFinite(range.to)
          ? Math.max(20, Math.min(250, range.to - range.from))
          : 100;
      const to = sliceLen - 1 + 10;
      const from = to - span;
      chart.priceScale("right").applyOptions({ autoScale: true });
      chart.timeScale().setVisibleLogicalRange({ from, to });
      requestAnimationFrame(() => {
        chart.timeScale().setVisibleLogicalRange({ from, to });
      });
    }

    function renderSlice(shouldFocusRight = false) {
      const slice = fullHistory.slice(0, currentIdx + 1);
      setActiveCandles(slice);
      candleSeries.setData(slice);
      if (shouldFocusRight) {
        focusReplayRightEdge(slice.length);
      }
      const lastBar = slice.length > 0 ? { ...slice[slice.length - 1] } : null;
      if (typeof onUpdateUi === "function") {
        onUpdateUi(lastBar);
      }
      if (typeof onRenderOverlays === "function") {
        onRenderOverlays();
      }
      slider.value = String(Math.max(1, currentIdx + 1));
      counterEl.textContent = `${currentIdx + 1}/${fullHistory.length}`;
    }

    function stepForward() {
      if (!active || !clockFrozen) return false;
      if (currentIdx + 1 >= fullHistory.length) {
        stopTimer();
        return false;
      }
      currentIdx += 1;
      renderSlice(false);
      return true;
    }

    function stepBackward() {
      if (!active || !clockFrozen) return;
      stopTimer();
      currentIdx = Math.max(5, currentIdx - 1);
      renderSlice(false);
    }

    function startTimer() {
      if (!clockFrozen) return;
      stopTimer();
      playing = true;
      playBtn.textContent = "⏸ Pause";
      timerId = setInterval(() => {
        if (!stepForward()) {
          stopTimer();
        }
      }, SPEED_MS[speedIdx]);
    }

    function setCutIndex(idx, shouldFocusRight = false) {
      const clamped = Math.max(5, Math.min(fullHistory.length - 1, idx));
      cutIndex = clamped;
      currentIdx = clamped;
      pickingCut = false;
      clockFrozen = true;
      syncPickButtonUi();
      barEl.style.display = "inline-flex";
      openBtn.style.display = "none";
      slider.max = String(fullHistory.length);
      renderSlice(shouldFocusRight);
      if (typeof onUpdateUi === "function") {
        const lastBar = fullHistory[currentIdx] ? { ...fullHistory[currentIdx] } : null;
        onUpdateUi(lastBar);
      }
    }

    function findIndexAtOrBeforeTime(list, targetSec) {
      const sec = Number(targetSec);
      if (!Array.isArray(list) || list.length === 0 || !Number.isFinite(sec)) {
        return Math.max(5, (list ? list.length : 1) - 1);
      }
      let idx = -1;
      for (let i = 0; i < list.length; i++) {
        if (Number(list[i].time) <= sec) {
          idx = i;
        } else {
          break;
        }
      }
      if (idx < 0) idx = 5;
      return Math.max(5, Math.min(list.length - 1, idx));
    }

    function applyCutAtTime(targetSec, newCandles) {
      const src =
        Array.isArray(newCandles) && newCandles.length > 0
          ? newCandles
          : fullHistory.length > 0
          ? fullHistory
          : getCandles();
      if (!Array.isArray(src) || src.length < 10) return;
      stopTimer();
      fullHistory = src.map((c) => ({ ...c }));
      active = true;
      const idx = findIndexAtOrBeforeTime(fullHistory, targetSec);
      setCutIndex(idx, true);
    }

    function prepareReplaySelection() {
      const src = getCandles();
      if (!Array.isArray(src) || src.length < 15) return;
      stopTimer();
      fullHistory = src.map((c) => ({ ...c }));
      active = true;
      pickingCut = true;
      clockFrozen = false;
      currentIdx = fullHistory.length - 1;
      cutIndex = currentIdx;
      syncPickButtonUi();
      barEl.style.display = "inline-flex";
      openBtn.style.display = "none";
      slider.max = String(fullHistory.length);
      slider.value = String(fullHistory.length);
      counterEl.textContent = `Chọn nến / ${fullHistory.length}`;
    }

    function stopReplay() {
      stopTimer();
      pickingCut = false;
      clockFrozen = false;
      active = false;
      barEl.style.display = "none";
      openBtn.style.display = "inline-block";
      syncPickButtonUi();
      const restored = fullHistory.map((c) => ({ ...c }));
      fullHistory = [];
      if (restored.length > 0) {
        setActiveCandles(restored);
        candleSeries.setData(restored);
        if (typeof onUpdateUi === "function") {
          onUpdateUi({ ...restored[restored.length - 1] });
        }
        if (typeof onRenderOverlays === "function") {
          onRenderOverlays();
        }
      }
    }

    chart.subscribeClick((param) => {
      if (!active || !pickingCut || !param || param.time == null) return;
      const targetSec = Number(param.time);
      if (!Number.isFinite(targetSec)) return;
      const foundIdx = fullHistory.findIndex((c) => Number(c.time) >= targetSec);
      setCutIndex(foundIdx >= 0 ? foundIdx : fullHistory.length - 1, false);
    });

    openBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!active) prepareReplaySelection();
    });

    pickBtn.addEventListener("click", () => {
      stopTimer();
      pickingCut = !pickingCut;
      syncPickButtonUi();
      counterEl.textContent = pickingCut
        ? `Chọn nến / ${fullHistory.length}`
        : `${currentIdx + 1}/${fullHistory.length}`;
    });

    prevBtn.addEventListener("click", stepBackward);
    nextBtn.addEventListener("click", () => {
      if (!clockFrozen) return;
      stopTimer();
      stepForward();
    });

    playBtn.addEventListener("click", () => {
      if (!active || !clockFrozen) return;
      if (playing) {
        stopTimer();
      } else {
        if (currentIdx + 1 >= fullHistory.length) {
          currentIdx = cutIndex;
        }
        startTimer();
      }
    });

    speedBtn.addEventListener("click", () => {
      speedIdx = (speedIdx + 1) % SPEED_MS.length;
      speedBtn.textContent = SPEED_LABELS[speedIdx];
      if (playing && clockFrozen) {
        startTimer();
      }
    });

    slider.addEventListener("input", () => {
      if (!active || !clockFrozen) return;
      stopTimer();
      currentIdx = Math.max(
        5,
        Math.min(fullHistory.length - 1, Number(slider.value) - 1)
      );
      renderSlice(false);
    });

    exitBtn.addEventListener("click", stopReplay);

    return {
      startReplay: prepareReplaySelection,
      prepareReplaySelection,
      stopReplay,
      applyCutAtTime,
      getCutTime: () => {
        if (!clockFrozen) return null;
        const bar = fullHistory[currentIdx] || fullHistory[cutIndex];
        return bar && bar.time != null ? Number(bar.time) : null;
      },
      isActive: () => active,
      isClockFrozen: () => clockFrozen,
      toggle: () => {
        if (active) stopReplay();
        else prepareReplaySelection();
      },
    };
  };
})();