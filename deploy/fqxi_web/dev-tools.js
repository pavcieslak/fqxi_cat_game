// DEV ONLY: "Force Win" / "Force Lose" buttons on the game screen.
// To hide them, set data-enabled="false" on the <script> tag in index.html (or remove the tag).
(function () {
  if (document.currentScript?.dataset.enabled !== "true") return;

  const panel = document.createElement("div");
  panel.className = "dev-panel";
  panel.style.position = "fixed";
  panel.innerHTML =
    '<button type="button" class="dev-btn dev-win" data-dev="win">Force Win</button>' +
    '<button type="button" class="dev-btn dev-lose" data-dev="lose">Force Lose</button>';
  panel.addEventListener("click", (e) => {
    const which = e.target.closest("[data-dev]")?.dataset.dev;
    if (which && window.__fqxiDev) window.__fqxiDev[which]();
  });

  // Shown only while a level is being played (app.js publishes window.__fqxiDev).
  const sync = () => {
    // Sit in the bottom-left button row (after the "i" button) when it exists.
    const row = document.querySelector(".controls-group.left");
    if (row && panel.parentNode !== row) { row.appendChild(panel); panel.style.position = ""; }
    else if (!row && panel.parentNode !== document.body) { document.body.appendChild(panel); panel.style.position = "fixed"; }
    const onGameScreen = !!document.querySelector(".game-hud");
    panel.style.display = onGameScreen && window.__fqxiDev?.state === "PLAYING" ? "" : "none";
  };
  window.addEventListener("fqxi-dev-change", sync);
  const mount = () => { document.body.appendChild(panel); sync(); setInterval(sync, 300); };
  document.body ? mount() : document.addEventListener("DOMContentLoaded", mount);
})();
