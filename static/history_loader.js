(function () {
  const TF_LOAD_POLICY = {
    M1: {
      initialDays: 3,
      stepsDays: [3, 7, 14, 30],
      initialCount: 5000,
      fullCount: 25000,
    },
    M5: {
      initialDays: 5,
      stepsDays: [5, 14, 30, 60],
      initialCount: 3000,
      fullCount: 15000,
    },
    M15: {
      initialDays: 7,
      stepsDays: [7, 21, 45, 90],
      initialCount: 2500,
      fullCount: 10000,
    },
    H1: {
      initialDays: 14,
      stepsDays: [14, 60, 120],
      initialCount: 1500,
      fullCount: 6000,
    },
    H4: {
      initialDays: 14,
      stepsDays: [14, 60, 180],
      initialCount: 1000,
      fullCount: 4000,
    },
    D1: {
      initialDays: 14,
      stepsDays: [14, 60, 365],
      initialCount: 500,
      fullCount: 2500,
    },
  };

  const DEFAULT_POLICY = {
    initialDays: 7,
    stepsDays: [7, 21, 60],
    initialCount: 3000,
    fullCount: 10000,
  };

  const TF_SECONDS = {
    M1: 60,
    M5: 300,
    M15: 900,
    H1: 3600,
    H4: 14400,
    D1: 86400,
  };

  const HISTORY_CACHE_TTL_MS = 10000;

  window.createHistoryLoader = function createHistoryLoader(opts) {
    const { getNowSec, onExpanded } = opts || {};
    const historyMemoryCache = new Map();
    let loadedDays = 0;
    let isExpandingHistory = false;

    function getPolicy(tf) {
      return TF_LOAD_POLICY[String(tf || "").toUpperCase()] || DEFAULT_POLICY;
    }

    function getNextDaysStep(tf, currentDays) {
      const policy = getPolicy(tf);
      const steps =
        Array.isArray(policy.stepsDays) && policy.stepsDays.length > 0
          ? policy.stepsDays
          : [policy.initialDays];
      for (const d of steps) {
        if (d > currentDays) return d;
      }
      return null;
    }

    function mergeCandlesSorted(primaryList, secondaryList) {
      const byTime = new Map();
      if (Array.isArray(secondaryList)) {
        for (const c of secondaryList) {
          if (c && c.time != null) byTime.set(Number(c.time), c);
        }
      }
      if (Array.isArray(primaryList)) {
        for (const c of primaryList) {
          if (c && c.time != null) byTime.set(Number(c.time), c);
        }
      }
      return Array.from(byTime.values()).sort((a, b) => Number(a.time) - Number(b.time));
    }

    async function fetchHistoryApi(sym, tf, days, count) {
      const cacheKey = `${sym.toUpperCase()}_${tf.toUpperCase()}_${days}_${count}`;
      const cached = historyMemoryCache.get(cacheKey);
      const nowMs = Date.now();
      if (cached && nowMs - cached.ts <= HISTORY_CACHE_TTL_MS && Array.isArray(cached.candles)) {
        return cached.candles;
      }

      const res = await fetch(
        `/api/history?symbol=${encodeURIComponent(sym)}&tf=${encodeURIComponent(tf)}&days=${days}&count=${count}`
      );
      if (!res.ok) return [];
      const parsed = await res.json();
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.candles)
        ? parsed.candles
        : [];
      if (list.length > 0) {
        historyMemoryCache.set(cacheKey, { ts: Date.now(), candles: list });
      }
      return list;
    }

    async function ensureHistoryCoversReplayCut(sym, tf, initialCandles, policy, cutTimeSec) {
      let merged = Array.isArray(initialCandles) ? initialCandles : [];
      const targetSec = Number(cutTimeSec);
      if (!Number.isFinite(targetSec)) {
        return { candles: merged, days: policy.initialDays };
      }

      const nowFallback =
        typeof getNowSec === "function" ? getNowSec() : Math.floor(Date.now() / 1000);
      const latestSec = merged.length > 0 ? Number(merged[merged.length - 1].time) : nowFallback;
      const neededDaysFromCut = Math.max(
        policy.initialDays,
        Math.ceil((latestSec - targetSec) / 86400) + 5
      );
      const tfSec = TF_SECONDS[String(tf || "").toUpperCase()] || 300;
      const neededBarsFromCut = Math.ceil((latestSec - targetSec) / tfSec) + 500;
      const earliestSec = merged.length > 0 ? Number(merged[0].time) : Infinity;

      let daysUsed = policy.initialDays;
      if (
        targetSec < earliestSec + 86400 ||
        neededDaysFromCut > policy.initialDays ||
        merged.length < policy.fullCount
      ) {
        const steps =
          Array.isArray(policy.stepsDays) && policy.stepsDays.length > 0
            ? policy.stepsDays
            : [policy.initialDays];
        const maxPolicyDays = Math.max(policy.initialDays, ...steps);
        daysUsed = Math.max(maxPolicyDays, neededDaysFromCut);
        const reqCount = Math.max(policy.fullCount, neededBarsFromCut);
        try {
          const fullCandles = await fetchHistoryApi(sym, tf, daysUsed, reqCount);
          if (Array.isArray(fullCandles) && fullCandles.length > 0) {
            merged = mergeCandlesSorted(fullCandles, merged);
          }
        } catch {}
      }

      return { candles: merged, days: daysUsed };
    }

    async function loadHistoryForSymbolTf(sym, tf, preserveReplayCutTime, isLoadValid) {
      loadedDays = 0;
      isExpandingHistory = false;
      const policy = getPolicy(tf);
      let candles = await fetchHistoryApi(sym, tf, policy.initialDays, policy.initialCount);
      let resolvedDays = policy.initialDays;

      if (preserveReplayCutTime != null && (!isLoadValid || isLoadValid())) {
        const covered = await ensureHistoryCoversReplayCut(
          sym,
          tf,
          candles,
          policy,
          preserveReplayCutTime
        );
        candles = covered.candles;
        resolvedDays = covered.days;
      }

      loadedDays = resolvedDays;
      return { candles, days: resolvedDays };
    }

    async function expandOlderHistoryIfNeeded(ctx) {
      const {
        logicalRange,
        suppressAutoExpand,
        isReplayActive,
        currentSymbol,
        currentTf,
        currentCandles,
        isLoadValid,
      } = ctx || {};

      if (suppressAutoExpand || isReplayActive) return;
      const nextDays = getNextDaysStep(currentTf, loadedDays);
      if (
        !logicalRange ||
        !Number.isFinite(logicalRange.from) ||
        !currentSymbol ||
        isExpandingHistory ||
        nextDays == null ||
        !Array.isArray(currentCandles) ||
        currentCandles.length === 0
      ) {
        return;
      }

      if (logicalRange.from > 80) return;

      const policy = getPolicy(currentTf);
      isExpandingHistory = true;

      try {
        const olderCandles = await fetchHistoryApi(
          currentSymbol,
          currentTf,
          nextDays,
          policy.fullCount
        );
        if (typeof isLoadValid === "function" && !isLoadValid()) {
          return;
        }

        if (!Array.isArray(olderCandles) || olderCandles.length <= currentCandles.length) {
          loadedDays = nextDays;
          return;
        }

        const oldCount = currentCandles.length;
        const merged = mergeCandlesSorted(olderCandles, currentCandles);
        const addedCount = Math.max(0, merged.length - oldCount);
        loadedDays = nextDays;

        if (typeof onExpanded === "function") {
          onExpanded(merged, addedCount);
        }
      } catch {} finally {
        isExpandingHistory = false;
      }
    }

    return {
      getPolicy,
      getNextDaysStep,
      fetchHistoryApi,
      mergeCandlesSorted,
      ensureHistoryCoversReplayCut,
      loadHistoryForSymbolTf,
      expandOlderHistoryIfNeeded,
    };
  };
})();