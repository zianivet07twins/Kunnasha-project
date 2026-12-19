/* التحقق الحرفي: يتأكد أن الاقتباس موجود فعلًا في نص الكتاب
   ويُرجع النص الأصلي من الكتاب نفسه (لا نص النموذج). */
(function () {
  const NS = (window.Kunnash = window.Kunnash || {});

  // تشكيل وتطويل
  const DIAC = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/;

  // يُرجع النص مُطبَّعًا + خريطة من موضع كل حرف مطبَّع إلى موضعه في الأصل
  function normalize(str) {
    let out = "";
    const map = [];
    let lastSpace = true;
    for (let i = 0; i < str.length; i++) {
      let ch = str[i];
      if (DIAC.test(ch)) continue;
      if (/\s/.test(ch)) {
        if (!lastSpace) { out += " "; map.push(i); lastSpace = true; }
        continue;
      }
      lastSpace = false;
      if (ch === "أ" || ch === "إ" || ch === "آ" || ch === "ٱ") ch = "ا";
      else if (ch === "ى") ch = "ي";
      out += ch.toLowerCase();
      map.push(i);
    }
    return { out, map };
  }

  // يبحث عن الاقتباس داخل النص ويُرجع الشريحة الأصلية أو null
  NS.locate = function (original, quote) {
    const q = normalize(quote).out.trim();
    if (q.length < 8) return null;
    const hay = normalize(original);
    const idx = hay.out.indexOf(q);
    if (idx === -1) return null;
    const start = hay.map[idx];
    let end = hay.map[idx + q.length - 1] + 1;
    while (end < original.length && DIAC.test(original[end])) end++;
    return {
      text: original.slice(start, end).replace(/\s+/g, " ").trim(),
      pos: start,
      key: q,
    };
  };

  NS._normalize = normalize;
})();
