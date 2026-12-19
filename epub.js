/* قراءة ملف EPUB (أرشيف ZIP) واستخراج نص الفصول، ثم تقسيمه إلى مقاطع. */
(function () {
  const NS = (window.Kunnash = window.Kunnash || {});

  const BLOCKS = "p,h1,h2,h3,h4,h5,h6,li,td,blockquote";

  function parseXml(str) {
    return new DOMParser().parseFromString(str, "application/xml");
  }

  function byLocal(root, name) {
    return Array.from(root.getElementsByTagNameNS("*", name));
  }

  function extractChapter(xhtml) {
    let doc = new DOMParser().parseFromString(xhtml, "application/xhtml+xml");
    if (doc.getElementsByTagName("parsererror").length) {
      doc = new DOMParser().parseFromString(xhtml, "text/html");
    }
    const body = byLocal(doc, "body")[0];
    if (!body) return { title: "", text: "" };

    body.querySelectorAll("script,style,nav,rt").forEach((n) => n.remove());

    const head = body.querySelector("h1,h2,h3");
    let title = head ? head.textContent.replace(/\s+/g, " ").trim() : "";
    if (!title) {
      const t = byLocal(doc, "title")[0];
      title = t ? t.textContent.replace(/\s+/g, " ").trim() : "";
    }

    const parts = [];
    body.querySelectorAll(BLOCKS).forEach((n) => {
      if (n.querySelector(BLOCKS)) return; // تجنّب التكرار في العناصر المتداخلة
      const t = n.textContent.replace(/\s+/g, " ").trim();
      if (t) parts.push(t);
    });
    const text = parts.length ? parts.join("\n") : body.textContent.replace(/[ \t]+/g, " ").trim();
    return { title, text };
  }

  NS.readEpub = async function (file) {
    const zip = await JSZip.loadAsync(file);

    const containerFile = zip.file("META-INF/container.xml");
    if (!containerFile) throw new Error("الملف ليس EPUB صالحًا (container.xml مفقود).");
    const container = parseXml(await containerFile.async("string"));
    const rootfile = byLocal(container, "rootfile")[0];
    if (!rootfile) throw new Error("تعذّر العثور على ملف OPF.");
    const opfPath = rootfile.getAttribute("full-path");
    const opfDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";

    const opf = parseXml(await zip.file(opfPath).async("string"));
    const title = (byLocal(opf, "title")[0] || {}).textContent || file.name.replace(/\.epub$/i, "");
    const author = (byLocal(opf, "creator")[0] || {}).textContent || "";

    const manifest = {};
    byLocal(opf, "item").forEach((it) => {
      manifest[it.getAttribute("id")] = {
        href: it.getAttribute("href"),
        type: it.getAttribute("media-type") || "",
        props: it.getAttribute("properties") || "",
      };
    });

    const chapters = [];
    for (const ref of byLocal(opf, "itemref")) {
      const item = manifest[ref.getAttribute("idref")];
      if (!item || !/x?html/i.test(item.type) || /\bnav\b/.test(item.props)) continue;

      const url = new URL(item.href, "http://h/" + opfDir);
      const path = decodeURIComponent(url.pathname.slice(1));
      const entry = zip.file(path);
      if (!entry) continue;

      const { title: ct, text } = extractChapter(await entry.async("string"));
      if (text.length < 150) continue; // غلاف/فهرس/صفحات فارغة
      chapters.push({ title: ct || `فصل ${chapters.length + 1}`, text });
    }

    if (!chapters.length) throw new Error("لم أجد نصًّا كافيًا داخل الكتاب.");
    return { title: title.trim(), author: author.trim(), chapters };
  };

  /* تقسيم الفصول إلى مقاطع بحجم تقريبي */
  NS.makeChunks = function (chapters, size) {
    const chunks = [];
    chapters.forEach((ch) => {
      let buf = "";
      const flush = () => {
        if (buf.trim().length >= 200) chunks.push({ chapter: ch.title, text: buf.trim() });
        buf = "";
      };
      ch.text.split("\n").forEach((para) => {
        let p = para;
        while (p.length > size) {
          let cut = p.lastIndexOf(" ", size);
          if (cut < size / 2) cut = size;
          if (buf) flush();
          buf = p.slice(0, cut);
          flush();
          p = p.slice(cut);
        }
        if (buf.length + p.length + 1 > size) flush();
        buf += (buf ? "\n" : "") + p;
      });
      flush();
    });
    return chunks;
  };
})();
