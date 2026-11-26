(function () {
  const POS_STORAGE_KEY = "tv_mt5_floating_toolbar_pos_v1";
  const TF_LIST = ["M1", "M5", "M15", "H1", "H4", "D1"];

  function ensureToolbarStyle() {
    if (document.getElementById("tvFloatingToolbarStyle")) return;
    const style = document.createElement("style");
    style.id = "tvFloatingToolbarStyle";
    style.textContent = `
      .tv-floating-toolbar {
        position: absolute !important;
        top: 14px;
        left: 64px;
        z-index: 30 !important;
        display: inline-flex !important;
        flex-direction: column !important;
        align-items: stretch !important;
        gap: 5px;
        padding: 6px 8px;
        background: rgba(255, 255, 255, 0.96);
        border: 1px solid rgba(19, 23, 34, 0.14);
        border-radius: 10px;
        box-shadow: 0 4px 14px rgba(19, 23, 34, 0.12);
        user-select: none;
        -webkit-user-select: none;
        visibility: visible !important;
        opacity: 1 !important;
      }

      .tv-floating-toolbar-row {
        display: inline-flex !important;
        align-items: center !important;
        gap: 4px;
      }

      .tv-floating-toolbar-tf-row {
        display: inline-flex !important;
        align-items: center !important;
        gap: 3px;
        padding-top: 4px;
        border-top: 1px solid rgba(19, 23, 34, 0.08);
      }

      .tv-floating-toolbar-tf-label {
        font-size: 10px;
        font-weight: 700;
        color: #787b86;
        padding: 0 3px;
        letter-spacing: 0.03em;
      }

      .tv-toolbar-drag-handle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 26px;
        margin-right: 2px;
        cursor: grab !important;
        touch-action: none !important;
        color: #787b86;
        border-radius: 5px;
        flex-shrink: 0;
        font-size: 13px;
        line-height: 1;
      }

      .tv-toolbar-drag-handle:hover {
        color: #131722;
        background: rgba(19, 23, 34, 0.06);
      }

      .tv-floating-toolbar.is-dragging .tv-toolbar-drag-handle {
        cursor: grabbing !important;
        color: #2962ff;
        background: rgba(41, 98, 255, 0.1);
      }

      .tv-floating-toolbar .tv-quick-draw-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 26px;
        padding: 0 8px;
        border: 1px solid rgba(19, 23, 34, 0.14);
        border-radius: 6px;
        background: #f8f9fd;
        color: #131722;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
      }

      .tv-floating-toolbar .tv-quick-draw-btn:hover {
        background: #eef2ff;
        border-color: #2962ff;
        color: #2962ff;
      }

      .tv-floating-toolbar .tv-quick-draw-btn.active {
        background: #2962ff;
        border-color: #2962ff;
        color: #ffffff;
      }

      .tv-floating-toolbar .tv-tf-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 20px;
        padding: 0 6px;
        border: 1px solid rgba(19, 23, 34, 0.12);
        border-radius: 5px;
        background: #f8f9fd;
        color: #131722;
        font-size: 10px;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
      }

      .tv-floating-toolbar .tv-tf-btn:hover {
        background: #eef2ff;
        border-color: #2962ff;
        color: #2962ff;
      }

      .tv-floating-toolbar .tv-tf-btn.active {
        background: #131722;
        border-color: #131722;
        color: #ffffff;
      }
    `;
    document.head.appendChild(style);
  }

  function findChartContainer() {
    return (
      document.querySelector(".tv-chart-stage") ||
      document.querySelector(".chart-stage") ||
      document.querySelector(".tv-chart-wrap") ||
      document.querySelector(".chart-wrap") ||
      document.getElementById("chart")?.parentElement ||
      document.body
    );
  }

  function findOrCreateToolbar(container) {
    const selectors = [
      ".tv-floating-toolbar",
      ".floating-toolbar",
      ".tv-draw-toolbar",
      ".draw-toolbar",
      ".tv-tools-bar",
      ".tv-chart-toolbar",
    ];

    for (const sel of selectors) {
      const found = document.querySelector(sel);
      if (found) {
        found.classList.add("tv-floating-toolbar");
        return found;
      }
    }

    const bar = document.createElement("div");
    bar.className = "tv-floating-toolbar";
    bar.innerHTML = `
      <div class="tv-floating-toolbar-row">
        <span class="tv-toolbar-drag-handle" title="Kéo thanh công cụ">⋮⋮</span>
        <button type="button" class="tv-tool tv-quick-draw-btn" data-tool="line" title="Vẽ Line">Line</button>
        <button type="button" class="tv-tool tv-quick-draw-btn" data-tool="box" title="Vẽ Box">Box</button>
      </div>
    `;
    container.appendChild(bar);
    return bar;
  }

  function ensureLineAndBoxButtons(toolbar) {
    let mainRow = toolbar.querySelector(".tv-floating-toolbar-row");
    if (!mainRow) {
      mainRow = document.createElement("div");
      mainRow.className = "tv-floating-toolbar-row";
      while (toolbar.firstChild) {
        mainRow.appendChild(toolbar.firstChild);
      }
      toolbar.appendChild(mainRow);
    }

    let lineBtn = mainRow.querySelector('[data-tool="line"]');
    let boxBtn = mainRow.querySelector('[data-tool="box"]');

    if (!lineBtn) {
      lineBtn = document.createElement("button");
      lineBtn.type = "button";
      lineBtn.className = "tv-tool tv-quick-draw-btn";
      lineBtn.dataset.tool = "line";
      lineBtn.title = "Vẽ Line";
      lineBtn.textContent = "Line";
      mainRow.appendChild(lineBtn);
    } else {
      lineBtn.classList.add("tv-tool", "tv-quick-draw-btn");
      if (!lineBtn.textContent.trim()) lineBtn.textContent = "Line";
    }

    if (!boxBtn) {
      boxBtn = document.createElement("button");
      boxBtn.type = "button";
      boxBtn.className = "tv-tool tv-quick-draw-btn";
      boxBtn.dataset.tool = "box";
      boxBtn.title = "Vẽ Box";
      boxBtn.textContent = "Box";
      mainRow.appendChild(boxBtn);
    } else {
      boxBtn.classList.add("tv-tool", "tv-quick-draw-btn");
      if (!boxBtn.textContent.trim()) boxBtn.textContent = "Box";
    }

    toolbar.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tool]");
      if (!btn) return;
      const tool = btn.dataset.tool;
      document.querySelectorAll(".tv-tool[data-tool]").forEach((el) => {
        el.classList.toggle("active", el.dataset.tool === tool);
      });
      if (typeof window.setActiveTool === "function") {
        window.setActiveTool(tool);
      } else if (window.drawingLayer && typeof window.drawingLayer.setTool === "function") {
        window.drawingLayer.setTool(tool);
      }
    });
  }

  function triggerTimeframeChange(tf) {
    const upperTf = String(tf).toUpperCase();
    const lowerTf = upperTf.toLowerCase();

    if (typeof window.setTimeframe === "function") {
      window.setTimeframe(upperTf);
    } else if (typeof window.switchTimeframe === "function") {
      window.switchTimeframe(upperTf);
    } else if (typeof window.onTimeframeChange === "function") {
      window.onTimeframeChange(upperTf);
    }

    const externalBtns = Array.from(
      document.querySelectorAll("[data-tf], [data-timeframe], [data-interval], .tf-btn")
    ).filter((el) => !el.closest(".tv-floating-toolbar"));

    for (const el of externalBtns) {
      const val = (
        el.dataset.tf ||
        el.dataset.timeframe ||
        el.dataset.interval ||
        el.textContent ||
        ""
      )
        .trim()
        .toUpperCase();
      if (val === upperTf) {
        el.click();
        break;
      }
    }

    const tfSelect = Array.from(document.querySelectorAll("select")).find((sel) =>
      Array.from(sel.options).some((opt) =>
        [upperTf, lowerTf].includes((opt.value || opt.textContent || "").trim().toLowerCase())
      )
    );
    if (tfSelect) {
      const matchOpt = Array.from(tfSelect.options).find((opt) =>
        [upperTf, lowerTf].includes((opt.value || opt.textContent || "").trim().toLowerCase())
      );
      if (matchOpt) {
        tfSelect.value = matchOpt.value;
        tfSelect.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    window.dispatchEvent(
      new CustomEvent("tv:timeframe-change", { detail: { tf: upperTf } })
    );
  }

  function syncActiveTimeframeButtons(toolbar, activeTf) {
    const target = String(activeTf || "").trim().toUpperCase();
    toolbar.querySelectorAll(".tv-tf-btn").forEach((btn) => {
      const btnTf = String(btn.dataset.floatingTf || "").trim().toUpperCase();
      btn.classList.toggle("active", Boolean(target && btnTf === target));
    });
  }

  function ensureTimeframeRow(toolbar) {
    if (toolbar.querySelector(".tv-floating-toolbar-tf-row")) return;

    const tfRow = document.createElement("div");
    tfRow.className = "tv-floating-toolbar-tf-row";

    const label = document.createElement("span");
    label.className = "tv-floating-toolbar-tf-label";
    label.textContent = "TF";
    tfRow.appendChild(label);

    TF_LIST.forEach((tf) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tv-tf-btn";
      btn.dataset.floatingTf = tf;
      btn.title = `Đổi khung thời gian ${tf}`;
      btn.textContent = tf;
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        syncActiveTimeframeButtons(toolbar, tf);
        triggerTimeframeChange(tf);
      });
      tfRow.appendChild(btn);
    });

    toolbar.appendChild(tfRow);

    document.addEventListener("click", (e) => {
      const extBtn = e.target.closest("[data-tf], [data-timeframe], [data-interval], .tf-btn");
      if (!extBtn || extBtn.closest(".tv-floating-toolbar")) return;
      const tfVal = (
        extBtn.dataset.tf ||
        extBtn.dataset.timeframe ||
        extBtn.dataset.interval ||
        extBtn.textContent ||
        ""
      )
        .trim()
        .toUpperCase();
      if (TF_LIST.includes(tfVal)) {
        syncActiveTimeframeButtons(toolbar, tfVal);
      }
    });
  }

  function findDragHandle(toolbar) {
    const handleSelectors = [
      ".tv-toolbar-drag-handle",
      ".toolbar-drag-handle",
      ".drag-handle",
      ".tv-drag-handle",
      "[data-drag-handle]",
    ];

    for (const sel of handleSelectors) {
      const h = toolbar.querySelector(sel);
      if (h) return h;
    }

    const first = toolbar.firstElementChild;
    if (first && !first.matches("button, [data-tool]")) {
      first.classList.add("tv-toolbar-drag-handle");
      return first;
    }

    const handle = document.createElement("span");
    handle.className = "tv-toolbar-drag-handle";
    handle.title = "Kéo thanh công cụ";
    handle.textContent = "⋮⋮";
    toolbar.insertBefore(handle, toolbar.firstChild);
    return handle;
  }

  function init() {
    ensureToolbarStyle();

    const container = findChartContainer();
    if (!container) return;

    const computedContainerPos = window.getComputedStyle(container).position;
    if (computedContainerPos === "static" && container !== document.body) {
      container.style.position = "relative";
    }

    const toolbar = findOrCreateToolbar(container);
    ensureLineAndBoxButtons(toolbar);
    ensureTimeframeRow(toolbar);
    const handle = findDragHandle(toolbar);

    let dragState = null;

    function clampPos(left, top) {
      const cRect = container.getBoundingClientRect();
      const tRect = toolbar.getBoundingClientRect();
      const pad = 6;
      const maxLeft = Math.max(pad, cRect.width - tRect.width - pad);
      const maxTop = Math.max(pad, cRect.height - tRect.height - pad);
      return {
        left: Math.min(Math.max(pad, left), maxLeft),
        top: Math.min(Math.max(pad, top), maxTop),
      };
    }

    function applyPos(left, top) {
      const pos = clampPos(left, top);
      toolbar.style.setProperty("left", `${Math.round(pos.left)}px`, "important");
      toolbar.style.setProperty("top", `${Math.round(pos.top)}px`, "important");
      toolbar.style.setProperty("right", "auto", "important");
      toolbar.style.setProperty("bottom", "auto", "important");
      toolbar.style.setProperty("transform", "none", "important");
      return pos;
    }

    function restoreSavedPos() {
      try {
        const raw = localStorage.getItem(POS_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.left === "number" && typeof parsed.top === "number") {
          applyPos(parsed.left, parsed.top);
        }
      } catch {}
    }

    function saveCurrentPos() {
      const tRect = toolbar.getBoundingClientRect();
      const cRect = container.getBoundingClientRect();
      if (!tRect.width || !cRect.width) return;
      const pos = applyPos(tRect.left - cRect.left, tRect.top - cRect.top);
      try {
        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
      } catch {}
    }

    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const tRect = toolbar.getBoundingClientRect();
      const cRect = container.getBoundingClientRect();

      dragState = {
        pointerId: e.pointerId,
        offsetX: e.clientX - tRect.left,
        offsetY: e.clientY - tRect.top,
      };

      toolbar.classList.add("is-dragging");
      if (typeof handle.setPointerCapture === "function") {
        try {
          handle.setPointerCapture(e.pointerId);
        } catch {}
      }
    });

    window.addEventListener("pointermove", (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      e.preventDefault();

      const cRect = container.getBoundingClientRect();
      const nextLeft = e.clientX - cRect.left - dragState.offsetX;
      const nextTop = e.clientY - cRect.top - dragState.offsetY;
      applyPos(nextLeft, nextTop);
    });

    function endDrag(e) {
      if (!dragState || (e && e.pointerId != null && e.pointerId !== dragState.pointerId)) {
        return;
      }
      saveCurrentPos();
      toolbar.classList.remove("is-dragging");
      dragState = null;
    }

    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);

    window.addEventListener("resize", () => {
      const tRect = toolbar.getBoundingClientRect();
      const cRect = container.getBoundingClientRect();
      if (tRect.width > 0 && cRect.width > 0) {
        applyPos(tRect.left - cRect.left, tRect.top - cRect.top);
      }
    });

    requestAnimationFrame(restoreSavedPos);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();