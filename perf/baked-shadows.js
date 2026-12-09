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

  window.__fqxiShadow = { apply, prebake };
})();
