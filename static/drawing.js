window.createDrawingLayer = function createDrawingLayer(canvas, chart, series, getSymbol) {
  let currentSymbol = getSymbol ? getSymbol() : "DEFAULT";
  let currentCandles = [];
  let livePrice = null;
  let liveTimerStr = "";
  let dpr = window.devicePixelRatio || 1;
  let width = 0;
  let height = 0;

  const ctx = canvas.getContext("2d");

  function setChartInteractionLocked(locked) {
    if (!chart || typeof chart.applyOptions !== "function") return;
    chart.applyOptions({
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: !locked,
        horzTouchDrag: !locked,
        vertTouchDrag: !locked,
      },
      handleScale: {
        axisPressedMouseMove: {
          time: !locked,
          price: !locked,
        },
        mouseWheel: true,
        pinch: !locked,
      },
    });
  }

  function resize() {
    const parent = canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    render();
  }

  function drawAxisOverlay() {
    if (!ctx || !series || typeof series.priceToCoordinate !== "function") return;
    if (livePrice == null || !Number.isFinite(Number(livePrice))) return;

    const y = series.priceToCoordinate(Number(livePrice));
    if (y == null || !Number.isFinite(Number(y))) return;

    const plotRight = Math.max(0, width - 64);
    const isBuySide =
      currentCandles.length > 0 &&
      Number(currentCandles[currentCandles.length - 1].close) >=
        Number(currentCandles[currentCandles.length - 1].open);
    const pillColor = isBuySide ? "#2962ff" : "#f23645";

    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = pillColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(plotRight, y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (liveTimerStr && plotRight > 56) {
      const boxW = 54;
      const boxH = 18;
      const bx = plotRight - boxW - 4;
      const by = y - boxH / 2;
      ctx.fillStyle = "rgba(19, 23, 34, 0.85)";
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.font = "600 11px -apple-system, BlinkMacSystemFont, Roboto, sans-serif";
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(liveTimerStr, bx + boxW / 2, by + boxH / 2 + 0.5);
    }
    ctx.restore();
  }

  let lineTool = null;
  let boxTool = null;

  function render() {
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    drawAxisOverlay();

    if (lineTool && typeof lineTool.draw === "function") {
      lineTool.draw(ctx);
    }
    if (boxTool && typeof boxTool.draw === "function") {
      boxTool.draw(ctx);
    }
    if (window.miniAlert && typeof window.miniAlert.draw === "function") {
      window.miniAlert.draw(ctx);
    }
    ctx.restore();
  }

  if (typeof window.createLineTool === "function") {
    lineTool = window.createLineTool({
      canvas,
      chart,
      series,
      getSymbol: () => currentSymbol,
      getCandles: () => currentCandles,
      onRequestRender: render,
      onLockChart: setChartInteractionLocked,
    });
  }

  if (typeof window.createBoxTool === "function") {
    boxTool = window.createBoxTool({
      canvas,
      chart,
      series,
      getSymbol: () => currentSymbol,
      getCandles: () => currentCandles,
      onRequestRender: render,
      onLockChart: setChartInteractionLocked,
    });
  }

  return {
    resize,
    render,
    setCandles(candles) {
      currentCandles = Array.isArray(candles) ? candles : [];
    },
    setLivePriceAndTimer(price, timerStr) {
      livePrice = price;
      liveTimerStr = timerStr || "";
      render();
    },
    setTool(tool) {
      if (lineTool && typeof lineTool.setTool === "function") {
        lineTool.setTool(tool);
      }
      if (boxTool && typeof boxTool.setTool === "function") {
        boxTool.setTool(tool);
      }
      if (tool === "cursor") {
        setChartInteractionLocked(false);
      }
      render();
    },
    clearAll() {
      if (lineTool && typeof lineTool.clearAll === "function") {
        lineTool.clearAll();
      }
      if (boxTool && typeof boxTool.clearAll === "function") {
        boxTool.clearAll();
      }
      setChartInteractionLocked(false);
      render();
    },
    reloadContext(sym) {
      currentSymbol = sym || (getSymbol ? getSymbol() : "DEFAULT");
      if (lineTool && typeof lineTool.reloadContext === "function") {
        lineTool.reloadContext(currentSymbol);
      }
      if (boxTool && typeof boxTool.reloadContext === "function") {
        boxTool.reloadContext(currentSymbol);
      }
      render();
    },
  };
};