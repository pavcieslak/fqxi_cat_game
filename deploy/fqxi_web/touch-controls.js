// Phone touch fixes for the in-game buttons (gate, info, shake, zap).
//
// 1. The game listens to touchstart, but the browser still sent its own "mouse click" a moment
//    after each tap. On the "i" button that click landed on the briefing that had just opened and
//    closed it again (or pressed its Play button). On the gate buttons it could press and release
//    the gate a second time. Cancelling the touch here stops those extra clicks.
// 2. Holding a button and sliding the finger a little no longer scrolls/zooms the page or opens
//    the long-press menu (which could leave a gate stuck open or never opened).
// 3. Optional: MIN_OPEN_MS > 0 keeps a tapped gate open at least that long (off by default:
//    it made the gate feel late). Hold = open, release = close, as before.
//
// To turn this off, set data-enabled="false" on its <script> tag in index.html.
(function () {
  if (document.currentScript && document.currentScript.dataset.enabled === "false") return;

  var MIN_OPEN_MS = 0;   // 0 = gate closes the moment the finger lifts (250 felt laggy)
  var TOUCH_BUTTONS = ".mobile-controls .btn-gate, .mobile-controls .btn-info, .mobile-controls .btn-shake, .mobile-controls .btn-zap";

  var style = document.createElement("style");
  style.textContent = TOUCH_BUTTONS.split(", ").join(",") +
    "{touch-action:none;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}";
  document.head.appendChild(style);

  function findBtn(e) { return e.target && e.target.closest ? e.target.closest(TOUCH_BUTTONS) : null; }
  function gateRef(btn) {
    var refs = window.__fqxiRefs;
    if (!refs || !btn.classList.contains("btn-gate")) return null;
    return btn.closest(".controls-group.right") ? refs.rightGateOpen : refs.leftGateOpen;
  }

  var pressed = new WeakMap(); // gate button -> time the touch started

  // Not passive, so preventDefault works (React's own touchstart listener is passive).
  window.addEventListener("touchstart", function (e) {
    var btn = findBtn(e);
    if (!btn) return;
    if (e.cancelable) e.preventDefault();
    if (btn.classList.contains("btn-gate")) pressed.set(btn, performance.now());
  }, { capture: true, passive: false });

  function release(e) {
    var btn = findBtn(e);
    if (!btn || !btn.classList.contains("btn-gate")) return;
    var start = pressed.get(btn), ref = gateRef(btn);
    if (start == null || !ref) return;
    var left = MIN_OPEN_MS - (performance.now() - start);
    if (e.type === "touchcancel" || left > 0) {
      // Close it ourselves (after the minimum time) instead of letting the game close it now.
      if (e.type === "touchend") e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      setTimeout(function () { if (pressed.get(btn) === start) { ref.current = false; pressed.delete(btn); } }, Math.max(0, left));
    } else {
      pressed.delete(btn);
    }
  }
  window.addEventListener("touchend", release, { capture: true, passive: false });
  window.addEventListener("touchcancel", release, { capture: true, passive: false });
})();
