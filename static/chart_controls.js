
(function () {
  const TF_LABELS = {
    M1: "1m",
    M5: "5m",
    M15: "15m",
    H1: "1h",
    H4: "4h",
    D1: "1D",
  };

  const DEFAULT_VISIBLE_BARS = 100;
  const DEFAULT_RIGHT_PAD = 10;

  window.createChartControls = function createChartControls(opts) {
    const {
      chartStage,
      chartContainer,
      drawCanvas,
      tfGroup,
      resetViewBtn,
      clearDrawingsBtn,
      legendSymbol,
      legendTf,
      candleTimerEl,
      legendOhlc,
      toolButtons,
      getCurrentSymbol,
      getCurrentTf,
      setCurrentTf,
      getCurrentCandles,
      getLastCandle,
      getTimeSession,
      getDrawingLayer,
      getBarReplay,
      getWatchlistWs,
      onSwitchTf,
      onExpandHistory,
    } = opts || {};

    let hasInitialView = false;
    let suppressAutoExpand = false;
    let drawRafId = null;
    let syncAfterZoomRaf = null;
    let burstTimerId = null;
    let isDraggingRightAxis = false;

    const currentSymbol = () => (typeof getCurrentSymbol === "function" ? getCurrentSymbol() : "");
    const currentTf = () => (typeof getCurrentTf === "function" ? getCurrentTf() : "M5");
    const currentCandles = () =>
      typeof getCurrentCandles === "function" ? getCurrentCandles() : [];
    const lastCandle = () => (typeof getLastCandle === "function" ? getLastCandle() : null);
    const timeSession = () => (typeof getTimeSession === "function" ? getTimeSession() : null);
    const drawingLayer = () =>
      typeof getDrawingLayer === "function" ? getDrawingLayer() : null;
    const barReplay = () => (typeof getBarReplay === "function" ? getBarReplay() : null);
    const watchlistWs = () =>
      typeof getWatchlistWs === "function" ? getWatchlistWs() : null;

    function isReplayActive() {
      const rp = barReplay();
      return Boolean(rp && typeof rp.isActive === "function" && rp.isActive());
    }

    function isReplayClockFrozen() {
      const rp = barReplay();
      return Boolean(rp && typeof rp.isClockFrozen === "function" && rp.isClockFrozen());
    }

    function formatPriceSafe(val, sym) {
      const ts = timeSession();
      if (ts && typeof ts.formatPrice === "function") {
        return ts.formatPrice(val, sym);
      }
      return val == null || !Number.isFinite(Number(val)) ? "--" : Number(val).toFixed(2);
    }

    function getRemainingCountdownStr() {
      if (isReplayClockFrozen()) {
        return "";
      }
      const ts = timeSession();
      if (ts && typeof ts.getRemainingCountdownStr === "function") {
        return ts.getRemainingCountdownStr();
      }
      return "";
    }

    function syncAxisPriceAndTimer() {
      const dl = drawingLayer();
      const lc = lastCandle();
      const timerStr = currentSymbol() && !isReplayClockFrozen() ? getRemainingCountdownStr() : "";
      if (dl && typeof dl.setLivePriceAndTimer === "function") {
        dl.setLivePriceAndTimer(lc ? lc.close : null, timerStr);
      }
    }

    function updateCandleTimer() {
      const ts = timeSession();
      const timerStr = getRemainingCountdownStr();
      if (candleTimerEl) {
        candleTimerEl.textContent = timerStr;
      }
      if (ts && typeof ts.updateVnClockBadge === "function") {
        ts.updateVnClockBadge();
      }
    }

    function updateLegend(candle) {
      const sym = currentSymbol();
      const tf = currentTf();
      if (legendSymbol) legendSymbol.textContent = sym || "--";
      if (legendTf) legendTf.textContent = TF_LABELS[tf] || tf;
      if (!legendOhlc) return;
      if (!candle) {
        legendOhlc.textContent = "O: --   H: --   L: --   C: --";
        return;
      }
      const o = formatPriceSafe(candle.open, sym);
      const h = formatPriceSafe(candle.high, sym);
      const l = formatPriceSafe(candle.low, sym);
      const c = formatPriceSafe(candle.close, sym);
      legendOhlc.textContent = `O: ${o}   H: ${h}   L: ${l}   C: ${c}`;
    }

    const rect = chartContainer.getBoundingClientRect();
    let chartRef = null;

    const chart = LightweightCharts.createChart(chartContainer, {
      width: Math.max(300, Math.floor(rect.width)),
      height: Math.max(300, Math.floor(rect.height)),
      layout: {
        background: { color: "#ced3de" },
        textColor: "#131722",
        fontSize: 12,
      },
      localization: {
        timeFormatter: (time) => {
          const ts = timeSession();
          return ts && typeof ts.formatVnAxisTime === "function"
            ? ts.formatVnAxisTime(time)
            : "";
        },
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { visible: false },
      },
      crosshair: {
        mode: LightweightCharts.CrosshairMode.Normal,
        vertLine: {
          color: "#6b7280",
          width: 1,
          style: LightweightCharts.LineStyle.Dashed,
          labelBackgroundColor: "#131722",
        },
        horzLine: {
          color: "#6b7280",
          width: 1,
          style: LightweightCharts.LineStyle.Dashed,
          labelBackgroundColor: "#131722",
        },
      },
      rightPriceScale: {
        borderColor: "#b0b7c6",
        scaleMargins: {
          top: 0.08,
          bottom: 0.08,
        },
      },
      timeScale: {
        borderColor: "#b0b7c6",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 10,
        minBarSpacing: 0.5,
        tickMarkFormatter: (time) => {
          const ts = timeSession();
          return ts && typeof ts.formatVnAxisTime === "function"
            ? ts.formatVnAxisTime(time)
            : "";
        },
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: {
          time: true,
          price: true,
        },
        mouseWheel: true,
        pinch: true,
      },
    });
    chartRef = chart;

    const candleOptions = {
      upColor: "#ffffff",
      downColor: "#131722",
      borderUpColor: "#131722",
      borderDownColor: "#131722",
      wickUpColor: "#131722",
      wickDownColor: "#131722",
      lastValueVisible: false,
      priceLineVisible: false,
    };

    const candleSeries =
      typeof chart.addCandlestickSeries === "function"
        ? chart.addCandlestickSeries(candleOptions)
        : chart.addSeries(LightweightCharts.CandlestickSeries, candleOptions);

    function renderNow() {
      if (drawRafId != null) {
        cancelAnimationFrame(drawRafId);
        drawRafId = null;
      }
      const dl = drawingLayer();
      const ts = timeSession();
      if (dl && typeof dl.render === "function") {
        dl.render();
      }
      if (ts && typeof ts.drawSessionBreaksOverlay === "function") {
        ts.drawSessionBreaksOverlay();
      }
      if (window.miniAlert && typeof window.miniAlert.draw === "function" && drawCanvas) {
        const ctx = drawCanvas.getContext("2d");
        if (ctx) {
          window.miniAlert.draw(ctx);
        }
      }
    }

    function scheduleDrawingRender() {
      if (drawRafId != null) return;
      drawRafId = requestAnimationFrame(() => {
        drawRafId = null;
        renderNow();
      });
    }

    function syncOverlayImmediateAndNextFrame() {
      renderNow();
      if (syncAfterZoomRaf != null) return;
      syncAfterZoomRaf = requestAnimationFrame(() => {
        syncAfterZoomRaf = null;
        renderNow();
      });
    }

    function burstDrawingRender() {
      renderNow();
      requestAnimationFrame(() => {
        renderNow();
        requestAnimationFrame(() => {
          renderNow();
        });
      });
      if (burstTimerId != null) {
        clearTimeout(burstTimerId);
      }
      burstTimerId = setTimeout(() => {
        burstTimerId = null;
        renderNow();
      }, 60);
    }

    function applyDefaultResetView() {
      const candles = currentCandles();
      chart.priceScale("right").applyOptions({ autoScale: true });
      const total = candles.length;
      if (total > 0) {
        const to = total - 1 + DEFAULT_RIGHT_PAD;
        const from = Math.max(0, to - DEFAULT_VISIBLE_BARS);
        chart.timeScale().setVisibleLogicalRange({ from, to });
      } else {
        chart.timeScale().fitContent();
      }
      burstDrawingRender();
    }

    // Ghi nhớ cây nến ở chính giữa màn hình trước khi đổi timeframe.
    function captureViewAnchor(candlesList) {
      const list =
        Array.isArray(candlesList) && candlesList.length > 0
          ? candlesList
          : currentCandles();

      if (!hasInitialView || list.length === 0) return null;

      const range = chart.timeScale().getVisibleLogicalRange();

      if (
        !range ||
        !Number.isFinite(range.from) ||
        !Number.isFinite(range.to)
      ) {
        return null;
      }

      const centerLogical = (range.from + range.to) / 2;
      const leftIdx = Math.max(
        0,
        Math.min(list.length - 1, Math.floor(centerLogical))
      );
      const rightIdx = Math.max(
        0,
        Math.min(list.length - 1, Math.ceil(centerLogical))
      );

      const fraction = centerLogical - Math.floor(centerLogical);

      const anchorTime =
        Number(list[leftIdx].time) * (1 - fraction) +
        Number(list[rightIdx].time) * fraction;

      return {
        anchorTime,
        span: Math.max(5, range.to - range.from),
        centerRatio: 0.5,
      };
    }

    function findClosestCandleIndexByTime(candles, targetTime) {
      if (!Array.isArray(candles) || candles.length === 0) return 0;

      let lo = 0;
      let hi = candles.length - 1;

      while (lo < hi) {
        const mid = (lo + hi) >> 1;

        if (Number(candles[mid].time) < targetTime) {
          lo = mid + 1;
        } else {
          hi = mid;
        }
      }

      if (lo > 0) {
        const prevDiff = Math.abs(Number(candles[lo - 1].time) - targetTime);
        const currDiff = Math.abs(Number(candles[lo].time) - targetTime);

        if (prevDiff < currDiff) return lo - 1;
      }

      return lo;
    }

    function applyLogicalRangeSafe(fromVal, toVal) {
      suppressAutoExpand = true;

      chart.timeScale().setVisibleLogicalRange({
        from: fromVal,
        to: toVal,
      });

      requestAnimationFrame(() => {
        chart.timeScale().setVisibleLogicalRange({
          from: fromVal,
          to: toVal,
        });

        setTimeout(() => {
          suppressAutoExpand = false;
        }, 120);
      });
    }

    // Khôi phục đúng vị trí trung tâm sau khi đổi timeframe.
    function restoreViewByAnchor(anchor, prevRange, prevCount, nextCandles) {
      chart.priceScale("right").applyOptions({ autoScale: true });

      const nextCount = Array.isArray(nextCandles)
        ? nextCandles.length
        : 0;

      if (nextCount === 0) {
        applyDefaultResetView();
        return;
      }

      if (anchor && Number.isFinite(anchor.anchorTime)) {
        const targetIdx = findClosestCandleIndexByTime(
          nextCandles,
          anchor.anchorTime
        );

        const span = Math.max(5, anchor.span || DEFAULT_VISIBLE_BARS);
        const centerRatio = Number.isFinite(anchor.centerRatio)
          ? anchor.centerRatio
          : 0.5;

        const nextFrom = targetIdx - span * centerRatio;
        const nextTo = nextFrom + span;

        applyLogicalRangeSafe(nextFrom, nextTo);
        burstDrawingRender();
        return;
      }

      if (
        prevRange &&
        Number.isFinite(prevRange.from) &&
        Number.isFinite(prevRange.to)
      ) {
        const span = Math.max(5, prevRange.to - prevRange.from);
        const offsetFromRight =
          prevCount > 0 ? prevCount - prevRange.to : DEFAULT_RIGHT_PAD;

        const nextTo = nextCount - offsetFromRight;
        const nextFrom = nextTo - span;

        applyLogicalRangeSafe(nextFrom, nextTo);
        burstDrawingRender();
        return;
      }

      applyDefaultResetView();
    }

    chart.subscribeCrosshairMove((param) => {
      if (!param || !param.time) {
        updateLegend(lastCandle());
        return;
      }

      const bar = param.seriesData.get(candleSeries);

      if (bar && bar.open != null) {
        updateLegend(bar);
      } else {
        updateLegend(lastCandle());
      }
    });

    chart.timeScale().subscribeVisibleTimeRangeChange(
      syncOverlayImmediateAndNextFrame
    );

    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      syncOverlayImmediateAndNextFrame();

      if (suppressAutoExpand || isReplayActive()) return;

      if (typeof onExpandHistory === "function") {
        onExpandHistory(range);
      }
    });

    const rightPriceScale =
      typeof chart.priceScale === "function"
        ? chart.priceScale("right")
        : null;

    if (
      rightPriceScale &&
      typeof rightPriceScale.subscribeVisiblePriceRangeChange === "function"
    ) {
      rightPriceScale.subscribeVisiblePriceRangeChange(
        syncOverlayImmediateAndNextFrame
      );
    }

    if (chartContainer) {
      chartContainer.addEventListener(
        "pointerdown",
        (e) => {
          const rectNow = chartContainer.getBoundingClientRect();

          if (
            e.clientX >= rectNow.right - 85 &&
            e.clientX <= rectNow.right
          ) {
            isDraggingRightAxis = true;
            syncOverlayImmediateAndNextFrame();
          }
        },
        true
      );
    }

    window.addEventListener(
      "pointermove",
      () => {
        if (isDraggingRightAxis) {
          syncOverlayImmediateAndNextFrame();
        }
      },
      { passive: true }
    );

    window.addEventListener(
      "pointerup",
      () => {
        if (isDraggingRightAxis) {
          isDraggingRightAxis = false;
          syncOverlayImmediateAndNextFrame();
        }
      },
      { passive: true }
    );

    window.addEventListener("resize", () => {
      const r = chartContainer.getBoundingClientRect();

      chart.applyOptions({
        width: Math.max(300, Math.floor(r.width)),
        height: Math.max(300, Math.floor(r.height)),
      });

      const dl = drawingLayer();
      const ts = timeSession();

      if (dl && typeof dl.resize === "function") {
        dl.resize();
      }

      if (ts && typeof ts.resizeSessionBreakCanvas === "function") {
        ts.resizeSessionBreakCanvas();
      }

      burstDrawingRender();
    });

    if (resetViewBtn) {
      resetViewBtn.addEventListener("click", () => {
        applyDefaultResetView();
      });
    }

    if (tfGroup) {
      tfGroup.addEventListener("click", async (e) => {
        const btn = e.target.closest("button[data-tf]");
        if (!btn) return;

        const anchorBeforeSwitch = captureViewAnchor(currentCandles());

        const rp = barReplay();

        const replayCutTime =
          rp && typeof rp.isActive === "function" && rp.isActive()
            ? rp.getCutTime()
            : null;

        if (typeof setCurrentTf === "function") {
          setCurrentTf(btn.dataset.tf);
        }

        tfGroup.querySelectorAll("button").forEach((b) => {
          b.classList.toggle("active", b === btn);
        });

        updateLegend(lastCandle());
        updateCandleTimer();
        burstDrawingRender();

        if (typeof onSwitchTf === "function") {
          await onSwitchTf(anchorBeforeSwitch, replayCutTime);
        }
      });
    }

    if (Array.isArray(toolButtons)) {
      for (const btn of toolButtons) {
        btn.addEventListener("click", () => {
          toolButtons.forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");

          const dl = drawingLayer();

          if (dl && typeof dl.setTool === "function") {
            dl.setTool(btn.dataset.tool);
          }
        });
      }
    }

    if (clearDrawingsBtn) {
      clearDrawingsBtn.addEventListener("click", () => {
        const dl = drawingLayer();

        if (dl && typeof dl.clearAll === "function") {
          dl.clearAll();
        }
      });
    }

    document.addEventListener("keydown", async (e) => {
      const activeEl = document.activeElement;

      if (
        activeEl &&
        (
          ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(activeEl.tagName) ||
          activeEl.isContentEditable
        )
      ) {
        return;
      }

      const wl = watchlistWs();

      if ((e.code === "Space" || e.key === " ") && wl) {
        e.preventDefault();
        await wl.cycleWatchlistChartSymbol(e.shiftKey);
      }
    });

    return {
      chart: chartRef,
      candleSeries,
      formatPriceSafe,
      getRemainingCountdownStr,
      syncAxisPriceAndTimer,
      updateCandleTimer,
      updateLegend,
      renderNow,
      scheduleDrawingRender,
      burstDrawingRender,
      applyDefaultResetView,
      captureViewAnchor,
      applyLogicalRangeSafe,
      restoreViewByAnchor,
      getVisibleLogicalRange: () =>
        chart.timeScale().getVisibleLogicalRange(),
      hasInitialView: () => hasInitialView,
      markInitialViewDone: () => {
        hasInitialView = true;
      },
      setSuppressAutoExpand: (val) => {
        suppressAutoExpand = Boolean(val);
      },
    };
  };
})();
