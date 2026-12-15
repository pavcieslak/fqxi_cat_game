// Fast game sound effects for Maxwell's Cat.
//
// The game used to change the src of a shared <audio> element every time a sound played, so the
// browser had to reload and decode the file on each gate press, which caused a noticeable delay
// (worst for the gate and shake sounds, which still come from mixkit's website).
// This file loads every sound effect once when the game starts, decodes it into memory (Web Audio)
// and plays it instantly. Silence at the start of a file is skipped automatically.
// If a file can't be decoded (for example a website that blocks it), a ready-loaded <audio>
// element is used instead, which is still much faster than before. Music is not touched.
//
// To turn this off (back to the old behaviour), set data-enabled="false" on its <script> tag.
(function () {
  if (document.currentScript && document.currentScript.dataset.enabled === "false") return;

  // ===== SETTINGS ===========================================================================
  var TRIM_SILENCE = true;     // skip quiet lead-in at the start of each sound
  var SILENCE_LEVEL = 0.02;    // what counts as "quiet" (0..1)
  var MAX_TRIM_S = 0.4;        // never skip more than this many seconds
  // ==========================================================================================

  var ctx = null, bufs = {}, lead = {}, pools = {}, preloaded = false;

  function getCtx() {
    if (!ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (C) { try { ctx = new C({ latencyHint: "interactive" }); } catch (e) { try { ctx = new C(); } catch (e2) {} } }
    }
    return ctx;
  }
  function pool(url) {
    if (pools[url]) return pools[url];
    var p = { i: 0, els: [] };
    for (var k = 0; k < 4; k++) {
      var a = new Audio(); a.preload = "auto"; a.src = url;
      try { a.load(); } catch (e) {}
      p.els.push(a);
    }
    return (pools[url] = p);
  }
  function findLead(b) {
    if (!TRIM_SILENCE) return 0;
    var n = Math.min(b.length, Math.floor(MAX_TRIM_S * b.sampleRate)), ch = [];
    for (var c = 0; c < b.numberOfChannels; c++) ch.push(b.getChannelData(c));
    for (var i = 0; i < n; i++)
      for (var c2 = 0; c2 < ch.length; c2++)
        if (Math.abs(ch[c2][i]) > SILENCE_LEVEL) return Math.max(0, i / b.sampleRate - 0.005);
    return 0;
  }
  function load(url) {
    if (url in bufs) return;
    bufs[url] = null;
    var c = getCtx();
    if (!c) { pool(url); return; }
    fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(function (ab) { return new Promise(function (res, rej) { c.decodeAudioData(ab, res, rej); }); })
      .then(function (b) { lead[url] = findLead(b); bufs[url] = b; })
      .catch(function () { bufs[url] = false; pool(url); });
  }
  function preloadAll(ds) {
    if (preloaded || !ds) return;
    preloaded = true;
    for (var k in ds) if (k !== "MUSIC" && ds[k] && ds[k].url) load(ds[k].url);
  }
  // Browsers only allow sound after the first tap / key press.
  function unlock() { var c = getCtx(); if (c && c.state === "suspended") c.resume().catch(function () {}); }
  ["pointerdown", "touchstart", "keydown"].forEach(function (ev) {
    document.addEventListener(ev, unlock, { capture: true, passive: true });
  });

  // Called by app.js: __fqxiSfx(sound, allSounds). Returns true when it played the sound.
  window.__fqxiSfx = function (s, ds) {
    preloadAll(ds);
    if (!s || !s.url) return false;
    var url = s.url, c = ctx, b = bufs[url];
    load(url);
    if (c && b) {
      if (c.state === "suspended") c.resume().catch(function () {});
      var src = c.createBufferSource(), g = c.createGain();
      src.buffer = b; src.loop = !!s.loop; g.gain.value = s.volume;
      src.connect(g); g.connect(c.destination);
      src.start(0, lead[url] || 0);
      if (window.__fqxiHaptic) window.__fqxiHaptic(url);
      return true;
    }
    var p = pool(url), a = p.els[p.i++ % p.els.length];   // haptics come via mobile-app.js's play() hook here
    a.volume = s.volume; a.loop = !!s.loop;
    try { a.currentTime = 0; } catch (e) {}
    var pr = a.play(); if (pr && pr.catch) pr.catch(function () {});
    return true;
  };
})();
