// Phone and tablet menu: open/close button, Escape, tap outside, and close after choosing a link.
(function () {
  var button = document.getElementById('menu-button');
  var menu = document.getElementById('menu');
  if (!button || !menu) return;

  function setOpen(open) {
    menu.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));
  }
  function isOpen() {
    return button.getAttribute('aria-expanded') === 'true';
  }

  button.addEventListener('click', function () { setOpen(!isOpen()); });
  menu.addEventListener('click', function (e) {
    if (e.target.closest('a')) setOpen(false);
  });
  document.addEventListener('click', function (e) {
    if (isOpen() && !menu.contains(e.target) && !button.contains(e.target)) setOpen(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isOpen()) {
      setOpen(false);
      button.focus();
    }
  });
})();

// The hero cat's pupils follow the cursor (or a tap), then drift back to rest.
(function () {
  var svg = document.getElementById('cat-eyes');
  if (!svg || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Picture pixels. rest = where the pupil is drawn, centre + rx/ry = how far it may travel inside the white.
  var eyes = [
    { rest: [179, 233.3], centre: [180, 231], rx: 13, ry: 15 },
    { rest: [293.7, 228.8], centre: [294, 228], rx: 14, ry: 17 }
  ].map(function (eye, i) {
    eye.el = svg.children[i];
    eye.x = eye.y = eye.toX = eye.toY = 0;
    return eye;
  });
  var FULL_LOOK = 260;  // cursor distance in screen pixels at which the pupil reaches the edge
  var SPEED = 0.010;    // higher = snappier
  var pointer = null, frame = 0, last = 0, restTimer = 0;

  function aim() {
    var box = svg.getBoundingClientRect(), scale = box.width / 466;
    eyes.forEach(function (eye) {
      if (!pointer) { eye.toX = eye.toY = 0; return; }
      var dx = pointer.x - (box.left + eye.centre[0] * scale);
      var dy = pointer.y - (box.top + eye.centre[1] * scale);
      var d = Math.hypot(dx, dy) || 1, amount = Math.min(1, d / FULL_LOOK);
      eye.toX = eye.centre[0] - eye.rest[0] + dx / d * eye.rx * amount;
      eye.toY = eye.centre[1] - eye.rest[1] + dy / d * eye.ry * amount;
    });
  }
  function step(now) {
    // The first frame's timestamp can be slightly older than "last", so never go below 0.
    var ease = 1 - Math.exp(-SPEED * Math.max(0, Math.min(50, now - last))), moving = false;
    last = now;
    aim();
    eyes.forEach(function (eye) {
      eye.x += (eye.toX - eye.x) * ease;
      eye.y += (eye.toY - eye.y) * ease;
      if (Math.abs(eye.toX - eye.x) + Math.abs(eye.toY - eye.y) > 0.05) moving = true;
      eye.el.setAttribute('transform', 'translate(' + eye.x.toFixed(2) + ' ' + eye.y.toFixed(2) + ')');
    });
    frame = moving ? requestAnimationFrame(step) : 0;
  }
  function wake() {
    if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); }
  }
  function look(e) {
    clearTimeout(restTimer);
    pointer = { x: e.clientX, y: e.clientY };
    if (e.pointerType === 'touch') restTimer = setTimeout(rest, 1500);
    wake();
  }
  function rest() { pointer = null; wake(); }

  addEventListener('pointermove', look, { passive: true });
  addEventListener('pointerdown', look, { passive: true });
  addEventListener('scroll', function () { if (pointer) wake(); }, { passive: true });
  document.documentElement.addEventListener('mouseleave', rest);
})();
