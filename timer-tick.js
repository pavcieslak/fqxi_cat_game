// Clock tick sound for the last 30 seconds of a level.
// Starts together with the red "time running out" effect (.clock-timer.danger) and
// plays the file assets/music/Timer Ticking Clock.wav on a loop while the clock counts
// down. It follows the countdown itself, so it stops on win, lose, pause and restart.
// It follows the music button: when music is off, the tick is silent too.
// To turn it off, set data-enabled="false" on the <script> tag in index.html.
(function () {
  if (document.currentScript?.dataset.enabled === "false") return;

  const SRC = "/fqxi/assets/music/" + encodeURIComponent("Timer Ticking Clock.wav");
  const VOLUME = 0.7;
  const STALL_MS = 1500; // no countdown step for this long = paused / ended

  const sound = new Audio(SRC);
  sound.loop = true;
  sound.preload = "auto";
  sound.volume = VOLUME;

  let lastValue = null;
  let lastStepAt = 0;
  let active = false;

  function start() {
    if (active) return;
    active = true;
    sound.currentTime = 0;
    sound.play().catch(() => { active = false; });
  }
  function stop() {
    if (!active) return;
    active = false;
    sound.pause();
    sound.currentTime = 0;
  }

  setInterval(() => {
    const clock = document.querySelector(".clock-timer");
    const num = clock?.querySelector(".clock-number");
    const value = num ? parseInt(num.textContent, 10) : NaN;
    const now = performance.now();
    if (Number.isNaN(value)) { lastValue = null; stop(); return; }
    if (value !== lastValue) {
      const counting = lastValue !== null && value === lastValue - 1;
      lastValue = value;
      if (counting) lastStepAt = now; else lastStepAt = 0;
    }
    const ticking =
      lastStepAt && now - lastStepAt < STALL_MS &&
      value > 0 &&
      clock.classList.contains("danger") &&
      !(window.__fqxiDev && window.__fqxiDev.state !== "PLAYING") &&
      !!document.querySelector(".btn-music.active");
    if (ticking) start(); else stop();
  }, 100);
})();
