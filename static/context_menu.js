window.createChartContextMenu = function createChartContextMenu(options) {
  const {
    stageEl,
    chart,
    candleSeries,
    drawingLayer,
    onResetView,
    onClearDrawings,
  } = options;

  const SETTINGS_KEY = "tv_mt5_chart_settings_v1";

  const DEFAULT_SETTINGS = {
    bgColor: "#ced3de",
    gridColor: "#c0c6d3",
    upColor: "#ffffff",
    downColor: "#131722",
    borderUpColor: "#131722",
    borderDownColor: "#131722",
    wickUpColor: "#131722",
    wickDownColor: "#131722",
  };

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      }
    } catch {}
    return { ...DEFAULT_SETTINGS };
  }

  function saveSettings(cfg) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(cfg));
    } catch {}
  }

  let currentSettings = loadSettings();

  function applySettingsToChart(cfg) {
    currentSettings = { ...DEFAULT_SETTINGS, ...cfg };
    saveSettings(currentSettings);

    if (stageEl) {
      stageEl.style.background = currentSettings.bgColor;
    }

    if (chart && typeof chart.applyOptions === "function") {
      chart.applyOptions({
        layout: {
          background: { color: currentSettings.bgColor },
          textColor: "#131722",
          fontSize: 12,
        },
        grid: {
          vertLines: { color: currentSettings.gridColor },
          horzLines: { color: currentSettings.gridColor },
        },
      });
    }

    if (candleSeries && typeof candleSeries.applyOptions === "function") {
      candleSeries.applyOptions({
        upColor: currentSettings.upColor,
        downColor: currentSettings.downColor,
        borderUpColor: currentSettings.borderUpColor,
        borderDownColor: currentSettings.borderDownColor,
        wickUpColor: currentSettings.wickUpColor,
        wickDownColor: currentSettings.wickDownColor,
      });
    }

    if (drawingLayer && typeof drawingLayer.render === "function") {
      drawingLayer.render();
    }
  }

  // Tạo menu chuột phải
  const menuEl = document.createElement("div");
  menuEl.className = "tv-ctx-menu";
  menuEl.innerHTML = `
    <button type="button" class="tv-ctx-item" data-action="reset-view">
      <span>Reset View</span>
      <span class="tv-ctx-hint">Click</span>
    </button>
    <button type="button" class="tv-ctx-item tv-ctx-danger" data-action="remove">
      <span>Remove</span>
      <span class="tv-ctx-hint">Del / All</span>
    </button>
    <div class="tv-ctx-sep"></div>
    <button type="button" class="tv-ctx-item" data-action="setting">
      <span>Setting</span>
      <span class="tv-ctx-hint">Bg & Candle</span>
    </button>
  `;
  document.body.appendChild(menuEl);

  // Tạo modal xác nhận Yes / No khi bấm Remove
  const confirmEl = document.createElement("div");
  confirmEl.className = "tv-ctx-modal";
  confirmEl.style.cssText =
    "position: fixed; inset: 0; z-index: 10000; display: none; align-items: center; justify-content: center; background: rgba(15, 23, 42, 0.35);";
  confirmEl.innerHTML = `
    <div class="tv-ctx-modal-card" style="max-width: 320px;">
      <div class="tv-ctx-modal-head">
        <span>Xác nhận xoá</span>
        <button type="button" class="tv-ctx-close" id="ctxConfirmClose">×</button>
      </div>
      <div class="tv-ctx-modal-body">
        <div style="font-size: 13px; color: #131722;">Bạn có chắc muốn xoá toàn bộ nét vẽ không?</div>
      </div>
      <div class="tv-ctx-modal-foot">
        <button type="button" class="tv-ctx-btn-secondary" id="ctxConfirmNo">No</button>
        <button type="button" class="tv-ctx-btn-primary" id="ctxConfirmYes">Yes</button>
      </div>
    </div>
  `;
  document.body.appendChild(confirmEl);

  // Tạo modal Setting (Nền + Body nến)
  const modalEl = document.createElement("div");
  modalEl.className = "tv-ctx-modal";
  modalEl.innerHTML = `
    <div class="tv-ctx-modal-card">
      <div class="tv-ctx-modal-head">
        <span>Chart Setting</span>
        <button type="button" class="tv-ctx-close" id="ctxModalClose">×</button>
      </div>
      <div class="tv-ctx-modal-body">
        <label class="tv-ctx-row">
          <span>Màu nền (Background)</span>
          <input type="color" id="ctxBgColor" />
        </label>
        <label class="tv-ctx-row">
          <span>Thân nến tăng (Up Body)</span>
          <input type="color" id="ctxUpBody" />
        </label>
        <label class="tv-ctx-row">
          <span>Thân nến giảm (Down Body)</span>
          <input type="color" id="ctxDownBody" />
        </label>
        <label class="tv-ctx-row">
          <span>Viền / Râu nến (Border & Wick)</span>
          <input type="color" id="ctxBorderColor" />
        </label>
      </div>
      <div class="tv-ctx-modal-foot">
        <button type="button" class="tv-ctx-btn-secondary" id="ctxResetDefault">Mặc định (#ced3de)</button>
        <button type="button" class="tv-ctx-btn-primary" id="ctxSaveSetting">Áp dụng</button>
      </div>
    </div>
  `;
  document.body.appendChild(modalEl);

  const bgInput = modalEl.querySelector("#ctxBgColor");
  const upInput = modalEl.querySelector("#ctxUpBody");
  const downInput = modalEl.querySelector("#ctxDownBody");
  const borderInput = modalEl.querySelector("#ctxBorderColor");

  function syncModalInputs() {
    bgInput.value = currentSettings.bgColor;
    upInput.value = currentSettings.upColor;
    downInput.value = currentSettings.downColor;
    borderInput.value = currentSettings.borderUpColor;
  }

  function hideMenu() {
    menuEl.classList.remove("open");
  }

  function openMenu(clientX, clientY) {
    syncModalInputs();
    menuEl.classList.add("open");
    const rect = menuEl.getBoundingClientRect();
    const maxX = window.innerWidth - rect.width - 8;
    const maxY = window.innerHeight - rect.height - 8;
    menuEl.style.left = `${Math.max(8, Math.min(clientX, maxX))}px`;
    menuEl.style.top = `${Math.max(8, Math.min(clientY, maxY))}px`;
  }

  function openConfirmModal() {
    hideMenu();
    confirmEl.classList.add("open");
    confirmEl.style.display = "flex";
  }

  function closeConfirmModal() {
    confirmEl.classList.remove("open");
    confirmEl.style.display = "none";
  }

  function executeRemove() {
    if (typeof onClearDrawings === "function") {
      onClearDrawings();
    } else if (drawingLayer && typeof drawingLayer.clearAll === "function") {
      drawingLayer.clearAll();
    }
  }

  function openSettingModal() {
    hideMenu();
    syncModalInputs();
    modalEl.classList.add("open");
  }

  function closeSettingModal() {
    modalEl.classList.remove("open");
  }

  if (stageEl) {
    stageEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openMenu(e.clientX, e.clientY);
    });
  }

  menuEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === "reset-view") {
      hideMenu();
      if (typeof onResetView === "function") {
        onResetView();
      } else if (chart) {
        chart.priceScale("right").applyOptions({ autoScale: true });
        chart.timeScale().fitContent();
      }
      return;
    }

    if (action === "remove") {
      openConfirmModal();
      return;
    }

    if (action === "setting") {
      openSettingModal();
    }
  });

  confirmEl.querySelector("#ctxConfirmClose").addEventListener("click", closeConfirmModal);
  confirmEl.querySelector("#ctxConfirmNo").addEventListener("click", closeConfirmModal);
  confirmEl.querySelector("#ctxConfirmYes").addEventListener("click", () => {
    closeConfirmModal();
    executeRemove();
  });
  confirmEl.addEventListener("click", (e) => {
    if (e.target === confirmEl) {
      closeConfirmModal();
    }
  });

  modalEl.querySelector("#ctxModalClose").addEventListener("click", closeSettingModal);
  modalEl.querySelector("#ctxSaveSetting").addEventListener("click", () => {
    const borderHex = borderInput.value || "#131722";
    applySettingsToChart({
      bgColor: bgInput.value || "#ced3de",
      gridColor: "#c0c6d3",
      upColor: upInput.value || "#ffffff",
      downColor: downInput.value || "#131722",
      borderUpColor: borderHex,
      borderDownColor: borderHex,
      wickUpColor: borderHex,
      wickDownColor: borderHex,
    });
    closeSettingModal();
  });

  modalEl.querySelector("#ctxResetDefault").addEventListener("click", () => {
    applySettingsToChart(DEFAULT_SETTINGS);
    syncModalInputs();
  });

  modalEl.addEventListener("click", (e) => {
    if (e.target === modalEl) {
      closeSettingModal();
    }
  });

  document.addEventListener("pointerdown", (e) => {
    if (!menuEl.contains(e.target)) {
      hideMenu();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideMenu();
      closeConfirmModal();
      closeSettingModal();
    }
  });

  // Áp dụng cấu hình đã lưu ngay khi khởi tạo
  applySettingsToChart(currentSettings);

  return {
    openMenu,
    hideMenu,
    openConfirmModal,
    closeConfirmModal,
    openSettingModal,
    closeSettingModal,
    applySettings: applySettingsToChart,
    getSettings: () => ({ ...currentSettings }),
  };
};