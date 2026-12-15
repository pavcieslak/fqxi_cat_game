// Mobile web app helpers for Maxwell's Cat.
//
// 1. FULL SCREEN: on phones and tablets, pressing "Initialize Experiment" (Play) switches the
//    browser to full screen (also the Play / Levels buttons on the intro screen) and locks landscape where the browser allows it (Chrome on Android).
//    iPhone Safari does not allow this; there the game simply keeps running as before.
//    Installed to the home screen (manifest.webmanifest) the game already opens full screen.
//
// 2. HAPTICS (vibration): short buzzes when game sounds play (gate, zap, shake, explosion,
//    win, lose). Works on Android phones; iPhones have no vibration for web pages, so nothing
//    happens there. Turn it off with HAPTICS = false below, or tune the patterns (milliseconds).
//
// To turn this whole file off, set data-enabled="false" on its <script> tag in index.html.
(function () {
  if (document.currentScript?.dataset.enabled === "false") return;

  // ===== SETTINGS ===========================================================================
  var FULLSCREEN_ON_PLAY = true;
  var HAPTICS = true;
  var PATTERNS = [                      // sound file name  ->  vibration pattern
    [/1523-preview/, 15],               // gate opens
    [/zapp/, 25],                       // zap
    [/2151-preview/, 60],               // shake
    [/explosion/, [80, 40, 140]],       // molecule explodes
    [/funny-fanfare/, [40, 60, 40, 60, 160]], // win
    [/Sorry_You_Lost/, [220, 100, 220]],      // lose
  ];
  // ==========================================================================================

  var touchDevice = window.matchMedia("(pointer: coarse)").matches;

  // ---- full screen + landscape on Play ----
  function goFullscreen() {
    var el = document.documentElement;
    var inApp = window.matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches;
    if (inApp || document.fullscreenElement || !el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: "hide" })
      .then(function () {
        if (screen.orientation && screen.orientation.lock) return screen.orientation.lock("landscape");
      })
      .catch(function () {}); // not allowed here (e.g. iPhone): carry on normally
  }
  if (FULLSCREEN_ON_PLAY && touchDevice) {
    document.addEventListener("click", function (e) {
      if (e.target && e.target.closest && e.target.closest(".start-game-btn, .intro-btn-play, .intro-btn-levels")) goFullscreen();
    }, true);
  }

  // ---- haptics, driven by the game's own sounds ----
  if (HAPTICS && navigator.vibrate) {
    var haptic = function (src) {
      for (var i = 0; i < PATTERNS.length; i++) {
        if (PATTERNS[i][0].test(src)) { try { navigator.vibrate(PATTERNS[i][1]); } catch (e) {} break; }
      }
    };
    window.__fqxiHaptic = haptic;   // used by sfx.js, which plays sounds without <audio>
    var play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      haptic(this.src || this.currentSrc || "");
      return play.apply(this, arguments);
    };
  }
})();
