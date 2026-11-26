(function () {
  const WATCHLIST_STORAGE_KEY = "tv_mt5_custom_watchlist_v1";
  const LAST_SYMBOL_STORAGE_KEY = "tv_mt5_last_symbol_v1";
  const SYMBOLS_CACHE_STORAGE_KEY = "tv_mt5_cached_symbols_v1";
  const WS_RECONNECT_DELAY_MS = 1200;

  window.createWatchlistWs = function createWatchlistWs(opts) {
    const {
      symbolSelect,
      watchlistInput,
      mt5SymbolDatalist,
      addWatchlistBtn,
      symbolCount,
      watchlistItems,
      statusBadge,
      formatPrice,
      onSelectSymbol,
      onServerTime,
      onTick,
    } = opts || {};

    let allSymbols = [];
    let favoriteSymbols = [];
    let currentSymbol = "";
    let focusedWatchlistSymbol = "";
    let draggedSymbol = null;
    const priceMap = {};

    let socket = null;
    let reconnectTimerId = null;
    let manualSocketClose = false;

    function loadLocalArray(key) {
      try {
        const raw = localStorage.getItem(key);
        if (raw != null) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return parsed.map((s) => String(s).trim()).filter(Boolean);
          }
        }
      } catch {}
      return [];
    }

    function saveLocalArray(key, arr) {
      try {
        localStorage.setItem(key, JSON.stringify(arr));
      } catch {}
    }

    function loadLastSymbol() {
      try {
        const raw = localStorage.getItem(LAST_SYMBOL_STORAGE_KEY);
        return raw ? String(raw).trim() : "";
      } catch {
        return "";
      }
    }

    function saveLastSymbol(sym) {
      try {
        const clean = String(sym || "").trim();
        if (clean) localStorage.setItem(LAST_SYMBOL_STORAGE_KEY, clean);
      } catch {}
    }

    function saveFavorites() {
      saveLocalArray(WATCHLIST_STORAGE_KEY, favoriteSymbols);
      fetch("/api/watchlist", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbols: favoriteSymbols }),
      }).catch(() => {});
    }

    async function loadFavorites() {
      const localList = loadLocalArray(WATCHLIST_STORAGE_KEY);
      try {
        const res = await fetch("/api/watchlist");
        if (res.ok) {
          const data = await res.json();
          const serverList = Array.isArray(data)
            ? data.map((s) => String(s).trim()).filter(Boolean)
            : Array.isArray(data && data.symbols)
            ? data.symbols.map((s) => String(s).trim()).filter(Boolean)
            : [];
          if (serverList.length > 0) {
            favoriteSymbols = serverList;
            saveLocalArray(WATCHLIST_STORAGE_KEY, favoriteSymbols);
            return;
          }
        }
      } catch {}
      favoriteSymbols = localList;
      if (favoriteSymbols.length > 0) saveFavorites();
    }

    function populateDatalist() {
      if (!mt5SymbolDatalist) return;
      mt5SymbolDatalist.innerHTML = "";
      for (const s of allSymbols) {
        const opt = document.createElement("option");
        opt.value = s;
        mt5SymbolDatalist.appendChild(opt);
      }
    }

    function updateWatchlistPrices() {
      if (!watchlistItems) return;
      watchlistItems.querySelectorAll(".tv-wl-row").forEach((row) => {
        const sym = row.dataset.symbol;
        const priceEl = row.querySelector(".tv-wl-price");
        if (priceEl && priceMap[sym] != null) {
          priceEl.textContent = formatPrice(priceMap[sym], sym);
        }
      });
    }

    function syncWatchlistActive() {
      if (!watchlistItems) return;
      watchlistItems.querySelectorAll(".tv-wl-row").forEach((el) => {
        el.classList.toggle("active", el.dataset.symbol === currentSymbol);
        el.classList.toggle("wl-selected", el.dataset.symbol === focusedWatchlistSymbol);
      });
    }

    function moveWatchlistSymbol(sym, delta) {
      const idx = favoriteSymbols.indexOf(sym);
      if (idx < 0) return;
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= favoriteSymbols.length) return;
      const next = [...favoriteSymbols];
      const [picked] = next.splice(idx, 1);
      next.splice(targetIdx, 0, picked);
      favoriteSymbols = next;
      focusedWatchlistSymbol = sym;
      saveFavorites();
      renderWatchlist();
    }

    function reorderWatchlistByDrop(sourceSym, targetSym, insertAfter) {
      if (!sourceSym || !targetSym || sourceSym === targetSym) return;
      const fromIdx = favoriteSymbols.indexOf(sourceSym);
      const toIdx = favoriteSymbols.indexOf(targetSym);
      if (fromIdx < 0 || toIdx < 0) return;
      const next = [...favoriteSymbols];
      const [moved] = next.splice(fromIdx, 1);
      let destIdx = next.indexOf(targetSym);
      if (insertAfter) destIdx += 1;
      destIdx = Math.max(0, Math.min(next.length, destIdx));
      next.splice(destIdx, 0, moved);
      favoriteSymbols = next;
      focusedWatchlistSymbol = sourceSym;
      saveFavorites();
      renderWatchlist();
    }

    function clearDropIndicators() {
      if (!watchlistItems) return;
      watchlistItems.querySelectorAll(".tv-wl-row").forEach((el) => {
        el.classList.remove("drag-over-top", "drag-over-bottom", "dragging");
      });
    }

    function renderWatchlist() {
      if (symbolCount) symbolCount.textContent = String(favoriteSymbols.length);
      if (!watchlistItems) return;
      watchlistItems.innerHTML = "";

      if (favoriteSymbols.length === 0) {
        const empty = document.createElement("div");
        empty.className = "tv-wl-empty";
        empty.textContent =
          "Chưa có cặp nào trong Watchlist. Gõ tên cặp ở ô trên rồi bấm + để thêm.";
        watchlistItems.appendChild(empty);
        return;
      }

      if (!focusedWatchlistSymbol || !favoriteSymbols.includes(focusedWatchlistSymbol)) {
        focusedWatchlistSymbol =
          currentSymbol && favoriteSymbols.includes(currentSymbol)
            ? currentSymbol
            : favoriteSymbols[0];
      }

      favoriteSymbols.forEach((s, idx) => {
        const row = document.createElement("div");
        row.className =
          "tv-wl-row" +
          (s === currentSymbol ? " active" : "") +
          (s === focusedWatchlistSymbol ? " wl-selected" : "");
        row.dataset.symbol = s;
        row.draggable = true;
        row.tabIndex = 0;

        const dragHandle = document.createElement("span");
        dragHandle.className = "tv-wl-handle";
        dragHandle.title = "Kéo để sắp xếp lại";
        dragHandle.textContent = "⋮⋮";

        const symSpan = document.createElement("span");
        symSpan.className = "tv-wl-sym";
        symSpan.textContent = s;

        const priceSpan = document.createElement("span");
        priceSpan.className = "tv-wl-price";
        priceSpan.textContent = priceMap[s] != null ? formatPrice(priceMap[s], s) : "--";

        const moveActions = document.createElement("div");
        moveActions.className = "tv-wl-move-group";

        const upBtn = document.createElement("button");
        upBtn.type = "button";
        upBtn.className = "tv-wl-move-btn";
        upBtn.title = "Chuyển lên";
        upBtn.textContent = "↑";
        upBtn.disabled = idx === 0;
        upBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          moveWatchlistSymbol(s, -1);
        });

        const downBtn = document.createElement("button");
        downBtn.type = "button";
        downBtn.className = "tv-wl-move-btn";
        downBtn.title = "Chuyển xuống";
        downBtn.textContent = "↓";
        downBtn.disabled = idx === favoriteSymbols.length - 1;
        downBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          moveWatchlistSymbol(s, 1);
        });

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "tv-wl-remove";
        removeBtn.title = "Gỡ khỏi Watchlist";
        removeBtn.textContent = "×";

        row.addEventListener("focus", () => {
          focusedWatchlistSymbol = s;
          syncWatchlistActive();
        });

        row.addEventListener("dragstart", (e) => {
          draggedSymbol = s;
          focusedWatchlistSymbol = s;
          row.classList.add("dragging");
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", s);
          }
        });

        row.addEventListener("dragover", (e) => {
          e.preventDefault();
          if (!draggedSymbol || draggedSymbol === s) return;
          const rectRow = row.getBoundingClientRect();
          const isAfter = e.clientY > rectRow.top + rectRow.height / 2;
          row.classList.toggle("drag-over-top", !isAfter);
          row.classList.toggle("drag-over-bottom", isAfter);
        });

        row.addEventListener("dragleave", () => {
          row.classList.remove("drag-over-top", "drag-over-bottom");
        });

        row.addEventListener("drop", (e) => {
          e.preventDefault();
          const source =
            draggedSymbol || (e.dataTransfer ? e.dataTransfer.getData("text/plain") : "");
          const rectRow = row.getBoundingClientRect();
          const isAfter = e.clientY > rectRow.top + rectRow.height / 2;
          clearDropIndicators();
          draggedSymbol = null;
          reorderWatchlistByDrop(source, s, isAfter);
        });

        row.addEventListener("dragend", () => {
          draggedSymbol = null;
          clearDropIndicators();
        });

        row.addEventListener("click", async () => {
          await selectWatchlistSymbol(s);
        });

        removeBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          favoriteSymbols = favoriteSymbols.filter((item) => item !== s);
          saveFavorites();
          renderWatchlist();
        });

        moveActions.appendChild(upBtn);
        moveActions.appendChild(downBtn);
        row.appendChild(dragHandle);
        row.appendChild(symSpan);
        row.appendChild(priceSpan);
        row.appendChild(moveActions);
        row.appendChild(removeBtn);
        watchlistItems.appendChild(row);
      });
    }

    function addSymbolToWatchlist(rawName) {
      const clean = String(rawName || "").trim();
      if (!clean) return;
      const upper = clean.toUpperCase();
      const matched =
        allSymbols.find((s) => s.toUpperCase() === upper) ||
        allSymbols.find((s) => s.toUpperCase().includes(upper)) ||
        clean;
      if (!favoriteSymbols.includes(matched)) {
        favoriteSymbols.push(matched);
        saveFavorites();
      }
      if (watchlistInput) watchlistInput.value = "";
      renderWatchlist();
    }

    async function selectWatchlistSymbol(sym) {
      if (!sym) return;
      currentSymbol = sym;
      focusedWatchlistSymbol = sym;
      saveLastSymbol(currentSymbol);
      if (symbolSelect && symbolSelect.querySelector(`option[value="${CSS.escape(sym)}"]`)) {
        symbolSelect.value = sym;
      }
      syncWatchlistActive();
      if (typeof onSelectSymbol === "function") {
        await onSelectSymbol(sym);
      }
    }

    async function cycleWatchlistChartSymbol(reverse) {
      if (favoriteSymbols.length === 0) return;
      const baseSym =
        currentSymbol && favoriteSymbols.includes(currentSymbol)
          ? currentSymbol
          : focusedWatchlistSymbol && favoriteSymbols.includes(focusedWatchlistSymbol)
          ? focusedWatchlistSymbol
          : favoriteSymbols[0];
      const idx = favoriteSymbols.indexOf(baseSym);
      const len = favoriteSymbols.length;
      const nextIdx = reverse ? (idx - 1 + len) % len : (idx + 1) % len;
      await selectWatchlistSymbol(favoriteSymbols[nextIdx]);
    }

    async function loadSymbols() {
      const cachedSyms = loadLocalArray(SYMBOLS_CACHE_STORAGE_KEY);
      let apiOk = false;
      try {
        const res = await fetch("/api/symbols");
        if (res.ok) {
          const rawData = await res.json();
          const list = Array.isArray(rawData)
            ? rawData
            : Array.isArray(rawData && rawData.symbols)
            ? rawData.symbols
            : [];
          if (list.length > 0) {
            allSymbols = list.map((s) => String(s).trim()).filter(Boolean);
            saveLocalArray(SYMBOLS_CACHE_STORAGE_KEY, allSymbols);
            apiOk = true;
          }
        }
      } catch {}
      if (!apiOk) allSymbols = cachedSyms;

      populateDatalist();

      if (symbolSelect) {
        symbolSelect.innerHTML = "";
        for (const s of allSymbols) {
          const opt = document.createElement("option");
          opt.value = s;
          opt.textContent = s;
          symbolSelect.appendChild(opt);
        }
      }

      await loadFavorites();
      const savedLastSym = loadLastSymbol();

      if (favoriteSymbols.length === 0) {
        if (savedLastSym) {
          favoriteSymbols = [savedLastSym];
          saveFavorites();
        } else if (allSymbols.length > 0) {
          favoriteSymbols = [allSymbols[0]];
          saveFavorites();
        }
      }

      if (
        savedLastSym &&
        (allSymbols.includes(savedLastSym) || favoriteSymbols.includes(savedLastSym))
      ) {
        currentSymbol = savedLastSym;
      } else if (favoriteSymbols.length > 0) {
        currentSymbol = favoriteSymbols[0];
      } else if (allSymbols.length > 0) {
        currentSymbol = allSymbols[0];
      } else {
        currentSymbol = savedLastSym || "";
      }

      if (currentSymbol) {
        if (symbolSelect) {
          if (!symbolSelect.querySelector(`option[value="${CSS.escape(currentSymbol)}"]`)) {
            const opt = document.createElement("option");
            opt.value = currentSymbol;
            opt.textContent = currentSymbol;
            symbolSelect.appendChild(opt);
          }
          symbolSelect.value = currentSymbol;
        }
        saveLastSymbol(currentSymbol);
      }

      renderWatchlist();
      return currentSymbol;
    }

    function clearReconnectTimer() {
      if (reconnectTimerId != null) {
        clearTimeout(reconnectTimerId);
        reconnectTimerId = null;
      }
    }

    function closeExistingSocket() {
      if (socket) {
        manualSocketClose = true;
        const oldSocket = socket;
        socket = null;
        oldSocket.onopen = null;
        oldSocket.onmessage = null;
        oldSocket.onclose = null;
        try {
          oldSocket.close();
        } catch {}
      }
    }

    function disconnectWs() {
      clearReconnectTimer();
      closeExistingSocket();
    }

    function connectWs(sym, tf, isValid) {
      if (!sym || (typeof isValid === "function" && !isValid())) return;
      clearReconnectTimer();
      closeExistingSocket();
      manualSocketClose = false;

      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const activeSocket = new WebSocket(
        `${wsProtocol}//${window.location.host}/ws/${encodeURIComponent(sym)}/${encodeURIComponent(tf)}`
      );
      socket = activeSocket;

      activeSocket.onopen = () => {
        if (socket !== activeSocket || (typeof isValid === "function" && !isValid())) return;
        clearReconnectTimer();
        if (statusBadge) {
          statusBadge.textContent = "Live";
          statusBadge.classList.add("online");
        }
      };

      activeSocket.onmessage = (event) => {
        if (socket !== activeSocket || (typeof isValid === "function" && !isValid())) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.server_time && typeof onServerTime === "function") {
            onServerTime(Number(msg.server_time));
          } else if (msg.time && typeof onServerTime === "function") {
            onServerTime(Number(msg.time));
          }

          const price = Number(
            msg.price ?? msg.close ?? msg.bid ?? (msg.candle && msg.candle.close)
          );
          if (!Number.isFinite(price)) return;

          const msgSym = String(msg.symbol || sym);
          priceMap[msgSym] = price;
          updateWatchlistPrices();

          if (typeof onTick === "function") {
            onTick(msgSym, price, tf);
          }
        } catch {}
      };

      activeSocket.onclose = () => {
        if (socket !== activeSocket || (typeof isValid === "function" && !isValid())) return;
        socket = null;
        if (statusBadge) {
          statusBadge.textContent = "Offline";
          statusBadge.classList.remove("online");
        }
        if (!manualSocketClose) {
          clearReconnectTimer();
          reconnectTimerId = setTimeout(() => {
            reconnectTimerId = null;
            if (!manualSocketClose && (typeof isValid !== "function" || isValid())) {
              connectWs(sym, tf, isValid);
            }
          }, WS_RECONNECT_DELAY_MS);
        }
      };
    }

    if (addWatchlistBtn && watchlistInput) {
      addWatchlistBtn.addEventListener("click", () => addSymbolToWatchlist(watchlistInput.value));
      watchlistInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addSymbolToWatchlist(watchlistInput.value);
        }
      });
    }

    if (symbolSelect) {
      symbolSelect.addEventListener("change", async () => {
        await selectWatchlistSymbol(symbolSelect.value);
      });
    }

    return {
      loadSymbols,
      selectWatchlistSymbol,
      cycleWatchlistChartSymbol,
      getCurrentSymbol: () => currentSymbol,
      setCurrentSymbol: (sym) => {
        currentSymbol = String(sym || "").trim();
        if (currentSymbol) {
          focusedWatchlistSymbol = currentSymbol;
          saveLastSymbol(currentSymbol);
        }
        syncWatchlistActive();
      },
      setSymbolPrice: (sym, price) => {
        if (!sym || !Number.isFinite(Number(price))) return;
        priceMap[sym] = Number(price);
        updateWatchlistPrices();
      },
      connectWs,
      disconnectWs,
    };
  };
})();