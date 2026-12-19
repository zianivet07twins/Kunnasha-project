/* منطق الواجهة: الخطوات الخمس. */
(function () {
  const NS = window.Kunnash;
  const $ = (s, r = document) => r.querySelector(s);
  const AR = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
  const KEY_STORE = "kunnash.apiKey";
  const MAX_CALLS = 40;
  const CHUNK_SIZE = 6000;

  const state = {
    apiKey: "",
    book: null,
    settings: { min: 40, max: 600, count: 25, model: "claude-sonnet-5-5" },
    items: [],
    reached: 1,
    open: 1,
    done: new Set(),
    controller: null,
    running: false,
  };

  /* ---------- أدوات ---------- */
  function lsGet(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function lsSet(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text; // textContent دائمًا: نص الكتاب غير موثوق
    return n;
  }

  const setSub = (n, t) => { $("#sub" + n).textContent = t; };

  /* ---------- حالة الخطوات ---------- */
  function render() {
    for (let n = 1; n <= 5; n++) {
      const s = $("#step" + n);
      const locked = n > state.reached;
      s.classList.toggle("locked", locked);
      s.classList.toggle("done", state.done.has(n));
      s.classList.toggle("open", state.open === n && !locked);
      s.querySelector(".step-head").disabled = locked;
      $("#badge" + n).textContent = state.done.has(n) ? "✓" : AR(n);
    }
  }

  function go(n) {
    state.reached = Math.max(state.reached, n);
    state.open = n;
    render();
    $("#step" + n).scrollIntoView({ behavior: "smooth", block: "start" });
  }

  document.querySelectorAll(".step-head").forEach((b) =>
    b.addEventListener("click", () => {
      const n = Number(b.dataset.n);
      if (n > state.reached) return;
      state.open = state.open === n ? 0 : n;
      render();
    })
  );

  /* ---------- ١ المفتاح ---------- */
  function confirmKey(auto) {
    const v = $("#apiKey").value.trim();
    if (v.length < 20) { setSub(1, "المفتاح غير صالح"); return; }
    state.apiKey = v;
    lsSet(KEY_STORE, $("#rememberKey").checked ? v : "");
    state.done.add(1);
    setSub(1, "متّصلٌ بـClaude");
    go(auto && state.book ? state.open : 2);
  }

  $("#saveKey").addEventListener("click", () => confirmKey(false));

  const saved = lsGet(KEY_STORE);
  if (saved) { $("#apiKey").value = saved; confirmKey(true); }

  /* ---------- ٢ الكتاب ---------- */
  $("#epubFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const info = $("#epubInfo");
    info.classList.remove("error");
    info.textContent = "جارٍ قراءة الكتاب…";
    try {
      state.book = await NS.readEpub(file);
      const words = state.book.chapters.reduce((a, c) => a + c.text.split(/\s+/).length, 0);
      info.textContent = `${AR(state.book.chapters.length)} فصلًا · نحو ${AR(words)} كلمة`;
      setSub(2, state.book.title);
      state.done.add(2);
      go(3);
    } catch (err) {
      info.classList.add("error");
      info.textContent = "تعذّرت القراءة: " + err.message;
    }
  });

  /* ---------- ٣ التخصيص ---------- */
  $("#saveSettings").addEventListener("click", () => {
    const min = Number($("#minLen").value);
    const max = Number($("#maxLen").value);
    const count = Math.min(25, Math.max(1, Number($("#count").value) || 25));
    if (!(min > 0 && max > min)) { setSub(3, "تحقّق من الطول: الأكبر يجب أن يفوق الأقل"); return; }
    state.settings = { min, max, count, model: $("#model").value };
    setSub(3, `طول ${AR(min)}–${AR(max)} · ${AR(count)} فائدة (حتى ٢٥)`);
    state.done.add(3);
    go(4);
  });

  /* ---------- ٤ الاستخراج ---------- */
  function updateProgress(done, total, msg) {
    $("#bar").hidden = false;
    $("#barFill").style.width = Math.round((done / total) * 100) + "%";
    $("#status").textContent = msg;
  }

  async function extract() {
    if (state.running) return;
    const { book, apiKey, settings } = state;
    const status = $("#status");
    status.classList.remove("error");

    state.running = true;
    state.controller = new AbortController();
    state.items = [];
    renderCards();
    $("#startBtn").disabled = true;
    $("#stopBtn").hidden = false;
    $("#toShare").hidden = true;

    const chunks = NS.makeChunks(book.chapters, CHUNK_SIZE);
    // ترتيب الزيارة: نمرّ على الكتاب كله أولًا (قفزات) ثم نملأ الباقي
    const k = Math.max(1, Math.ceil(chunks.length / 6));
    const order = [];
    for (let r = 0; r < k; r++) for (let i = r; i < chunks.length; i += k) order.push(i);

    const perChunk = Math.min(5, Math.max(2, Math.ceil(settings.count / 6)));
    const seen = new Set();
    let calls = 0, rejected = 0;

    try {
      for (const idx of order) {
        if (state.items.length >= settings.count || calls >= MAX_CALLS) break;
        if (state.controller.signal.aborted) break;
        calls++;
        updateProgress(
          Math.min(state.items.length, settings.count), settings.count,
          `أقرأ المقطع ${AR(calls)}… وُجدت ${AR(state.items.length)} من ${AR(settings.count)}`
        );

        const chunk = chunks[idx];
        const quotes = await NS.askBenefits({
          apiKey, model: settings.model, chunk,
          min: settings.min, max: settings.max, want: perChunk,
          signal: state.controller.signal,
        });

        for (const q of quotes) {
          const hit = NS.locate(chunk.text, q);
          if (!hit) { rejected++; continue; }                         // لم يُطابق الكتاب
          const len = hit.text.length;
          if (len < settings.min || len > settings.max) { rejected++; continue; }
          if (seen.has(hit.key)) continue;
          seen.add(hit.key);
          state.items.push({
            id: state.items.length + 1,
            text: hit.text,
            chapter: chunk.chapter,
            order: idx * 1e6 + hit.pos,
            selected: true,
          });
          if (state.items.length >= settings.count) break;
        }
        renderCards();
      }

      state.items.sort((a, b) => a.order - b.order);
      renderCards();

      const extra = rejected ? ` · استُبعد ${AR(rejected)} اقتباسًا لم يطابق نص الكتاب` : "";
      if (state.items.length) {
        status.textContent = `تمّ: ${AR(state.items.length)} فائدة مطابقة حرفيًّا للكتاب${extra}`;
        setSub(4, `${AR(state.items.length)} فائدة`);
        state.done.add(4);
        state.reached = Math.max(state.reached, 4);
        $("#toShare").hidden = false;
      } else {
        status.textContent = "لم أجد فوائد مطابقة. جرّب توسيع الطول أو نموذجًا آخر." + extra;
      }
    } catch (err) {
      if (err.name === "AbortError") {
        status.textContent = "أُوقف الاستخراج.";
        if (state.items.length) $("#toShare").hidden = false;
      } else {
        status.classList.add("error");
        status.textContent =
          err.status === 401 ? "المفتاح مرفوض (٤٠١). راجع الخطوة الأولى." :
          err.status === 429 ? "تجاوزتَ حدّ الطلبات. انتظر قليلًا ثم أعد المحاولة." :
          "خطأ: " + err.message;
      }
    } finally {
      state.running = false;
      $("#startBtn").disabled = false;
      $("#startBtn").textContent = "أعد الاستخراج";
      $("#stopBtn").hidden = true;
      $("#barFill").style.width = "100%";
      render();
    }
  }

  $("#startBtn").addEventListener("click", extract);
  $("#stopBtn").addEventListener("click", () => state.controller && state.controller.abort());
  $("#toShare").addEventListener("click", () => {
    state.done.add(4);
    renderShare();
    go(5);
  });

  function renderCards() {
    const box = $("#cards");
    box.replaceChildren();
    state.items.forEach((it) => {
      const card = el("div", "card");
      const pick = el("label", "pick");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = it.selected;
      cb.addEventListener("change", () => { it.selected = cb.checked; });
      pick.append(cb, document.createTextNode(`فائدة ${AR(it.id)}`));
      card.append(pick, el("p", "q", it.text), el("div", "src", it.chapter));
      box.append(card);
    });
  }

  /* ---------- ٥ النشر ---------- */
  const quoted = (it) => `«${it.text}»\n\n— ${state.book.title}`;

  async function shareImage(it) {
    const blob = await NS.renderCard(it.text, state.book.title);
    const file = new File([blob], `faida-${it.id}.png`, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; }
      catch (e) { if (e.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function renderShare() {
    const box = $("#shareList");
    box.replaceChildren();
    const sel = state.items.filter((i) => i.selected);
    setSub(5, sel.length ? `${AR(sel.length)} فائدة جاهزة للمشاركة` : "لم تختر أي فائدة");

    sel.forEach((it) => {
      const card = el("div", "card");
      card.append(el("p", "q", it.text), el("div", "src", `${state.book.title} · ${it.chapter}`));

      const tools = el("div", "tools");

      const x = el("button", "btn small", "مشاركة في إكس");
      x.type = "button";
      const tweet = quoted(it);
      if (tweet.length > 280) {
        x.disabled = true;
        x.title = "أطول من ٢٨٠ حرفًا — استعمل الصورة";
      }
      x.addEventListener("click", () =>
        window.open("https://twitter.com/intent/tweet?text=" + encodeURIComponent(tweet), "_blank", "noopener")
      );

      const img = el("button", "btn small", "صورة (إنستغرام)");
      img.type = "button";
      img.addEventListener("click", () => shareImage(it));

      const cp = el("button", "btn small", "نسخ");
      cp.type = "button";
      cp.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(quoted(it)); cp.textContent = "تم النسخ ✓"; }
        catch (e) { cp.textContent = "تعذّر النسخ"; }
        setTimeout(() => (cp.textContent = "نسخ"), 1500);
      });

      tools.append(x, img, cp);
      card.append(tools);
      box.append(card);
    });
  }

  render();
})();
