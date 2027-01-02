// Performance helper: "bakes" CSS drop-shadow / glow filters into the sprite images.
//
// Why: the game draws everything in one <svg>. Particles move every frame, so the browser
// repaints the whole SVG every frame, and every element with a CSS `filter: drop-shadow(...)`
// (16 particles, the cat, the bucket, explosions) re-runs a blur each frame. That was the
// biggest per-frame cost. Here the same shadow is drawn once into a canvas (same blur math:
// sigma = blur / 2, same offset and colour) and the SVG <image> shows that pre-made picture
// with no filter, so it looks the same but costs almost nothing to redraw.
//
// Until a baked image is ready, the element keeps the original image + CSS filter, so nothing
// ever disappears or changes look. If baking fails (old browser, etc.) the original stays.
//
// Usage from app.js:
//   window.__fqxiShadow.apply(imageNode, url, x, y, width, height, "drop-shadow(0 4px 6px rgba(0,0,0,0.3))")
//   window.__fqxiShadow.prebake([url, ...], width, height, filterCss)
//   Sprite sheets (see the "sprite sheets" part below):
//   window.__fqxiShadow.cell(imageNode, url, x, y, width, height, css, cellX, cellY, cellW, cellH)
//   window.__fqxiShadow.prebakeCells([url, ...], width, height, css, cellW, cellH)
(function () {
  const cache = new Map(); // key -> { ready, href, pad, img }

  function parse(css) {
    const m = /drop-shadow\(\s*(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+([\d.]+)(?:px)?\s+(.+)\)\s*$/.exec(css);
    if (!m) return null;
    return { dx: +m[1], dy: +m[2], blur: +m[3], color: m[4].trim() };
  }

  function bake(url, w, h, css) {
    const key = url + "|" + w + "|" + h + "|" + css;
    let entry = cache.get(key);
    if (entry) return entry;
    entry = { ready: false, href: url, pad: 0, img: null };
    cache.set(key, entry);

    const s = parse(css);
    if (!s || typeof document === "undefined") return entry;

    const src = new Image();
    src.src = url;
    src
      .decode()
      .then(() => {
        const nw = src.naturalWidth, nh = src.naturalHeight;
        if (!nw || !nh) throw new Error("empty image");
        // Enough room for the blur (3 sigma = 1.5 * blur) plus the offset.
        const pad = Math.ceil(s.blur * 2 + Math.max(Math.abs(s.dx), Math.abs(s.dy)));
        const dpr = window.devicePixelRatio || 1;
        // Keep at least the source image's own resolution so sprites stay just as sharp.
        const scale = Math.min(4, Math.max(1, dpr, nw / w, nh / h));
        const cw = Math.round((w + 2 * pad) * scale);
        const ch = Math.round((h + 2 * pad) * scale);
        const sx = cw / (w + 2 * pad), sy = ch / (h + 2 * pad);

        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.shadowColor = s.color;
        ctx.shadowOffsetX = s.dx * sx;
        ctx.shadowOffsetY = s.dy * sy;
        ctx.shadowBlur = s.blur * (sx + sy) / 2; // canvas: sigma = shadowBlur / 2, same as CSS

        // Same placement as SVG <image> preserveAspectRatio="xMidYMid meet" (the default).
        const ar = nw / nh;
        let dw = w, dh = h;
        if (w / h > ar) dw = h * ar; else dh = w / ar;
        const ix = pad + (w - dw) / 2, iy = pad + (h - dh) / 2;
        ctx.drawImage(src, ix * sx, iy * sy, dw * sx, dh * sy);

        return new Promise((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve({ b, pad }) : reject(new Error("toBlob failed"))), "image/png")
        );
      })
      .then(({ b, pad }) => {
        const href = URL.createObjectURL(b);
        const img = new Image();
        img.src = href;
        return img.decode().then(() => {
          entry.img = img; // keep it referenced so the decoded bitmap stays cached
          entry.href = href;
          entry.pad = pad;
          entry.ready = true;
        });
      })
      .catch(() => {
        /* keep the original image + CSS filter */
      });
    return entry;
  }

  // Sets href/x/y/width/height/filter on an SVG <image>, only touching the DOM when
  // something actually changed (most frames nothing does).
  function apply(node, url, x, y, w, h, css) {
    if (!node) return;
    const e = bake(url, w, h, css);
    const stamp = url + "|" + x + "|" + y + "|" + w + "|" + h + "|" + css + "|" + e.ready;
    if (node.__fqxiShadowStamp === stamp) return;
    node.__fqxiShadowStamp = stamp;
    if (e.ready) {
      const p = e.pad;
      node.setAttribute("href", e.href);
      node.setAttribute("x", x - p);
      node.setAttribute("y", y - p);
      node.setAttribute("width", w + 2 * p);
      node.setAttribute("height", h + 2 * p);
      node.style.filter = "none";
    } else {
      node.setAttribute("href", url);
      node.setAttribute("x", x);
      node.setAttribute("y", y);
      node.setAttribute("width", w);
      node.setAttribute("height", h);
      node.style.filter = css;
    }
  }

  function prebake(urls, w, h, css) {
    for (const u of urls) bake(u, w, h, css);
  }

  // ---- sprite sheets: one small baked image per frame ------------------------------------
  // Why: the cat sheets are 3078x2565 PNGs (30 MB each once decoded). Showing one frame by
  // clipping the whole baked sheet made the GPU keep (and every so often re-decode, up to
  // ~150 ms) the full 30 MB picture, and baking a whole sheet stalled the main thread for
  // ~100 ms. That is what made the game hitch "sometimes" and the molecules jump. Here every
  // frame is cut out of the sheet once, with the same shadow and at the same resolution, in a
  // background worker, so the main thread never stalls and the GPU only ever handles one
  // frame-sized picture. Until a frame is ready, the original sheet + CSS filter is shown, so
  // nothing changes look.
  const sheets = new Map(); // key -> { cells: [href], imgs: [Image] }
  const queue = [];
  let busy = false, worker = null, workerFailed = false, jobId = 0;
  const waiting = new Map();

  // Cuts cell (c, r) of a w x h sheet box (SVG units) into its own PNG, shadow included.
  const CUT_SRC = `async function cut(src, scale, w, h, cw, ch, c, r, sh) {
    const nw = src.naturalWidth || src.width, nh = src.naturalHeight || src.height;
    const W = Math.round(cw * scale), H = Math.round(ch * scale);
    const cv = typeof document === "undefined" ? new OffscreenCanvas(W, H)
      : Object.assign(document.createElement("canvas"), { width: W, height: H });
    const ctx = cv.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const sx = W / cw, sy = H / ch;
    ctx.shadowColor = sh.color;
    ctx.shadowOffsetX = sh.dx * sx;
    ctx.shadowOffsetY = sh.dy * sy;
    ctx.shadowBlur = sh.blur * (sx + sy) / 2;
    // Same placement as SVG <image> preserveAspectRatio="xMidYMid meet" over the sheet box.
    const ar = nw / nh;
    let dw = w, dh = h;
    if (w / h > ar) dw = h * ar; else dh = w / ar;
    const ix = (w - dw) / 2, iy = (h - dh) / 2;
    // Draw this cell plus a margin wide enough for the blur and offset, so the pixels
    // (including shadow that spills in from a neighbouring frame) match the whole-sheet bake.
    const m = sh.blur * 2 + Math.max(Math.abs(sh.dx), Math.abs(sh.dy)) + 2;
    const x0 = Math.max(ix, c * cw - m), x1 = Math.min(ix + dw, (c + 1) * cw + m);
    const y0 = Math.max(iy, r * ch - m), y1 = Math.min(iy + dh, (r + 1) * ch + m);
    if (x1 > x0 && y1 > y0) {
      const kx = nw / dw, ky = nh / dh;
      ctx.drawImage(src, (x0 - ix) * kx, (y0 - iy) * ky, (x1 - x0) * kx, (y1 - y0) * ky,
        (x0 - c * cw) * sx, (y0 - r * ch) * sy, (x1 - x0) * sx, (y1 - y0) * sy);
    }
    return cv.convertToBlob ? cv.convertToBlob({ type: "image/png" })
      : new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/png"));
  }`;
  const WORKER_SRC = CUT_SRC + `
    onmessage = async (e) => {
      const { id, url, dpr, w, h, cw, ch, cols, rows, sh } = e.data;
      try {
        const bmp = await createImageBitmap(await (await fetch(url)).blob());
        const scale = Math.min(4, Math.max(1, dpr, bmp.width / w, bmp.height / h));
        for (let i = 0; i < cols * rows; i++) {
          const b = await cut(bmp, scale, w, h, cw, ch, i % cols, Math.floor(i / cols), sh);
          postMessage({ id, i, b });
        }
        bmp.close();
        postMessage({ id, done: true });
      } catch (err) { postMessage({ id, error: String(err) }); }
    };`;
  const cutMain = new Function(CUT_SRC + "; return cut;")();

  function getWorker() {
    if (worker || workerFailed) return worker;
    try {
      if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") throw 0;
      worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" })));
      worker.onmessage = (e) => { const f = waiting.get(e.data.id); if (f) f(e.data); };
      worker.onerror = () => { workerFailed = true; worker = null; for (const [id, f] of [...waiting]) f({ id, error: "worker" }); };
    } catch (e) { workerFailed = true; worker = null; }
    return worker;
  }

  function sheetKey(url, w, h, css, cw, ch) { return url + "|" + w + "|" + h + "|" + css + "|" + cw + "|" + ch; }

  function prebakeCells(urls, w, h, css, cw, ch) {
    const sh = parse(css);
    if (!sh || typeof document === "undefined") return;
    for (const url of urls) {
      const key = sheetKey(url, w, h, css, cw, ch);
      if (sheets.has(key)) continue;
      const entry = { cells: [], imgs: [] };
      sheets.set(key, entry);
      queue.push({ entry, url, w, h, cw, ch, sh });
    }
    pump();
  }

  function addCell(entry, i, blob) {
    const href = URL.createObjectURL(blob);
    const img = new Image();
    img.src = href;
    // keep the Image referenced so the decoded frame stays cached
    return img.decode().then(() => { entry.imgs[i] = img; entry.cells[i] = href; }).catch(() => {});
  }

  function pump() {
    if (busy || !queue.length) return;
    busy = true;
    const job = queue.shift();
    const next = () => { busy = false; setTimeout(pump, 0); };
    const abs = new URL(job.url, location.href).href;
    const cols = Math.round(job.w / job.cw), rows = Math.round(job.h / job.ch);
    const dpr = window.devicePixelRatio || 1;

    const mainThread = () => {
      // Fallback (no worker / OffscreenCanvas): one frame per task so play never freezes.
      const src = new Image();
      src.src = abs;
      (src.decode ? src.decode() : new Promise((r) => (src.onload = r))).then(() => {
        const scale = Math.min(4, Math.max(1, dpr, src.naturalWidth / job.w, src.naturalHeight / job.h));
        let i = 0;
        (function step() {
          if (i >= cols * rows) { src.src = ""; next(); return; }
          const k = i++;
          if (job.entry.cells[k]) { setTimeout(step, 0); return; }
          cutMain(src, scale, job.w, job.h, job.cw, job.ch, k % cols, Math.floor(k / cols), job.sh)
            .then((b) => addCell(job.entry, k, b)).catch(() => {}).then(() => setTimeout(step, 16));
        })();
      }).catch(next);
    };

    const wk = getWorker();
    if (!wk) { mainThread(); return; }
    const id = ++jobId;
    const pending = [];
    waiting.set(id, (d) => {
      if (d.b) { pending.push(addCell(job.entry, d.i, d.b)); return; }
      waiting.delete(id);
      Promise.all(pending).then(d.error ? mainThread : next);
    });
    wk.postMessage({ id, url: abs, dpr, w: job.w, h: job.h, cw: job.cw, ch: job.ch, cols, rows, sh: job.sh });
  }

  // Shows the frame of a sprite sheet whose cell sits at (cx, cy, cw, ch). url, x, y, w, h, css
  // are the same arguments apply() takes for the whole (offset) sheet.
  function cell(node, url, x, y, w, h, css, cx, cy, cw, ch) {
    if (!node) return;
    const key = sheetKey(url, w, h, css, cw, ch);
    if (!sheets.has(key)) prebakeCells([url], w, h, css, cw, ch);
    const entry = sheets.get(key);
    const cols = Math.round(w / cw);
    const i = Math.round((cy - y) / ch) * cols + Math.round((cx - x) / cw);
    const href = entry && entry.cells[i];
    const stamp = href ? "c|" + href + "|" + cx + "|" + cy + "|" + cw + "|" + ch
      : "s|" + url + "|" + x + "|" + y + "|" + w + "|" + h + "|" + css;
    if (node.__fqxiShadowStamp === stamp) return;
    node.__fqxiShadowStamp = stamp;
    if (href) {
      node.setAttribute("href", href);
      node.setAttribute("x", cx);
      node.setAttribute("y", cy);
      node.setAttribute("width", cw);
      node.setAttribute("height", ch);
      node.style.filter = "none";
    } else {
      node.setAttribute("href", url);
      node.setAttribute("x", x);
      node.setAttribute("y", y);
      node.setAttribute("width", w);
      node.setAttribute("height", h);
      node.style.filter = css;
    }
  }

  // cellsReady(): how many sheet frames are cut so far, out of how many (for checking only).
  function cellsReady() { let n = 0, all = 0; for (const [k, e] of sheets) { const [, w, h, , cw, ch] = k.split("|"); all += Math.round(w / cw) * Math.round(h / ch); n += e.cells.filter(Boolean).length; } return n + "/" + all; }

  window.__fqxiShadow = { apply, prebake, prebakeCells, cell, cellsReady };
})();
