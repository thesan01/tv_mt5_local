window.createBoxTool = function createBoxTool(options) {
  const {
    canvas,
    chart,
    series,
    getSymbol,
    getCandles,
    onRequestRender,
    onLockChart,
    onMutate,
  } = options;

  const storage = window.createDrawingStorage ? window.createDrawingStorage() : null;

  const COLOR_PRESETS = [
    { name: "Xanh dương", hex: "#2962ff" },
    { name: "Xanh lá", hex: "#089981" },
    { name: "Đỏ", hex: "#f23645" },
    { name: "Cam / Vàng", hex: "#ff9800" },
    { name: "Tím", hex: "#9c27b0" },
    { name: "Đen xám", hex: "#131722" },
  ];

  const DEFAULT_COLOR = "#2962ff";

  let activeTool = "cursor";
  let boxes = [];
  let draftBox = null;
  let selectedIdx = -1;
  let dragState = null;
  let ctrlSnapPreview = null;
  let currentSym = normalizeSym(getSymbol ? getSymbol() : "DEFAULT");

  function normalizeSym(sym) {
    const raw = String(sym || "DEFAULT").trim();
    return raw || "DEFAULT";
  }

  function isBoxToolName(tool) {
    return tool === "box" || tool === "rect" || tool === "rectangle";
  }

  function cloneBoxesSnapshot(list) {
    return Array.isArray(list)
      ? list.map((b) => ({
          type: "box",
          color: b && b.color ? b.color : DEFAULT_COLOR,
          p1: { ...(b && b.p1 ? b.p1 : {}) },
          p2: { ...(b && b.p2 ? b.p2 : {}) },
        }))
      : [];
  }

  function notifyMutate() {
    if (typeof onMutate === "function") {
      onMutate();
    }
  }

  function requestRender() {
    coords.refreshCanvasRect();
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
    if (!storage) return;
    if (typeof storage.saveBoxes === "function") {
      storage.saveBoxes(currentSym, boxes);
    } else if (typeof storage.save === "function") {
      storage.save(`${currentSym}__boxes`, boxes);
    }
  }

  function loadBoxList(sym) {
    if (!storage) return [];
    try {
      if (typeof storage.loadBoxesLocal === "function") {
        const list = storage.loadBoxesLocal(sym);
        if (Array.isArray(list)) return list;
      }
      if (typeof storage.loadLocal === "function") {
        const raw = storage.loadLocal(`${sym}__boxes`);
        if (Array.isArray(raw)) return raw;
      }
    } catch {}
    return [];
  }

  const coords = window.createBoxCoords({ canvas, chart, series, getCandles });
  const geometry = window.createBoxGeometry(coords);
  const menuAndDraw = window.createBoxMenuAndDraw({
    colorPresets: COLOR_PRESETS,
    defaultColor: DEFAULT_COLOR,
    coords,
    geometry,
    getBoxes: () => boxes,
    getSelectedIdx: () => selectedIdx,
    setSelectedIdx: (idx) => {
      selectedIdx = idx;
    },
    onMutate: notifyMutate,
    onPersist: persist,
    onRequestRender: requestRender,
  });

  const {
    refreshCanvasRect,
    beginFrameCache,
    endFrameCache,
    xToTime,
    safePriceToY,
    safeCoordToPrice,
    toPixel,
    toPoint,
    isInsideCanvas,
    resolveCtrlCandlePoint,
  } = coords;

  const {
    getBoxRectPx,
    findCornerAt,
    findEdgeAt,
    findBoxAt,
    getHoverCursorForBox,
    createResizeDragState,
    applyResizeDrag,
  } = geometry;

  const { hideBoxCtxMenu, drawSingleBox, drawCtrlSnapIndicator } = menuAndDraw;

  function hasValidPixel(ptPx) {
    return Boolean(ptPx && Number.isFinite(ptPx.x) && Number.isFinite(ptPx.y));
  }

  function syncCanvasAfterContextSwitch() {
    dragState = null;
    draftBox = null;
    ctrlSnapPreview = null;
    refreshCanvasRect();
    if (canvas && activeTool === "cursor") {
      canvas.classList.remove("drawing-active");
      canvas.style.pointerEvents = "none";
      canvas.style.cursor = "";
      canvas.style.zIndex = "4";
    }
    setLocked(false);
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
    hideBoxCtxMenu();
    const nextSym = normalizeSym(sym != null ? sym : getSymbol ? getSymbol() : "DEFAULT");
    const symChanged = nextSym !== currentSym;
    currentSym = nextSym;

    if (symChanged) {
      selectedIdx = -1;
      boxes = loadBoxList(currentSym);
    } else if (selectedIdx >= boxes.length) {
      selectedIdx = -1;
    }

    syncCanvasAfterContextSwitch();
    if (isBoxToolName(activeTool)) {
      applyDrawingModeState(true);
    }
    requestRender();
  }

  function setToolInternal(tool) {
    hideBoxCtxMenu();
    refreshCanvasRect();
    activeTool = tool;
    draftBox = null;
    dragState = null;
    ctrlSnapPreview = null;
    applyDrawingModeState(isBoxToolName(tool));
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

  function beginBoxInteraction(idx, rawPt, useHandleOnly) {
    const target = boxes[idx];
    if (!target || !canvas) return false;

    const r = getBoxRectPx(target);
    const handle = r
      ? findCornerAt(target, rawPt.x, rawPt.y) || findEdgeAt(target, rawPt.x, rawPt.y)
      : null;

    if (handle && r) {
      dragState = createResizeDragState(idx, handle, r);
      canvas.style.pointerEvents = "auto";
      canvas.style.zIndex = "20";
      canvas.style.cursor = "nwse-resize";
      setLocked(true);
      return true;
    }
    if (useHandleOnly) return false;

    const p1Px = toPixel(target.p1);
    const p2Px = toPixel(target.p2);
    const valid1 = hasValidPixel(p1Px);
    const valid2 = hasValidPixel(p2Px);
    if (!valid1 && !valid2) {
      return false;
    }

    const anchor1 = valid1 ? p1Px : p2Px;
    const anchor2 = valid2 ? p2Px : p1Px;

    dragState = {
      mode: "move",
      index: idx,
      startX: rawPt.x,
      startY: rawPt.y,
      startP1X: anchor1.x,
      startP2X: anchor2.x,
      origP1: { ...(target.p1 || {}) },
      origP2: { ...(target.p2 || {}) },
      hasMoved: false,
      snapshotSaved: false,
    };
    canvas.style.pointerEvents = "auto";
    canvas.style.zIndex = "20";
    canvas.style.cursor = "grabbing";
    setLocked(true);
    return true;
  }

  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      refreshCanvasRect();
      if (!isInsideCanvas(e.clientX, e.clientY)) return;

      const rawPt = toPoint(e);
      const useCtrl = Boolean(e.ctrlKey || e.metaKey);
      const pt = resolveCtrlCandlePoint(rawPt, useCtrl, (snap) => {
        ctrlSnapPreview = snap;
      });

      if (isBoxToolName(activeTool) && !dragState) {
        setLocked(true);
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();

        const anchor = { time: pt.time, price: pt.price, x: pt.x, y: pt.y };
        draftBox = {
          type: "box",
          color: DEFAULT_COLOR,
          p1: { ...anchor },
          p2: { ...anchor },
        };
        requestRender();
        return;
      }

      if (activeTool === "cursor" && !dragState && !draftBox && boxes.length > 0) {
        const curPt = toPoint(e);
        beginFrameCache();
        try {
          if (selectedIdx >= 0 && boxes[selectedIdx] && beginBoxInteraction(selectedIdx, curPt, true)) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
            requestRender();
            return;
          }

          const idx = findBoxAt(boxes, selectedIdx, curPt.x, curPt.y);
          if (idx >= 0) {
            selectedIdx = idx;
            beginBoxInteraction(idx, curPt, false);
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
            requestRender();
            return;
          }
        } finally {
          endFrameCache();
        }

        if (selectedIdx !== -1) {
          selectedIdx = -1;
          if (canvas) canvas.style.cursor = "";
          requestRender();
        }
      }
    },
    true
  );

  window.addEventListener(
    "pointermove",
    (e) => {
      if (
        !dragState &&
        !draftBox &&
        !(activeTool === "cursor" && boxes.length > 0) &&
        !(isBoxToolName(activeTool) && (e.ctrlKey || e.metaKey))
      ) {
        return;
      }

      if (!dragState && !draftBox && !isInsideCanvas(e.clientX, e.clientY)) {
        if (ctrlSnapPreview) {
          ctrlSnapPreview = null;
          requestRender();
        }
        return;
      }

      const rawPt = toPoint(e);
      const useCtrl = Boolean(e.ctrlKey || e.metaKey);
      const pt = resolveCtrlCandlePoint(rawPt, useCtrl, (snap) => {
        ctrlSnapPreview = snap;
      });

      if (dragState && boxes[dragState.index]) {
        e.preventDefault();
        if (!dragState.snapshotSaved) {
          notifyMutate();
          dragState.snapshotSaved = true;
        }
        const item = boxes[dragState.index];
        dragState.hasMoved = true;

        if (dragState.mode !== "move") {
          applyResizeDrag(item, dragState, pt, canvas);
          requestRender();
          return;
        }

        const dx = rawPt.x - dragState.startX;
        const dy = rawPt.y - dragState.startY;
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
          dragState.hasMoved = false;
        }
        const nextP1X = dragState.startP1X + dx;
        const nextP2X = dragState.startP2X + dx;
        const nextP1Y = (safePriceToY(dragState.origP1.price) ?? dragState.origP1.y ?? rawPt.y) + dy;
        const nextP2Y = (safePriceToY(dragState.origP2.price) ?? dragState.origP2.y ?? rawPt.y) + dy;

        item.p1 = { time: xToTime(nextP1X), price: safeCoordToPrice(nextP1Y), x: nextP1X, y: nextP1Y };
        item.p2 = { time: xToTime(nextP2X), price: safeCoordToPrice(nextP2Y), x: nextP2X, y: nextP2Y };
        if (canvas) canvas.style.cursor = "grabbing";
        requestRender();
        return;
      }

      if (draftBox) {
        e.preventDefault();
        draftBox.p2 = { time: pt.time, price: pt.price, x: pt.x, y: pt.y };
        requestRender();
        return;
      }

      if (isBoxToolName(activeTool) && useCtrl) {
        requestRender();
      }

      if (activeTool === "cursor" && boxes.length > 0 && isInsideCanvas(e.clientX, e.clientY)) {
        beginFrameCache();
        try {
          const idx = findBoxAt(boxes, selectedIdx, rawPt.x, rawPt.y);
          if (canvas) {
            canvas.style.cursor = idx >= 0 ? getHoverCursorForBox(boxes[idx], rawPt.x, rawPt.y) : "";
          }
        } finally {
          endFrameCache();
        }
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
      if (activeTool === "cursor" && canvas) {
        canvas.style.pointerEvents = "none";
        canvas.style.cursor = "";
        canvas.style.zIndex = "4";
      }
      setLocked(false);
      requestRender();
      return;
    }

    if (!draftBox) return;
    const rawPt = toPoint(e);
    const useCtrl = Boolean(e.ctrlKey || e.metaKey);
    const pt = resolveCtrlCandlePoint(rawPt, useCtrl, (snap) => {
      ctrlSnapPreview = snap;
    });
    draftBox.p2 = { time: pt.time, price: pt.price, x: pt.x, y: pt.y };

    const r = getBoxRectPx(draftBox);
    if (r && r.width > 3 && r.height > 3) {
      notifyMutate();
      boxes.push({
        type: "box",
        color: draftBox.color || DEFAULT_COLOR,
        p1: { time: draftBox.p1.time, price: draftBox.p1.price },
        p2: { time: draftBox.p2.time, price: draftBox.p2.price },
      });
      selectedIdx = boxes.length - 1;
      persist();
    }

    draftBox = null;
    requestRender();
    resetToCursor();
  }

  window.addEventListener("pointerup", finishPointer, true);
  window.addEventListener("pointercancel", finishPointer, true);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideBoxCtxMenu();
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      if (
        document.activeElement &&
        ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (selectedIdx >= 0 && selectedIdx < boxes.length) {
        notifyMutate();
        boxes.splice(selectedIdx, 1);
        selectedIdx = -1;
        persist();
        requestRender();
      }
    }
  });

  return {
    setTool(tool) {
      setToolInternal(tool);
    },
    draw(ctx) {
      beginFrameCache();
      try {
        for (let i = 0; i < boxes.length; i++) {
          drawSingleBox(ctx, boxes[i], false, i === selectedIdx);
        }
        if (draftBox) {
          drawSingleBox(ctx, draftBox, true, false);
        }
        drawCtrlSnapIndicator(ctx, ctrlSnapPreview);
      } finally {
        endFrameCache();
      }
    },
    clearAll() {
      hideBoxCtxMenu();
      ctrlSnapPreview = null;
      const hadBoxes = boxes.length > 0;
      boxes = [];
      draftBox = null;
      dragState = null;
      selectedIdx = -1;
      applyDrawingModeState(false);
      if (hadBoxes) {
        persist();
      }
      requestRender();
    },
    reloadContext(sym) {
      reloadSymbol(sym);
    },
    getSnapshot() {
      return cloneBoxesSnapshot(boxes);
    },
    restoreSnapshot(snapshot) {
      boxes = cloneBoxesSnapshot(snapshot);
      selectedIdx = -1;
      dragState = null;
      draftBox = null;
      ctrlSnapPreview = null;
      hideBoxCtxMenu();
      persist();
      requestRender();
    },
  };
};