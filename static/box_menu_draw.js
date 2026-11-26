window.createBoxMenuAndDraw = function createBoxMenuAndDraw(opts) {
  const {
    colorPresets,
    defaultColor,
    coords,
    geometry,
    getBoxes,
    getSelectedIdx,
    setSelectedIdx,
    onMutate,
    onPersist,
    onRequestRender,
  } = opts;

  const { refreshCanvasRect, toPoint, isInsideCanvas } = coords;
  const { getBoxRectPx, getBoxHandles, findBoxAt } = geometry;

  function hexToRgba(hex, alpha) {
    const clean = String(hex || defaultColor).replace("#", "");
    const full =
      clean.length === 3
        ? clean
            .split("")
            .map((ch) => ch + ch)
            .join("")
        : clean;
    const num = parseInt(full, 16);
    if (!Number.isFinite(num) || full.length !== 6) {
      return `rgba(41, 98, 255, ${alpha})`;
    }
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  const boxCtxMenu = document.createElement("div");
  boxCtxMenu.className = "tv-ctx-menu";
  boxCtxMenu.style.minWidth = "195px";
  boxCtxMenu.innerHTML = `
    <div style="padding: 6px 10px; font-size: 11px; font-weight: 600; color: #6b7280;">Đổi màu Box</div>
    <div style="display: flex; align-items: center; gap: 6px; padding: 4px 10px 8px;">
      ${colorPresets
        .map(
          (c) =>
            `<button type="button" data-box-color="${c.hex}" title="${c.name}" style="width:18px;height:18px;border-radius:4px;border:1px solid rgba(19,23,34,0.28);background:${c.hex};cursor:pointer;padding:0;"></button>`
        )
        .join("")}
      <input type="color" data-box-color-picker title="Màu tùy chọn" style="width:22px;height:20px;border:none;background:transparent;cursor:pointer;padding:0;" />
    </div>
    <div class="tv-ctx-sep"></div>
    <button type="button" class="tv-ctx-item tv-ctx-danger" data-box-act="remove">
      <span>Xoá Box</span>
      <span class="tv-ctx-hint">Del</span>
    </button>
  `;
  document.body.appendChild(boxCtxMenu);

  const colorPickerEl = boxCtxMenu.querySelector("[data-box-color-picker]");
  let ctxBoxIdx = -1;

  function hideBoxCtxMenu() {
    boxCtxMenu.classList.remove("open");
    ctxBoxIdx = -1;
  }

  function applyBoxColor(idx, hex) {
    const boxes = getBoxes();
    if (idx < 0 || !boxes[idx]) return;
    onMutate();
    boxes[idx].color = hex;
    onPersist();
    onRequestRender();
  }

  function showBoxCtxMenu(idx, clientX, clientY) {
    const boxes = getBoxes();
    ctxBoxIdx = idx;
    const currentColor = boxes[idx] && boxes[idx].color ? boxes[idx].color : defaultColor;
    if (colorPickerEl) {
      colorPickerEl.value = /^#[0-9a-fA-F]{6}$/.test(currentColor) ? currentColor : defaultColor;
    }

    const pad = 8;
    const w = 215;
    const h = 112;
    const left = Math.max(pad, Math.min(clientX, window.innerWidth - w - pad));
    const top = Math.max(pad, Math.min(clientY, window.innerHeight - h - pad));
    boxCtxMenu.style.left = `${left}px`;
    boxCtxMenu.style.top = `${top}px`;
    boxCtxMenu.classList.add("open");
  }

  boxCtxMenu.addEventListener("click", (e) => {
    const boxes = getBoxes();
    const colorBtn = e.target && e.target.closest ? e.target.closest("[data-box-color]") : null;
    if (colorBtn && ctxBoxIdx >= 0 && boxes[ctxBoxIdx]) {
      applyBoxColor(ctxBoxIdx, colorBtn.dataset.boxColor);
      hideBoxCtxMenu();
      return;
    }

    const actBtn = e.target && e.target.closest ? e.target.closest("[data-box-act]") : null;
    if (actBtn && ctxBoxIdx >= 0 && boxes[ctxBoxIdx]) {
      if (actBtn.dataset.boxAct === "remove") {
        onMutate();
        const idx = ctxBoxIdx;
        boxes.splice(idx, 1);
        const sel = getSelectedIdx();
        if (sel === idx) setSelectedIdx(-1);
        else if (sel > idx) setSelectedIdx(sel - 1);
        onPersist();
        onRequestRender();
      }
      hideBoxCtxMenu();
    }
  });

  if (colorPickerEl) {
    colorPickerEl.addEventListener("input", (e) => {
      const boxes = getBoxes();
      if (ctxBoxIdx >= 0 && boxes[ctxBoxIdx]) {
        applyBoxColor(ctxBoxIdx, e.target.value);
      }
    });
  }

  window.addEventListener(
    "contextmenu",
    (e) => {
      refreshCanvasRect();
      if (!isInsideCanvas(e.clientX, e.clientY)) {
        hideBoxCtxMenu();
        return;
      }
      const pt = toPoint(e);
      const idx = findBoxAt(getBoxes(), getSelectedIdx(), pt.x, pt.y);
      if (idx >= 0) {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIdx(idx);
        onRequestRender();
        showBoxCtxMenu(idx, e.clientX, e.clientY);
      } else {
        hideBoxCtxMenu();
      }
    },
    true
  );

  window.addEventListener("pointerdown", (e) => {
    if (boxCtxMenu.classList.contains("open") && !boxCtxMenu.contains(e.target)) {
      hideBoxCtxMenu();
    }
  });

  function drawSingleBox(ctx, box, isDraft, isSelected) {
    const r = getBoxRectPx(box);
    if (!r) return;

    const baseColor = box && box.color ? box.color : defaultColor;
    const fillAlpha = isSelected ? 0.18 : 0.11;

    ctx.save();
    ctx.fillStyle = hexToRgba(baseColor, fillAlpha);
    ctx.strokeStyle = baseColor;
    ctx.lineWidth = isSelected ? 0.5 : isDraft ? 0.4 : 0.3;
    ctx.fillRect(r.left, r.top, r.width, r.height);
    ctx.strokeRect(r.left, r.top, r.width, r.height);

    if (isSelected && !isDraft) {
      const handles = getBoxHandles(box);
      for (let i = 0; i < handles.length; i++) {
        ctx.beginPath();
        ctx.arc(handles[i].x, handles[i].y, 5, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = baseColor;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawCtrlSnapIndicator(ctx, ctrlSnapPreview) {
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
    hideBoxCtxMenu,
    drawSingleBox,
    drawCtrlSnapIndicator,
  };
};