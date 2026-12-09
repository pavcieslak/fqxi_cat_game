// Clock tick sound for the last 30 seconds of a level.
// Starts together with the red "time running out" effect (.clock-timer.danger) and
// plays once per second, alternating "tick" and "tock". It follows the countdown
// itself, so it stops on win, lose, pause (instructions) and restart.
// It follows the music button: when music is off, the tick is silent too.
// The sound is synthesized with WebAudio, so there is no audio file to load.
// To turn it off, set data-enabled="false" on the <script> tag in index.html.
(function () {
  if (document.currentScript?.dataset.enabled === "false") return;

  const VOLUME = 0.35;
  let ctx = null;
  let lastValue = null;
  let tickCount = 0;

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  // Browsers only allow audio after a user gesture; unlock on the first click / key.
  ["pointerdown", "keydown"].forEach((ev) =>
    window.addEventListener(ev, audio, { once: true, capture: true }));

  function playTick(high) {
    const ac = audio();
    if (!ac || ac.state !== "running") return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(high ? 1900 : 1400, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(VOLUME, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    const filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = high ? 2600 : 1800;
    filter.Q.value = 4;
    osc.connect(filter).connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  setInterval(() => {
    const clock = document.querySelector(".clock-timer");
    const num = clock?.querySelector(".clock-number");
    const value = num ? parseInt(num.textContent, 10) : NaN;
    if (Number.isNaN(value)) { lastValue = null; return; }
    if (value === lastValue) return;
    const counting = lastValue !== null && value === lastValue - 1;
    lastValue = value;
    if (!counting || value <= 0 || !clock.classList.contains("danger")) { tickCount = 0; return; }
    if (window.__fqxiDev && window.__fqxiDev.state !== "PLAYING") return;
    if (!document.querySelector(".btn-music.active")) { tickCount++; return; } // music off

    playTick(tickCount++ % 2 === 0);
  }, 100);
})();
