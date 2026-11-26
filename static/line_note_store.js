window.createLineNoteStore = function createLineNoteStore(options) {
  const {
    stageEl,
    onSaveNote,
    storageKey = "tv_mt5_saved_line_notes_v1",
    maxItems = 40,
  } = options || {};

  let savedNotes = [];
  let activeLineIdx = -1;
  let isPicking = false;

  function loadNotes() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          savedNotes = parsed.map((s) => String(s || "").trim()).filter(Boolean);
          return;
        }
      }
    } catch {}
    savedNotes = [];
  }

  function saveNotesToStorage() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(savedNotes));
    } catch {}
  }

  function addNotePreset(text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    savedNotes = [clean, ...savedNotes.filter((item) => item !== clean)].slice(0, maxItems);
    saveNotesToStorage();
  }

  function removeNotePreset(text) {
    const clean = String(text || "").trim();
    savedNotes = savedNotes.filter((item) => item !== clean);
    saveNotesToStorage();
  }

  const boxEl = document.createElement("div");
  boxEl.className = "tv-line-note-box";
  boxEl.style.display = "none";

  const headEl = document.createElement("div");
  headEl.className = "tv-line-note-head";
  headEl.innerHTML = `<span>Ghi chú Line</span><button type="button" class="tv-line-note-close" title="Đóng">×</button>`;

  const inputEl = document.createElement("input");
  inputEl.type = "text";
  inputEl.className = "tv-line-note-input";
  inputEl.placeholder = "Nhập chữ rồi Enter để lưu...";
  inputEl.autocomplete = "off";

  const listEl = document.createElement("div");
  listEl.className = "tv-line-note-list";

  boxEl.appendChild(headEl);
  boxEl.appendChild(inputEl);
  boxEl.appendChild(listEl);

  if (stageEl) {
    stageEl.appendChild(boxEl);
  } else {
    document.body.appendChild(boxEl);
  }

  function renderPresetList(filterText = "") {
    listEl.innerHTML = "";
    if (savedNotes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "tv-line-note-empty";
      empty.textContent = "Chưa có mẫu ghi chú nào.";
      listEl.appendChild(empty);
      return;
    }

    const q = String(filterText || "").trim().toLowerCase();
    const matches = q
      ? savedNotes.filter((item) => item.toLowerCase().includes(q))
      : savedNotes;
    const items = matches.length > 0 ? matches : savedNotes;

    for (const noteText of items) {
      const row = document.createElement("div");
      row.className = "tv-line-note-item";

      const pickBtn = document.createElement("button");
      pickBtn.type = "button";
      pickBtn.className = "tv-line-note-pick";
      pickBtn.textContent = noteText;
      pickBtn.title = "Gắn mẫu này vào line";
      pickBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        isPicking = true;
        inputEl.value = noteText;
        finishEdit(true);
        setTimeout(() => {
          isPicking = false;
        }, 0);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "tv-line-note-del";
      delBtn.textContent = "×";
      delBtn.title = "Xóa mẫu";
      delBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        removeNotePreset(noteText);
        renderPresetList(inputEl.value);
      });

      row.appendChild(pickBtn);
      row.appendChild(delBtn);
      listEl.appendChild(row);
    }
  }

  function finishEdit(save) {
    if (activeLineIdx < 0) {
      boxEl.style.display = "none";
      return;
    }
    const idx = activeLineIdx;
    const val = String(inputEl.value || "").trim();
    activeLineIdx = -1;
    boxEl.style.display = "none";
    inputEl.value = "";

    if (save) {
      if (val) {
        addNotePreset(val);
      }
      if (typeof onSaveNote === "function") {
        onSaveNote(idx, val);
      }
    }
  }

  function openForLine(lineIdx, currentNote) {
    if (lineIdx < 0) return;
    activeLineIdx = lineIdx;
    inputEl.value = currentNote || "";

    // Vị trí cố định trên khung chart, không chạy theo con trỏ chuột
    boxEl.style.left = "auto";
    boxEl.style.top = "12px";
    boxEl.style.right = "92px";
    boxEl.style.display = "flex";
    renderPresetList(inputEl.value);

    setTimeout(() => {
      inputEl.focus();
      inputEl.select();
    }, 0);
  }

  headEl.querySelector(".tv-line-note-close").addEventListener("click", (e) => {
    e.stopPropagation();
    finishEdit(false);
  });

  inputEl.addEventListener("input", () => {
    renderPresetList(inputEl.value);
  });

  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      finishEdit(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      finishEdit(false);
    }
  });

  boxEl.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
  });

  inputEl.addEventListener("blur", () => {
    if (isPicking) return;
    setTimeout(() => {
      if (activeLineIdx >= 0 && !boxEl.contains(document.activeElement)) {
        finishEdit(true);
      }
    }, 80);
  });

  loadNotes();

  return {
    openForLine,
    close: () => finishEdit(false),
    getSavedNotes: () => [...savedNotes],
    // Đứng im theo tọa độ của line trên biểu đồ (cuộn/zoom chart thì đi theo line)
    drawNotesOnCanvas(ctx, lines, selectedIdx, getLinePixel) {
      if (!Array.isArray(lines) || lines.length === 0) return;

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const text = line && typeof line.note === "string" ? line.note.trim() : "";
        if (!text || typeof getLinePixel !== "function") continue;

        const a = getLinePixel(line.p1);
        const b = getLinePixel(line.p2);
        if (!a || !b) continue;

        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        if (!Number.isFinite(midX) || !Number.isFinite(midY)) continue;

        const isSel = i === selectedIdx;
        ctx.save();
        ctx.font = "600 11px -apple-system, BlinkMacSystemFont, Roboto, sans-serif";
        const w = Math.ceil(ctx.measureText(text).width + 12);
        const h = 19;
        const x = midX - w / 2;
        const y = midY - h - 6;

        ctx.fillStyle = isSel ? "#2962ff" : "#131722";
        ctx.fillRect(x, y, w, h);

        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
        ctx.restore();
      }
    },
  };
};