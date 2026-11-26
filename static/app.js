(async function () {
  const chartStage = document.querySelector(".tv-chart-stage");
  const chartContainer = document.getElementById("chart");
  const drawCanvas = document.getElementById("drawCanvas");
  const symbolSelect = document.getElementById("symbolSelect");
  const watchlistInput = document.getElementById("watchlistInput");
  const mt5SymbolDatalist = document.getElementById("mt5SymbolDatalist");
  const addWatchlistBtn = document.getElementById("addWatchlistBtn");
  const symbolCount = document.getElementById("symbolCount");
  const watchlistItems = document.getElementById("watchlistItems");
  const tfGroup = document.getElementById("tfGroup");
  const statusBadge = document.getElementById("statusBadge");
  const resetViewBtn = document.getElementById("resetViewBtn");
  const clearDrawingsBtn = document.getElementById("clearDrawingsBtn");
  const legendSymbol = document.getElementById("legendSymbol");
  const legendTf = document.getElementById("legendTf");
  const candleTimerEl = document.getElementById("candleTimer");
  const legendOhlc = document.getElementById("legendOhlc");
  const toolButtons = Array.from(document.querySelectorAll(".tv-tool[data-tool]"));
  const alertLineBtn = document.getElementById("alertLineBtn");

  let currentSymbol = "";
  let currentTf = "M5";
  let currentCandles = [];
  let lastCandle = null;
  let lastServerTime = Math.floor(Date.now() / 1000);
  let loadSeq = 0;

  // Trạng thái gộp cập nhật khi có tick dày
  let tickRafId = null;
  let pendingTickCandle = null;
  let pendingCandlesDirty = false;
  let autoExpandTimerId = null;

  const getNowSec = () => Math.max(Math.floor(Date.now() / 1000), lastServerTime);

  const TF_SECONDS = {
    M1: 60,
    M5: 300,
    M15: 900,
    H1: 3600,
    H4: 14400,
    D1: 86400,
  };

  let timeSession = null;
  let drawingLayer = null;
  let barReplay = null;
  let watchlistWs = null;
  let historyLoader = null;

  function clearPendingTickFlush() {
    if (tickRafId != null) {
      cancelAnimationFrame(tickRafId);
      tickRafId = null;
    }
    pendingTickCandle = null;
    pendingCandlesDirty = false;
  }

  function scheduleAutoExpandRelease(delayMs = 120) {
    if (autoExpandTimerId != null) {
      clearTimeout(autoExpandTimerId);
    }
    autoExpandTimerId = setTimeout(() => {
      autoExpandTimerId = null;
      if (chartControls) {
        chartControls.setSuppressAutoExpand(false);
      }
    }, delayMs);
  }

  function flushTickUpdates() {
    tickRafId = null;
    const candleToApply = pendingTickCandle;
    const syncCandles = pendingCandlesDirty;
    pendingTickCandle = null;
    pendingCandlesDirty = false;

    if (!candleToApply) return;

    const snapshot = { ...candleToApply };
    if (syncCandles && currentCandles.length > 0) {
      currentCandles[currentCandles.length - 1] = snapshot;
      if (drawingLayer && typeof drawingLayer.setCandles === "function") {
        drawingLayer.setCandles(currentCandles);
      }
    }

    candleSeries.update(snapshot);
    chartControls.updateLegend(snapshot);
    chartControls.updateCandleTimer();
    chartControls.syncAxisPriceAndTimer();
    chartControls.scheduleDrawingRender();
  }

  const chartControls = window.createChartControls({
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
    getCurrentSymbol: () => currentSymbol,
    getCurrentTf: () => currentTf,
    setCurrentTf: (nextTf) => {
      currentTf = nextTf;
    },
    getCurrentCandles: () => currentCandles,
    getLastCandle: () => lastCandle,
    getTimeSession: () => timeSession,
    getDrawingLayer: () => drawingLayer,
    getBarReplay: () => barReplay,
    getWatchlistWs: () => watchlistWs,
    onSwitchTf: async (anchorBeforeSwitch, replayCutTime) => {
      await loadHistoryAndConnect(anchorBeforeSwitch, replayCutTime);
    },
    onExpandHistory: (range) => {
      if (!historyLoader) return;
      const seqAtStart = loadSeq;
      const symAtStart = currentSymbol;
      const tfAtStart = currentTf;
      historyLoader.expandOlderHistoryIfNeeded({
        logicalRange: range,
        suppressAutoExpand: false,
        isReplayActive: Boolean(barReplay && barReplay.isActive()),
        currentSymbol: symAtStart,
        currentTf: tfAtStart,
        currentCandles,
        isLoadValid: () =>
          seqAtStart === loadSeq && currentSymbol === symAtStart && currentTf === tfAtStart,
      });
    },
  });

  const { chart, candleSeries } = chartControls;

  timeSession =
    typeof window.createTimeSession === "function"
      ? window.createTimeSession({
          chartStage,
          chartContainer,
          chart,
          getTf: () => currentTf,
          getNowSec,
          getCandles: () => currentCandles,
        })
      : null;

  drawingLayer = window.createDrawingLayer(
    drawCanvas,
    chart,
    candleSeries,
    () => currentSymbol
  );
  drawingLayer.resize();

  const miniAlert =
    typeof window.createMiniLineAlert === "function"
      ? window.createMiniLineAlert({
          canvas: drawCanvas,
          series: candleSeries,
          getSymbol: () => currentSymbol,
          getTime: (x) => {
            const ts = chart && chart.timeScale ? chart.timeScale() : null;
            const t = ts && ts.coordinateToTime ? ts.coordinateToTime(x) : null;
            if (typeof t === "number") return t;
            if (t && typeof t === "object" && t.year) {
              return Math.floor(Date.UTC(t.year, t.month - 1, t.day) / 1000);
            }
            if (ts && ts.coordinateToLogical && currentCandles.length > 0) {
              const logical = ts.coordinateToLogical(x);
              const stepSec = TF_SECONDS[currentTf] || 300;
              if (Number.isFinite(logical)) {
                const lastIdx = currentCandles.length - 1;
                const baseTime = Number(currentCandles[lastIdx].time);
                return Math.round(baseTime + (logical - lastIdx) * stepSec);
              }
            }
            return lastCandle ? Number(lastCandle.time) : getNowSec();
          },
          timeToX: (timeSec) => {
            const ts = chart && chart.timeScale ? chart.timeScale() : null;
            if (!ts || timeSec == null || !Number.isFinite(Number(timeSec))) return null;
            if (ts.timeToCoordinate) {
              const x = ts.timeToCoordinate(Number(timeSec));
              if (x != null && Number.isFinite(Number(x))) return Number(x);
            }
            if (ts.logicalToCoordinate && currentCandles.length > 0) {
              const stepSec = TF_SECONDS[currentTf] || 300;
              const lastIdx = currentCandles.length - 1;
              const baseTime = Number(currentCandles[lastIdx].time);
              const logical = lastIdx + (Number(timeSec) - baseTime) / stepSec;
              const x = ts.logicalToCoordinate(logical);
              if (x != null && Number.isFinite(Number(x))) return Number(x);
            }
            return null;
          },
          onRequestRender: () => {
            chartControls.renderNow();
          },
          onLockChart: (locked) => {
            if (chart && chart.applyOptions) {
              chart.applyOptions({
                handleScroll: !locked,
                handleScale: !locked,
              });
            }
          },
        })
      : null;

  window.miniAlert = miniAlert;

  if (alertLineBtn) {
    alertLineBtn.addEventListener("click", () => {
      if (miniAlert) miniAlert.startDraw();
    });
  }

  barReplay =
    typeof window.createBarReplay === "function"
      ? window.createBarReplay({
          chartStage,
          chart,
          candleSeries,
          getCandles: () => currentCandles,
          setActiveCandles: (nextList) => {
            clearPendingTickFlush();
            currentCandles = nextList;
            drawingLayer.setCandles(nextList);
            lastCandle = nextList.length > 0 ? { ...nextList[nextList.length - 1] } : null;
          },
          onUpdateUi: (bar) => {
            chartControls.updateLegend(bar || lastCandle);
            chartControls.updateCandleTimer();
            chartControls.syncAxisPriceAndTimer();
          },
          onRenderOverlays: () => {
            chartControls.renderNow();
          },
        })
      : null;

  window.__barReplay = barReplay;

  historyLoader =
    typeof window.createHistoryLoader === "function"
      ? window.createHistoryLoader({
          getNowSec,
          onExpanded: (merged, addedCount) => {
            currentCandles = merged;
            drawingLayer.setCandles(merged);
            candleSeries.setData(merged);
            const curRange = chartControls.getVisibleLogicalRange();
            if (
              curRange &&
              Number.isFinite(curRange.from) &&
              Number.isFinite(curRange.to) &&
              addedCount > 0
            ) {
              chartControls.applyLogicalRangeSafe(
                curRange.from + addedCount,
                curRange.to + addedCount
              );
            }
            chartControls.scheduleDrawingRender();
          },
        })
      : null;

  watchlistWs =
    typeof window.createWatchlistWs === "function"
      ? window.createWatchlistWs({
          symbolSelect,
          watchlistInput,
          mt5SymbolDatalist,
          addWatchlistBtn,
          symbolCount,
          watchlistItems,
          statusBadge,
          formatPrice: chartControls.formatPriceSafe,
          onSelectSymbol: async (sym) => {
            currentSymbol = sym;
            await loadHistoryAndConnect();
          },
          onServerTime: (ts) => {
            if (Number.isFinite(ts)) {
              lastServerTime = Math.max(lastServerTime, ts);
            }
          },
          onTick: (msgSym, price, tf) => {
            const isReplayOn = Boolean(barReplay && barReplay.isActive());
            if (miniAlert && !isReplayOn) {
              const tickTime =
                msgSym === currentSymbol && lastCandle ? lastCandle.time : getNowSec();
              miniAlert.onTick(price, tickTime, msgSym);
            }
            if (isReplayOn) return;
            if (!lastCandle || msgSym !== currentSymbol || tf !== currentTf) return;

            // Cập nhật giá trị nến ngay lập tức, gộp việc vẽ UI/canvas theo nhịp khung hình
            lastCandle.close = price;
            if (price > lastCandle.high) lastCandle.high = price;
            if (price < lastCandle.low) lastCandle.low = price;

            pendingTickCandle = lastCandle;
            if (currentCandles.length > 0) {
              pendingCandlesDirty = true;
            }

            if (!document.hidden && tickRafId == null) {
              tickRafId = requestAnimationFrame(flushTickUpdates);
            }
          },
        })
      : null;

  if (typeof window.createChartContextMenu === "function") {
    window.createChartContextMenu({
      stageEl: chartStage,
      chart,
      candleSeries,
      drawingLayer,
      onResetView: chartControls.applyDefaultResetView,
      onClearDrawings: () => drawingLayer.clearAll(),
    });
  }

  function applyCandlesToChart(candles, prevRange, prevCount, viewAnchor, skipViewRestore = false) {
    clearPendingTickFlush();
    chartControls.setSuppressAutoExpand(true);

    if (Array.isArray(candles) && candles.length > 0) {
      currentCandles = candles;
      drawingLayer.setCandles(candles);
      candleSeries.setData(candles);
      lastCandle = { ...candles[candles.length - 1] };
      if (watchlistWs) watchlistWs.setSymbolPrice(currentSymbol, lastCandle.close);
      chartControls.updateLegend(lastCandle);
      chartControls.syncAxisPriceAndTimer();

      if (!chartControls.hasInitialView()) {
        chartControls.applyDefaultResetView();
        chartControls.markInitialViewDone();
        chartControls.setSuppressAutoExpand(false);
      } else if (!skipViewRestore) {
        chartControls.restoreViewByAnchor(viewAnchor, prevRange, prevCount, candles);
      } else {
        scheduleAutoExpandRelease(120);
      }
    } else {
      currentCandles = [];
      drawingLayer.setCandles([]);
      candleSeries.setData([]);
      lastCandle = null;
      chartControls.updateLegend(null);
      chartControls.syncAxisPriceAndTimer();
      if (!chartControls.hasInitialView()) {
        chartControls.applyDefaultResetView();
        chartControls.markInitialViewDone();
      }
      chartControls.setSuppressAutoExpand(false);
    }

    chartControls.scheduleDrawingRender();
  }

  async function loadHistoryAndConnect(forcedAnchor = null, preserveReplayCutTime = null) {
    clearPendingTickFlush();
    if (preserveReplayCutTime == null && barReplay && barReplay.isActive()) {
      barReplay.stopReplay();
    }

    const seq = ++loadSeq;
    const symAtStart = currentSymbol;
    const tfAtStart = currentTf;
    if (watchlistWs) watchlistWs.disconnectWs();

    const viewAnchor = forcedAnchor || chartControls.captureViewAnchor(currentCandles);
    const prevRange = chartControls.hasInitialView()
      ? chartControls.getVisibleLogicalRange()
      : null;
    const prevCount = currentCandles.length;

    if (watchlistWs && symAtStart) {
      watchlistWs.setCurrentSymbol(symAtStart);
    }

    if (!symAtStart) {
      statusBadge.textContent = "No MT5 Symbol";
      statusBadge.classList.remove("online");
      applyCandlesToChart([], null, 0, null, true);
      drawingLayer.reloadContext("");
      return;
    }

    statusBadge.textContent = "Loading...";
    statusBadge.classList.remove("online");
    chartControls.updateLegend(null);
    chartControls.updateCandleTimer();

    drawingLayer.reloadContext(symAtStart);

    let candles = [];
    let loadFailed = false;
    try {
      if (historyLoader) {
        const loaded = await historyLoader.loadHistoryForSymbolTf(
          symAtStart,
          tfAtStart,
          preserveReplayCutTime,
          () => seq === loadSeq && currentSymbol === symAtStart && currentTf === tfAtStart
        );
        candles = loaded.candles;
      } else {
        const res = await fetch(
          `/api/history?symbol=${encodeURIComponent(symAtStart)}&tf=${encodeURIComponent(tfAtStart)}&days=7&count=3000`
        );
        if (!res.ok) {
          loadFailed = true;
        } else {
          const parsed = await res.json();
          candles = Array.isArray(parsed)
            ? parsed
            : parsed && Array.isArray(parsed.candles)
            ? parsed.candles
            : [];
        }
      }
    } catch {
      loadFailed = true;
    }

    if (seq !== loadSeq || currentSymbol !== symAtStart || currentTf !== tfAtStart) return;

    if (loadFailed && candles.length === 0) {
      statusBadge.textContent = "History Error";
    }

    const hasReplayCut =
      preserveReplayCutTime != null && barReplay && Array.isArray(candles) && candles.length > 0;

    applyCandlesToChart(candles, prevRange, prevCount, viewAnchor, hasReplayCut);
    if (hasReplayCut) {
      barReplay.applyCutAtTime(preserveReplayCutTime, candles);
    }

    if (watchlistWs) {
      watchlistWs.connectWs(
        symAtStart,
        tfAtStart,
        () => seq === loadSeq && currentSymbol === symAtStart && currentTf === tfAtStart
      );
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && pendingTickCandle && tickRafId == null) {
      tickRafId = requestAnimationFrame(flushTickUpdates);
    }
  });

  if (timeSession) timeSession.updateVnClockBadge();
  setInterval(() => {
    if (!document.hidden) {
      chartControls.updateCandleTimer();
    }
  }, 1000);

  if (watchlistWs) {
    currentSymbol = await watchlistWs.loadSymbols();
  }
  await loadHistoryAndConnect();
})();