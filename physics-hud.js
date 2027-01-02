// Physics layer for Maxwell's Cat: memory (bits) counter, a thermometer per chamber,
// a pressure arrow on the moving wall, a science line per level briefing and a
// "what just happened" summary on the win screen.
// app.js only exposes window.__fqxiRefs and calls window.__fqxiPhysReset(level) on a new game.
// Set data-enabled="false" on the script tag to turn the whole layer off.
(function () {
  // ===== SHARE ADDRESS ======================================================================
  // The web address the share buttons (X, Facebook, LinkedIn) link to, on the win and lose
  // screens. Set it once the game has its final address, e.g. "https://example.com/fqxi/".
  // While it is empty, the address of the page the game is running on is used.
  var SHARE_URL = "";
  // ==========================================================================================
  var tag = document.currentScript;
  if (tag && tag.dataset.enabled === "false") return;

  var NS = "http://www.w3.org/2000/svg";
  var CFG = {
    TANK_LEFT: 160, TANK_RIGHT: 1190,      // inner tank edges (physics coords)
    THERMO_TOP: 262, THERMO_H: 130,        // thermometer tube
    THERMO_LEFT_X: 192, THERMO_RIGHT_X: 1158,
    ARROW_Y: 292,                          // pressure arrow height (top part of the wall)
    ARROW_SCALE: 320, ARROW_MAX: 120,
    T_HOT: 7 * 7, T_COLD: 4 * 4,           // v^2 of red / blue molecules (levels 1-2; 3-4 set below)
    SMOOTH: 0.08,
  };

  // ---- science text ---------------------------------------------------------------------
  var BRIEFING = {
    1: "Red molecules are hot (they move fast) and blue ones are cold (they move slowly). By opening the door only for the right molecules, you, the demon, make one side hot and the other cold without adding any energy. This is Maxwell's demon (1867).",
    2: "Hot gas pushes harder. As the fast molecules gather on the left, their pressure drives the partition like a piston. That is useful work, and it is what feeds the cat.",
    3: "A demon cannot sort what it has not measured. Molecules in the middle chamber show a ? and bounce off the doors until the cat ZAPS them: the zap measures the molecule and lets it through. Every zap and every door opening adds a bit to the cat's MEMORY. Blowing a molecule up costs energy, so the wall gets pushed back.",
    4: "Memory is not free. Every zap and every door opening is stored as a bit, and Landauer's principle says erasing one bit costs at least kT ln 2 of energy. Wiping the cat's memory costs at least as much as the work it gained, so the second law of thermodynamics survives.",
  };
  var WIN = {
    1: "You sorted hot from cold: the left chamber is now hot and the right one cold.",
    2: "The hot gas pushed the wall and did work, and that work fed the cat.",
    3: "With two doors you had to make even more decisions, and each one was recorded.",
    4: "You sorted the gas, extracted work and kept track of every decision.",
  };
  window.__fqxiScience = function (level) { return BRIEFING[level] || ""; };

  // ---- state ----------------------------------------------------------------------------
  var bits = 0, level = 1, prevL = false, prevR = false, prevZ = false, boom = null, kick = 0;
  window.__fqxiExplodeCost = 60; // how far an explosion pushes the wall back (px)
  window.__fqxiOnExplode = function (x, y) { boom = { x: x, y: y, t: performance.now() }; kick += window.__fqxiExplodeCost; booms++; };
  var tL = null, tR = null, dP = 0;
  // ---- efficiency score -----------------------------------------------------------------
  // work: 0-100, how far the wall has moved toward the sorted gas's pressure balance.
  // costs: each bit of memory and each explosion takes points off. Tune here.
  var SCORE = { BIT_COST_SINGLE: 2, BIT_COST_DOUBLE: 1, BOOM_COST: 10, SHAKE_COST: 1, TIME_BONUS: 20, STAR3: 65, STAR2: 40 };
  window.__fqxiScoreCfg = SCORE;
  var booms = 0, shakes = 0, prevS = false, work = 0, dblNow = false;
  function costNow() { return bits * (dblNow ? SCORE.BIT_COST_DOUBLE : SCORE.BIT_COST_SINGLE) + booms * SCORE.BOOM_COST + shakes * SCORE.SHAKE_COST; }
  window.__fqxiPhysReset = function (lvl) {
    bits = 0; level = lvl || 1; prevL = prevR = prevZ = false; boom = null; kick = 0; booms = 0; shakes = 0; prevS = false; work = 0; tL = tR = null; dP = 0;
    renderBits(false);
  };
  window.__fqxiBits = function () { return bits; };

  // ---- memory pill (DOM) ----------------------------------------------------------------
  var pill = null;
  function renderBits(flash) {
    if (!pill) return;
    pill.querySelector(".phys-bits-n").textContent = bits;
    pill.querySelector(".phys-bits-u").textContent = bits === 1 ? "bit" : "bits";
    if (flash) { pill.classList.remove("flash"); void pill.offsetWidth; pill.classList.add("flash"); }
  }
  function ensurePill() {
    var col = document.querySelector(".game-hud .hud-center-column");
    if (!col) { pill = null; return; }
    pill = col.querySelector(".phys-memory");
    if (!pill) {
      pill = document.createElement("div");
      pill.className = "phys-memory";
      pill.title = "Each door opening is one decision the demon must remember: one bit.";
      pill.innerHTML = 'Memory <span class="phys-bits-n">0</span> <span class="phys-bits-u">bits</span>';
      col.appendChild(pill);
      renderBits(false);
    }
    spill = col.querySelector(".phys-score");
    if (!spill) {
      spill = document.createElement("div");
      spill.className = "phys-score";
      spill.title = "Work the gas did on the wall, minus the cost of the demon's memory and of explosions.";
      spill.innerHTML = 'Score <span class="phys-score-n">0</span>';
      col.appendChild(spill);
    }
  }
  var spill = null, lastScore = null;
  function renderScore() {
    if (!spill) return;
    var v = Math.max(0, Math.round(work - costNow()));
    if (v !== lastScore) { spill.querySelector(".phys-score-n").textContent = v; lastScore = v; }
  }

  // ---- svg helpers ----------------------------------------------------------------------
  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function lerpColor(t) { // 0 = cold blue, 1 = hot red
    t = Math.max(0, Math.min(1, t));
    var stops = [[29, 78, 216], [59, 130, 246], [147, 51, 234], [219, 39, 119], [239, 35, 60]]; // vivid blue, blue, violet, magenta, red
    var x = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
    return "rgb(" + stops[i].map(function (v, j) { return Math.round(v + (stops[i + 1][j] - v) * f); }).join(",") + ")";
  }
  function makeThermo(parent, x) {
    var g = el("g", { class: "phys-thermo", "pointer-events": "none" }, parent);
    var top = CFG.THERMO_TOP, h = CFG.THERMO_H, w = 16, r = 15;
    el("rect", { x: x - w / 2 - 3, y: top - 3, width: w + 6, height: h + 6, rx: (w + 6) / 2, fill: "#334155" }, g);
    el("circle", { cx: x, cy: top + h + r - 4, r: r + 3, fill: "#334155" }, g);
    el("rect", { x: x - w / 2, y: top, width: w, height: h, rx: w / 2, fill: "#f8fafc" }, g);
    var col = el("rect", { class: "phys-col", x: x - w / 2 + 3, width: w - 6, rx: (w - 6) / 2 }, g);
    var bulb = el("circle", { class: "phys-bulb", cx: x, cy: top + h + r - 4, r: r }, g);
    for (var i = 1; i < 4; i++) el("line", { x1: x + w / 2 - 5, x2: x + w / 2, y1: top + (h * i) / 4, y2: top + (h * i) / 4, stroke: "#94a3b8", "stroke-width": 1.5 }, g);
    var label = el("text", { x: x, y: top + h + r + 30, "text-anchor": "middle", class: "phys-thermo-label" }, g);
    return { col: col, bulb: bulb, label: label, g: g };
  }
  function setThermo(t, v) { // v = mean v^2 or null when the chamber is empty
    var top = CFG.THERMO_TOP, h = CFG.THERMO_H;
    var f = v == null ? 0 : (v - CFG.T_COLD * 0.6) / (CFG.T_HOT - CFG.T_COLD * 0.6);
    f = Math.max(0.04, Math.min(1, f));
    var c = v == null ? "#cbd5e1" : lerpColor((v - CFG.T_COLD) / (CFG.T_HOT - CFG.T_COLD));
    var colH = (h - 6) * f;
    t.col.setAttribute("y", top + h - 3 - colH + 3);
    t.col.setAttribute("height", colH + 6);
    t.col.setAttribute("fill", c);
    t.bulb.setAttribute("fill", c);
    var k = v == null ? 0 : (v - CFG.T_COLD) / (CFG.T_HOT - CFG.T_COLD);
    t.label.textContent = v == null ? "EMPTY" : k > 0.7 ? "HOT" : k < 0.3 ? "COLD" : "WARM";
  }

  var layer = null, front = null, thermoL = null, thermoR = null, arrow = null;
  function ensureSvg(svg) {
    var particles = svg.querySelector(":scope > .particles-layer");
    if (!particles) return false;
    if (!layer || !layer.isConnected || layer.ownerSVGElement !== svg) {
      layer = el("g", { class: "phys-back" });
      svg.insertBefore(layer, particles);
      thermoL = makeThermo(layer, CFG.THERMO_LEFT_X);
      thermoR = makeThermo(layer, CFG.THERMO_RIGHT_X);
    }
    if (!front || !front.isConnected || front.ownerSVGElement !== svg) {
      var mech = svg.querySelector(":scope > .mech-layer");
      front = el("g", { class: "phys-front", "pointer-events": "none" });
      svg.insertBefore(front, mech ? mech.nextSibling : null);
      arrow = {
        g: el("g", {}, front),
      };
      arrow.shaft = el("line", { stroke: "#334155", "stroke-width": 11, "stroke-linecap": "round" }, arrow.g);
      arrow.shaftIn = el("line", { stroke: "#f59e0b", "stroke-width": 6, "stroke-linecap": "round" }, arrow.g);
      arrow.head = el("path", { fill: "#f59e0b", stroke: "#334155", "stroke-width": 2.5, "stroke-linejoin": "round" }, arrow.g);
      arrow.label = el("text", { class: "phys-arrow-label", "text-anchor": "middle" }, arrow.g);
      arrow.cost = el("text", { class: "phys-cost-label", "text-anchor": "middle", display: "none" }, front);
    }
    return true;
  }

  // ---- frame loop -----------------------------------------------------------------------
  function frame() {
    requestAnimationFrame(frame);
    var R = window.__fqxiRefs;
    var svg = document.querySelector('svg[viewBox="0 0 1280 720"]');
    ensurePill();
    if (!R || !svg || !ensureSvg(svg)) return;

    var playing = R.state === "PLAYING";
    var l = !!(R.leftGateOpen && R.leftGateOpen.current), r = !!(R.rightGateOpen && R.rightGateOpen.current);
    if (playing) {
      if (l && !prevL) { bits++; renderBits(true); }
      if (r && !prevR) { bits++; renderBits(true); }
    }
    var z = !!(R.zapping && R.zapping.current);
    if (playing && R.doubleGate && z && !prevZ) { bits++; renderBits(true); }
    // Shake (slap): app.js puts .shake-effect on the board while it runs; count each start.
    var sh = !!document.querySelector(".shake-effect");
    if (playing && sh && !prevS) shakes++;
    prevL = l; prevR = r; prevZ = z; prevS = sh;
    if (kick > 0 && R.wallX) { var step = Math.min(3, kick); R.wallX.current -= step; kick -= step; }

    var dbl = R.doubleGate;
    CFG.T_HOT = dbl ? 7.5 * 7.5 : 7 * 7; CFG.T_COLD = dbl ? 5 * 5 : 4 * 4;
    var center = 675 + (R.wallX ? R.wallX.current : 0);
    var half = dbl ? 100 : 0;
    var wallL = center - half, wallR = center + half;
    var sL = 0, nL = 0, sR = 0, nR = 0;
    var ps = (R.particles && R.particles.current) || [];
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i], v2 = p.vx * p.vx + p.vy * p.vy;
      if (p.x < wallL) { sL += v2; nL++; } else if (p.x > wallR) { sR += v2; nR++; }
    }
    // "?" on unmeasured molecules in the zap zone: a child of the molecule's own node, so it
    // moves with it in the same frame. Same test the game uses to pick the plain icon.
    var nodes = svg.querySelectorAll(".particles-layer .particle-node");
    for (var q = 0; q < nodes.length; q++) {
      var nd = nodes[q], pq = nd.__data__, m = nd.querySelector(".phys-q");
      var on = !!(dbl && pq && pq.inZone && !pq.measured);
      if (on && !m) { m = el("text", { class: "phys-q", "text-anchor": "middle", x: 0, y: 11 }, nd); m.textContent = "?"; }
      if (m) { if (on) m.removeAttribute("display"); else m.setAttribute("display", "none"); }
    }
    dblNow = !!dbl;
    var sRed = 0, sAll = 0;
    for (var w = 0; w < ps.length; w++) { var v2w = ps[w].vx * ps[w].vx + ps[w].vy * ps[w].vy; sAll += v2w; if (ps[w].type === "RED") sRed += v2w; }
    var weq = sAll > 0 ? CFG.TANK_LEFT + half + (CFG.TANK_RIGHT - CFG.TANK_LEFT - 2 * half) * sRed / sAll - 675 : 0;
    if (R.state === "PLAYING") work = weq > 1 ? Math.max(0, Math.min(100, 100 * (R.wallX ? R.wallX.current : 0) / weq)) : 0;
    if (R.state === "PLAYING" || R.state === "WIN_ANIMATION") work = R.state === "WIN_ANIMATION" ? 100 : work;
    renderScore();
    var mL = nL ? sL / nL : null, mR = nR ? sR / nR : null;
    tL = mL == null ? null : tL == null ? mL : tL + (mL - tL) * CFG.SMOOTH;
    tR = mR == null ? null : tR == null ? mR : tR + (mR - tR) * CFG.SMOOTH;
    setThermo(thermoL, tL);
    setThermo(thermoR, tR);

    if (boom && performance.now() - boom.t < 1400) {
      var a = (performance.now() - boom.t) / 1400;
      arrow.cost.removeAttribute("display");
      arrow.cost.setAttribute("x", boom.x); arrow.cost.setAttribute("y", boom.y - 50 - a * 40);
      arrow.cost.setAttribute("opacity", 1 - a * a);
      arrow.cost.textContent = "-ENERGY";
    } else arrow.cost.setAttribute("display", "none");

    // 2D ideal gas: P = N<v^2>/2 / area; the chambers share a height, so compare sum(v^2)/width.
    var pL = sL / Math.max(40, wallL - CFG.TANK_LEFT), pR = sR / Math.max(40, CFG.TANK_RIGHT - wallR);
    dP += (pL - pR - dP) * CFG.SMOOTH;
    var len = Math.max(-CFG.ARROW_MAX, Math.min(CFG.ARROW_MAX, dP * CFG.ARROW_SCALE));
    var show = Math.abs(len) > 14 && R.state !== "WON";
    if (show) arrow.g.removeAttribute("display"); else arrow.g.setAttribute("display", "none");
    if (show) {
      var dir = len > 0 ? 1 : -1, x0 = center + dir * (half + 14), x1 = x0 + len, y = CFG.ARROW_Y;
      [arrow.shaft, arrow.shaftIn].forEach(function (s) {
        s.setAttribute("x1", x0); s.setAttribute("x2", x1 - dir * 8); s.setAttribute("y1", y); s.setAttribute("y2", y);
      });
      arrow.head.setAttribute("d", "M" + (x1 + dir * 10) + "," + y + " L" + (x1 - dir * 10) + "," + (y - 13) + " L" + (x1 - dir * 10) + "," + (y + 13) + " Z");
      arrow.label.setAttribute("x", x0 + dir * 2);
      arrow.label.setAttribute("text-anchor", dir > 0 ? "start" : "end");
      arrow.label.setAttribute("y", y - 16);
      arrow.label.textContent = "PRESSURE";
    }
  }
  requestAnimationFrame(frame);

  // ---- win screen summary ---------------------------------------------------------------
  function wrapPopup() {
    var EP = window.EndPopup;
    if (!EP || EP.__phys) return;
    var orig = EP.render;
    EP.render = function (container, opts) {
      // Mark any popup already in the container, so we wait for the freshly rendered one.
      var olds = container.querySelectorAll(".modern-popup-body");
      for (var oi = 0; oi < olds.length; oi++) olds[oi].dataset.physOld = "1";
      orig.call(EP, container, opts);
      if (!opts) return;
      if (!opts.won) {
        (function lose(n) {
          var b = container.querySelector(".modern-popup-body:not([data-phys-old])");
          if (!b) { if (n < 60) setTimeout(function () { lose(n + 1); }, 50); return; }
          var lb = document.createElement("div");
          lb.className = "phys-badge";
          lb.innerHTML = '<span class="phys-badge-label">SCORE</span><span class="phys-badge-num">' + Math.max(0, Math.round(work - costNow())) + "</span>";
          placeBadge(b, lb);
          setShareLinks(b, GC.loseText || "Can you sort hot from cold? Try Cat Deamon, a game about Maxwell's demon! #PhysicsGame #MaxwellsDemon", false);
        })(0);
        return;
      }
      var used = bits, lvl = opts.level || level, tries = 0;
      var clock = document.querySelector(".clock-number"), left = clock ? parseInt(clock.textContent, 10) || 0 : 0;
      var total = window.__fqxiGameDuration || 180;
      var eff = Math.max(0, Math.min(100, Math.round(100 - costNow())));
      var bonus = Math.round(SCORE.TIME_BONUS * Math.min(1, left / total));
      var final = Math.max(0, Math.round(100 - costNow() + bonus));
      var stars = eff >= SCORE.STAR3 ? 3 : eff >= SCORE.STAR2 ? 2 : 1;
      (function add() {
        var body = container.querySelector(".modern-popup-body:not([data-phys-old])");
        if (!body) { if (tries++ < 60) setTimeout(add, 50); return; }
        if (body.parentNode.querySelector(".phys-summary")) return;
        var box = document.createElement("div");
        box.className = "phys-summary";
        box.innerHTML = '<p class="phys-final">Your demon was ' + eff + "% efficient" + (bonus ? " &middot; +" + bonus + " time bonus" : "") + "</p>" +
          (shakes ? "<p>You shook the box " + shakes + " time" + (shakes === 1 ? "" : "s") + " (-" + shakes * SCORE.SHAKE_COST + " point" + (shakes * SCORE.SHAKE_COST === 1 ? "" : "s") + ").</p>" : "") +
          "<p>" + (WIN[lvl] || "") + "</p><p><b>You used " + used + " bit" + (used === 1 ? "" : "s") +
          " of memory.</b> Erasing " + (used === 1 ? "it" : "them") + " costs at least " + used +
          " &times; kT&nbsp;ln&nbsp;2 of energy, at least as much as the cat gained, so even a perfect demon cannot beat the second law. In the game, fewer bits and no explosions make a smarter demon.</p>";
        body.parentNode.insertBefore(box, body.nextSibling);
        // Big score badge on the splash art, under the title.
        var badge = document.createElement("div");
        badge.className = "phys-badge";
        badge.innerHTML = '<span class="phys-badge-label">SCORE</span><span class="phys-badge-num">' + final + "</span>" +
          '<span class="phys-badge-stars">' + "&#9733;".repeat(stars) + '<span class="off">' + "&#9733;".repeat(3 - stars) + "</span></span>";
        placeBadge(body, badge);
        shareScore(body, final, stars, lvl);
      })();
    };
    EP.__phys = true;
  }
  // Share links carry the score. X and LinkedIn take the text in the URL; Facebook only takes a
  // link, so its button also copies the text for the player to paste.
  // The score badge sits at the top of the button column, so it shares the buttons' width.
  function placeBadge(body, badge) {
    var old = body.querySelector(".phys-badge"); if (old) old.remove();
    var col = body.querySelector(".modern-overlay-buttons");
    if (col) col.insertBefore(badge, col.firstChild); else body.appendChild(badge);
  }
  var GC = window.GAME_CONFIG || {};   // game-config.js, made from site.config.json
  function shareUrl() { return GC.shareUrl || SHARE_URL || (location.origin + location.pathname); }
  function shareScore(body, final, stars, lvl) {
    var starTxt = "\u2B50".repeat(stars);
    var msg = GC.winText || "I played Cat Deamon and scored {{score}} {{stars}} on level {{level}}! Can you build a smarter demon? #PhysicsGame #MaxwellsDemon";
    setShareLinks(body, msg.split("{{score}}").join(final).split("{{stars}}").join(starTxt).split("{{level}}").join(lvl), true);
  }
  function setShareLinks(body, msg, copyOnFb) {
    var url = shareUrl(), enc = encodeURIComponent;
    var links = body.querySelectorAll(".popup-share-link");
    var icons = GC.splashIcons || {}, shares = 0, profiles = 0;
    for (var i = 0; i < links.length; i++) {
      var a = links[i], k = (a.getAttribute("aria-label") || "").toLowerCase();
      // Each icon is "share", a full profile address, or empty (hidden).
      var id = k.indexOf("linkedin") >= 0 ? "linkedin" : k.indexOf("facebook") >= 0 ? "facebook" : "x";
      var set = id in icons ? icons[id] : "share";
      if (!set) { a.remove(); continue; }
      if (set !== "share") {
        a.href = set; profiles++;
        a.setAttribute("aria-label", "Our " + { x: "X", facebook: "Facebook", linkedin: "LinkedIn" }[id] + " page");
        continue;
      }
      shares++;
      if (k.indexOf(" x") >= 0) a.href = "https://twitter.com/intent/tweet?text=" + enc(msg) + "&url=" + enc(url);
      else if (k.indexOf("linkedin") >= 0) a.href = "https://www.linkedin.com/feed/?shareActive=true&text=" + enc(msg + " " + url);
      else if (k.indexOf("facebook") >= 0) {
        a.href = "https://www.facebook.com/sharer/sharer.php?u=" + enc(url) + "&quote=" + enc(msg);
        if (copyOnFb) a.addEventListener("click", function () {
          try { navigator.clipboard.writeText(msg + " " + url); } catch (e) {}
          toast(body, "Score message copied. Paste it into your post!");
        });
      }
    }
    var labels = body.querySelectorAll(".popup-share-title, .popup-share-label");
    for (var j = 0; j < labels.length; j++) {
      if (!shares && !profiles) labels[j].remove();
      else if (!shares) labels[j].textContent = "Follow us on Social Media:";
    }
  }
  // The game's own share buttons (menu / HUD) are hard-coded in app.js and the popup template;
  // point them at shareUrl() too.
  function fixShareLinks() {
    var url = shareUrl(), links = document.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) {
      var l = links[i], h = l.getAttribute("href");
      if (l.dataset.physUrl === url) continue;
      if (h.indexOf("maxwellscat.game") >= 0) h = h.split("https://maxwellscat.game").join(url);
      else if (h.indexOf("twitter.com/intent/tweet") >= 0 && h.indexOf("url=") < 0) h += "&url=" + encodeURIComponent(url);
      else continue;
      l.setAttribute("href", h); l.dataset.physUrl = url;
    }
  }
  setInterval(fixShareLinks, 1000);
  function toast(body, text) {
    var t = body.querySelector(".phys-toast");
    if (!t) { t = document.createElement("div"); t.className = "phys-toast"; body.appendChild(t); }
    t.textContent = text; t.classList.add("on");
    clearTimeout(t.__h); t.__h = setTimeout(function () { t.classList.remove("on"); }, 3500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wrapPopup);
  else wrapPopup();
  setTimeout(wrapPopup, 1000);
})();
