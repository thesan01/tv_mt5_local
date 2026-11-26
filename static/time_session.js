(function () {
  // Dữ liệu đang lệch sẵn +2h so với UTC -> cộng 5 * 3600 để ra đúng +7 Việt Nam
  const VN_OFFSET_SEC = 5 * 3600;

  const TF_SECONDS = {
    M1: 60,
    M5: 300,
    M15: 900,
    H1: 3600,
    H4: 14400,
    D1: 86400,
  };

  // Cấu hình Session Break
  const SHOW_SESSION_BREAKS = true;
  const SESSION_BREAK_LINE_COLOR = "rgba(19, 23, 34, 0.28)";
  const SESSION_BREAK_LABEL_COLOR = "rgba(19, 23, 34, 0.65)";

  function toVnDate(unixSec) {
    return new Date((Number(unixSec) + VN_OFFSET_SEC) * 1000);
  }

  function formatVnAxisTime(time, currentTf) {
    if (typeof time === "object" && time !== null && "year" in time) {
      const dd = String(time.day).padStart(2, "0");
      const mm = String(time.month).padStart(2, "0");
      return `${dd}/${mm}`;
    }
    const sec = Number(time);
    if (!Number.isFinite(sec)) return "";
    const d = toVnDate(sec);
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const hh = String(d.getUTCHours()).padStart(2, "0");
    const min = String(d.getUTCMinutes()).padStart(2, "0");

    if (currentTf === "D1") return `${dd}/${mm}`;
    if (hh === "00" && min === "00") return `${dd}/${mm}`;
    return `${hh}:${min}`;
  }

  function formatPrice(val, sym) {
    if (val == null || !Number.isFinite(Number(val))) return "--";
    const num = Number(val);
    const upper = String(sym || "").toUpperCase();
    if (upper.includes("XAU") || upper.includes("XAG")) return num.toFixed(2);
    if (upper.includes("JPY")) return num.toFixed(3);
    if (num >= 1000) return num.toFixed(2);
    if (num >= 10) return num.toFixed(3);
    return num.toFixed(5);
  }

  function formatCountdown(sec) {
    const clamped = Math.max(0, Math.floor(sec));
    const hrs = Math.floor(clamped / 3600);
    const mins = Math.floor((clamped % 3600) / 60);
    const remSec = clamped % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(remSec).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(remSec).padStart(2, "0")}`;
  }

  window.createTimeSession = function createTimeSession(opts) {
    const { chartStage, chartContainer, chart, getTf, getNowSec, getCandles } = opts || {};

    let vnClockBadge = document.getElementById("vnClockBadge");
    if (!vnClockBadge && chartStage) {
      vnClockBadge = document.createElement("div");
      vnClockBadge.id = "vnClockBadge";
      vnClockBadge.style.position = "absolute";
      vnClockBadge.style.right = "84px";
      vnClockBadge.style.bottom = "4px";
      vnClockBadge.style.zIndex = "5";
      vnClockBadge.style.padding = "2px 7px";
      vnClockBadge.style.borderRadius = "3px";
      vnClockBadge.style.background = "rgba(19, 23, 34, 0.85)";
      vnClockBadge.style.color = "#f3f4f6";
      vnClockBadge.style.fontSize = "11px";
      vnClockBadge.style.fontFamily = "monospace, sans-serif";
      vnClockBadge.style.lineHeight = "1.35";
      vnClockBadge.style.pointerEvents = "none";
      vnClockBadge.style.userSelect = "none";
      chartStage.appendChild(vnClockBadge);
    }

    let sessionBreakCanvas = document.getElementById("sessionBreakCanvas");
    if (!sessionBreakCanvas && chartStage) {
      sessionBreakCanvas = document.createElement("canvas");
      sessionBreakCanvas.id = "sessionBreakCanvas";
      sessionBreakCanvas.style.position = "absolute";
      sessionBreakCanvas.style.inset = "0";
      sessionBreakCanvas.style.width = "100%";
      sessionBreakCanvas.style.height = "100%";
      sessionBreakCanvas.style.pointerEvents = "none";
      sessionBreakCanvas.style.zIndex = "2";
      chartStage.appendChild(sessionBreakCanvas);
    }
    const sessionBreakCtx = sessionBreakCanvas ? sessionBreakCanvas.getContext("2d") : null;

    function currentTf() {
      return typeof getTf === "function" ? getTf() : "M5";
    }

    function nowSec() {
      return typeof getNowSec === "function" ? getNowSec() : Math.floor(Date.now() / 1000);
    }

    function getRemainingCountdownStr() {
      const period = TF_SECONDS[currentTf()] || 300;
      const remaining = period - (nowSec() % period);
      return formatCountdown(remaining);
    }

    function updateVnClockBadge() {
      if (!vnClockBadge) return;
      const d = toVnDate(nowSec());
      const dd = String(d.getUTCDate()).padStart(2, "0");
      const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
      const yyyy = d.getUTCFullYear();
      const hh = String(d.getUTCHours()).padStart(2, "0");
      const min = String(d.getUTCMinutes()).padStart(2, "0");
      const ss = String(d.getUTCSeconds()).padStart(2, "0");
      vnClockBadge.textContent = `${dd}/${mm}/${yyyy} ${hh}:${min}:${ss} (GMT+7)`;
    }

    function resizeSessionBreakCanvas() {
      if (!sessionBreakCanvas || !sessionBreakCtx) return;
      const baseEl = chartContainer || chartStage;
      if (!baseEl) return;
      const r = baseEl.getBoundingClientRect();
      const w = Math.max(1, Math.floor(r.width));
      const h = Math.max(1, Math.floor(r.height));
      const dpr = window.devicePixelRatio || 1;
      if (
        sessionBreakCanvas.width !== Math.floor(w * dpr) ||
        sessionBreakCanvas.height !== Math.floor(h * dpr)
      ) {
        sessionBreakCanvas.width = Math.floor(w * dpr);
        sessionBreakCanvas.height = Math.floor(h * dpr);
        sessionBreakCanvas.style.width = `${w}px`;
        sessionBreakCanvas.style.height = `${h}px`;
      }
      sessionBreakCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function getSessionBreakPoints(candles) {
      if (!SHOW_SESSION_BREAKS || !Array.isArray(candles) || candles.length < 2) {
        return [];
      }
      if (currentTf() === "D1") return [];

      const breaks = [];
      let prevDayKey = null;

      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        if (!c || c.time == null) continue;
        const tsSec = Number(c.time);
        if (!Number.isFinite(tsSec)) continue;

        const d = toVnDate(tsSec);
        const dayKey = `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;

        if (prevDayKey !== null && dayKey !== prevDayKey) {
          const label = `${String(d.getUTCDate()).padStart(2, "0")}/${String(
            d.getUTCMonth() + 1
          ).padStart(2, "0")}`;
          breaks.push({ time: tsSec, label });
        }
        prevDayKey = dayKey;
      }

      return breaks;
    }

    function drawSessionBreaksOverlay() {
      if (!sessionBreakCanvas || !sessionBreakCtx || !chart) return;
      resizeSessionBreakCanvas();

      const baseEl = chartContainer || chartStage;
      const width = Math.max(1, Math.floor((baseEl && baseEl.clientWidth) || 0));
      const height = Math.max(1, Math.floor((baseEl && baseEl.clientHeight) || 0));
      sessionBreakCtx.clearRect(0, 0, width, height);

      if (!SHOW_SESSION_BREAKS || currentTf() === "D1") return;
      const candles = typeof getCandles === "function" ? getCandles() : [];
      if (!Array.isArray(candles) || candles.length < 2) return;

      const breaks = getSessionBreakPoints(candles);
      if (breaks.length === 0) return;

      sessionBreakCtx.save();
      sessionBreakCtx.strokeStyle = SESSION_BREAK_LINE_COLOR;
      sessionBreakCtx.lineWidth = 1;
      sessionBreakCtx.setLineDash([4, 4]);
      sessionBreakCtx.fillStyle = SESSION_BREAK_LABEL_COLOR;
      sessionBreakCtx.font = "11px sans-serif";

      for (const item of breaks) {
        const x = chart.timeScale().timeToCoordinate(item.time);
        if (x == null || !Number.isFinite(x)) continue;
        if (x < -20 || x > width + 20) continue;

        const px = Math.round(x) + 0.5;
        sessionBreakCtx.beginPath();
        sessionBreakCtx.moveTo(px, 0);
        sessionBreakCtx.lineTo(px, height);
        sessionBreakCtx.stroke();

        sessionBreakCtx.fillText(item.label, px + 4, 14);
      }

      sessionBreakCtx.restore();
    }

    resizeSessionBreakCanvas();

    return {
      toVnDate,
      formatVnAxisTime: (t) => formatVnAxisTime(t, currentTf()),
      formatPrice,
      getRemainingCountdownStr,
      updateVnClockBadge,
      resizeSessionBreakCanvas,
      drawSessionBreaksOverlay,
    };
  };
})();