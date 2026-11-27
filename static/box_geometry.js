window.createBoxGeometry = function createBoxGeometry(coords) {
  const { toPixel, xToTime, safeCoordToPrice } = coords;

  function isValidPx(pt) {
    return Boolean(pt && Number.isFinite(pt.x) && Number.isFinite(pt.y));
  }

  function getBoxRectPx(box) {
    if (!box) return null;
    const a = toPixel(box.p1);
    const b = toPixel(box.p2);
    if (!isValidPx(a) || !isValidPx(b)) return null;

    const left = Math.min(a.x, b.x);
    const right = Math.max(a.x, b.x);
    const top = Math.min(a.y, b.y);
    const bottom = Math.max(a.y, b.y);

    if (![left, right, top, bottom].every(Number.isFinite)) return null;

    return {
      left,
      right,
      top,
      bottom,
      width: Math.max(1, right - left),
      height: Math.max(1, bottom - top),
    };
  }

  function getBoxCorners(box) {
    const r = getBoxRectPx(box);
    if (!r) return [];
    return [
      { key: "tl", x: r.left, y: r.top },
      { key: "tr", x: r.right, y: r.top },
      { key: "bl", x: r.left, y: r.bottom },
      { key: "br", x: r.right, y: r.bottom },
    ];
  }

  function getBoxEdgeMids(box) {
    const r = getBoxRectPx(box);
    if (!r) return [];
    const midX = (r.left + r.right) / 2;
    const midY = (r.top + r.bottom) / 2;
    return [
      { key: "tm", x: midX, y: r.top },
      { key: "bm", x: midX, y: r.bottom },
      { key: "lm", x: r.left, y: midY },
      { key: "rm", x: r.right, y: midY },
    ];
  }

  function getBoxHandles(box) {
    return [...getBoxCorners(box), ...getBoxEdgeMids(box)];
  }

  function findCornerAt(box, x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const corners = getBoxCorners(box);
    for (let i = 0; i < corners.length; i++) {
      if (Math.hypot(x - corners[i].x, y - corners[i].y) <= 13) {
        return corners[i].key;
      }
    }
    return null;
  }

  function findEdgeAt(box, x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const mids = getBoxEdgeMids(box);
    for (let i = 0; i < mids.length; i++) {
      if (Math.hypot(x - mids[i].x, y - mids[i].y) <= 11) {
        return mids[i].key;
      }
    }
    const r = getBoxRectPx(box);
    if (!r) return null;
    const pad = 8;
    if (x >= r.left - pad && x <= r.right + pad && Math.abs(y - r.top) <= pad) return "top";
    if (x >= r.left - pad && x <= r.right + pad && Math.abs(y - r.bottom) <= pad) return "bottom";
    if (y >= r.top - pad && y <= r.bottom + pad && Math.abs(x - r.left) <= pad) return "left";
    if (y >= r.top - pad && y <= r.bottom + pad && Math.abs(x - r.right) <= pad) return "right";
    return null;
  }

  function hitTestBox(box, x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (findCornerAt(box, x, y)) return true;
    if (findEdgeAt(box, x, y)) return true;
    const r = getBoxRectPx(box);
    if (!r) return false;
    const pad = 6;
    return (
      x >= r.left - pad &&
      x <= r.right + pad &&
      y >= r.top - pad &&
      y <= r.bottom + pad
    );
  }

  function findBoxAt(boxes, selectedIdx, x, y) {
    if (!Array.isArray(boxes) || boxes.length === 0) return -1;
    if (selectedIdx >= 0 && boxes[selectedIdx] && hitTestBox(boxes[selectedIdx], x, y)) {
      return selectedIdx;
    }
    for (let i = boxes.length - 1; i >= 0; i--) {
      if (hitTestBox(boxes[i], x, y)) {
        return i;
      }
    }
    return -1;
  }

  function getHoverCursorForBox(box, x, y) {
    if (findCornerAt(box, x, y)) return "nwse-resize";
    const edge = findEdgeAt(box, x, y);
    if (edge === "left" || edge === "right" || edge === "lm" || edge === "rm") return "ew-resize";
    if (edge === "top" || edge === "bottom" || edge === "tm" || edge === "bm") return "ns-resize";
    return "grab";
  }

  function createResizeDragState(idx, handleKey, r) {
    const isCorner = ["tl", "tr", "bl", "br"].includes(handleKey);
    if (isCorner) {
      const fixedX = handleKey === "tl" || handleKey === "bl" ? r.right : r.left;
      const fixedY = handleKey === "tl" || handleKey === "tr" ? r.bottom : r.top;
      return {
        mode: "resize-corner",
        index: idx,
        fixedTime: xToTime(fixedX),
        fixedPrice: safeCoordToPrice(fixedY),
        fixedX,
        fixedY,
        hasMoved: false,
        snapshotSaved: false,
      };
    }
    const edgeMap = { tm: "top", bm: "bottom", lm: "left", rm: "right" };
    const normalizedEdge = edgeMap[handleKey] || handleKey;
    return {
      mode: `resize-${normalizedEdge}`,
      index: idx,
      rectPx: { ...r },
      fixedLeftTime: xToTime(r.left),
      fixedRightTime: xToTime(r.right),
      fixedTopPrice: safeCoordToPrice(r.top),
      fixedBottomPrice: safeCoordToPrice(r.bottom),
      hasMoved: false,
      snapshotSaved: false,
    };
  }

  function applyResizeDrag(item, state, pt, canvas) {
    if (!item || !state || !pt) return;

    if (state.mode === "resize-corner") {
      item.p1 = { time: state.fixedTime, price: state.fixedPrice, x: state.fixedX, y: state.fixedY };
      item.p2 = { time: pt.time, price: pt.price, x: pt.x, y: pt.y };
      if (canvas) canvas.style.cursor = "nwse-resize";
      return;
    }

    const { rectPx, fixedLeftTime, fixedRightTime, fixedTopPrice, fixedBottomPrice } = state;
    if (state.mode === "resize-left") {
      item.p1 = { time: pt.time, price: fixedTopPrice, x: pt.x, y: rectPx.top };
      item.p2 = { time: fixedRightTime, price: fixedBottomPrice, x: rectPx.right, y: rectPx.bottom };
      if (canvas) canvas.style.cursor = "ew-resize";
    } else if (state.mode === "resize-right") {
      item.p1 = { time: fixedLeftTime, price: fixedTopPrice, x: rectPx.left, y: rectPx.top };
      item.p2 = { time: pt.time, price: fixedBottomPrice, x: pt.x, y: rectPx.bottom };
      if (canvas) canvas.style.cursor = "ew-resize";
    } else if (state.mode === "resize-top") {
      item.p1 = { time: fixedLeftTime, price: pt.price, x: rectPx.left, y: pt.y };
      item.p2 = { time: fixedRightTime, price: fixedBottomPrice, x: rectPx.right, y: rectPx.bottom };
      if (canvas) canvas.style.cursor = "ns-resize";
    } else if (state.mode === "resize-bottom") {
      item.p1 = { time: fixedLeftTime, price: fixedTopPrice, x: rectPx.left, y: rectPx.top };
      item.p2 = { time: fixedRightTime, price: pt.price, x: rectPx.right, y: pt.y };
      if (canvas) canvas.style.cursor = "ns-resize";
    }
  }

  return {
    getBoxRectPx,
    getBoxHandles,
    findCornerAt,
    findEdgeAt,
    findBoxAt,
    getHoverCursorForBox,
    createResizeDragState,
    applyResizeDrag,
  };
};