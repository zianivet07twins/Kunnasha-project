/* رسم بطاقة صورة (PNG) للفائدة لمشاركتها في إنستغرام وغيره. */
(function () {
  const NS = (window.Kunnash = window.Kunnash || {});

  function wrap(ctx, text, maxWidth) {
    const words = text.split(/\s+/);
    const lines = [];
    let line = "";
    words.forEach((w) => {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = w;
      } else {
        line = test;
      }
    });
    if (line) lines.push(line);
    return lines;
  }

  NS.renderCard = async function (text, source) {
    const W = 1080, H = 1350;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");

    try {
      await document.fonts.load("40px Amiri");
      await document.fonts.load("bold 40px Amiri");
    } catch (e) {}

    // الخلفية
    ctx.fillStyle = "#efe6d2";
    ctx.fillRect(0, 0, W, H);

    // الإطار
    ctx.strokeStyle = "#1d2f5a"; ctx.lineWidth = 8;
    ctx.strokeRect(50, 50, W - 100, H - 100);
    ctx.strokeStyle = "#c49b5a"; ctx.lineWidth = 3;
    ctx.strokeRect(72, 72, W - 144, H - 144);

    // زخرفة نجمية
    ctx.save();
    ctx.translate(W / 2, 170);
    ctx.strokeStyle = "#c49b5a"; ctx.lineWidth = 4; ctx.lineCap = "round";
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath(); ctx.moveTo(-42, 0); ctx.lineTo(42, 0); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // النص
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#1d2f5a";

    const maxW = W - 280;
    const areaTop = 290, areaH = 760;
    let size = 56, lines = [];
    for (; size >= 24; size -= 2) {
      ctx.font = `${size}px Amiri, serif`;
      lines = wrap(ctx, text, maxW);
      if (lines.length * size * 1.9 <= areaH) break;
    }
    const lh = size * 1.9;
    let y = areaTop + (areaH - lines.length * lh) / 2 + size;
    lines.forEach((ln) => { ctx.fillText(ln, W / 2, y); y += lh; });

    // المصدر
    ctx.fillStyle = "#c49b5a";
    ctx.font = "bold 34px Amiri, serif";
    ctx.fillText(source, W / 2, H - 170, W - 240);
    ctx.fillStyle = "#7a6f58";
    ctx.font = "26px Amiri, serif";
    ctx.fillText("كُنّاش الفوائد", W / 2, H - 120);

    return new Promise((res) => c.toBlob(res, "image/png"));
  };
})();
