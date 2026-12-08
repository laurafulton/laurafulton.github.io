/*
 * Corgi journey: a thin dotted trail in the left rail draws itself as you scroll,
 * lighting up each stop's paw print and badge as it arrives, while that section fades in.
 * A standing corgi marks the start and a sitting corgi waits at Contact (static images).
 *
 * Progressive enhancement:
 *   - No JavaScript: all content visible; a straight dotted CSS trail in the rail.
 *   - prefers-reduced-motion: the curved trail is drawn once, everything is visible,
 *     and no scroll listener is attached.
 *   - Otherwise: scroll-linked drawing. Only transform and opacity change, and work
 *     only runs while the journey is on screen.
 * No dependencies.
 */
(function () {
  'use strict';

  var journey = document.getElementById('journey');
  if (!journey || !window.requestAnimationFrame) return;

  var art = journey.querySelector('.journey-art');
  var clip = art.querySelector('.trail-clip');
  var inner = art.querySelector('.trail-inner');
  var svg = art.querySelector('.trail-svg');
  var path = art.querySelector('.trail-path');
  var stops = [].slice.call(journey.querySelectorAll('.stop'));
  var markers = stops.map(function (s) { return s.querySelector('.stop-marker'); });
  var root = document.documentElement;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  var ANCHOR = 0.75;   // the trail is drawn down to 75% of the viewport height
  var H = 0, markerYs = [], startY = 0;
  var motion = false, onScreen = true, ticking = false;

  function relY(el) {
    var r = el.getBoundingClientRect();
    return r.top - journey.getBoundingClientRect().top + r.height / 2;
  }

  /* Build a gently curving trail down the centre of the rail, through each badge. */
  function build() {
    H = journey.offsetHeight;
    var rail = art.offsetWidth;
    var cx = rail / 2;
    var sway = Math.max(2, rail * 0.08);   // gentle: a few pixels either side of centre
    var A = sway / 0.289;                  // control-point offset that produces that sway
    var start = journey.querySelector('.journey-start');
    startY = start ? relY(start) : 0;
    markerYs = markers.map(function (m) { return relY(m.querySelector('.stop-badge')); });

    var ys = [startY].concat(markerYs);
    var d = 'M' + cx + ' ' + ys[0];
    var side = 1;
    for (var i = 1; i < ys.length; i++) {
      var y0 = ys[i - 1], y1 = ys[i], span = y1 - y0;
      var n = Math.max(1, Math.round(span / 700));
      for (var k = 0; k < n; k++) {
        var a = y0 + span * k / n, b = y0 + span * (k + 1) / n, h = b - a;
        d += ' C' + (cx + side * A) + ' ' + (a + h / 3) + ' ' + (cx - side * A) + ' ' + (a + 2 * h / 3) + ' ' + cx + ' ' + b;
        side = -side;
      }
    }
    svg.setAttribute('width', rail);
    svg.setAttribute('height', H);
    svg.setAttribute('viewBox', '0 0 ' + rail + ' ' + H);
    path.setAttribute('d', d);
    clip.style.height = H + 'px';
  }

  /* Reveal the trail down to y using two opposing translations (transform only). */
  function drawTo(y) {
    y = Math.max(0, Math.min(H, y));
    clip.style.transform = 'translate3d(0,' + (y - H) + 'px,0)';
    inner.style.transform = 'translate3d(0,' + (H - y) + 'px,0)';
  }

  function reveal(i) {
    stops[i].classList.add('is-revealed');
    markers[i].classList.add('is-reached');
  }

  function update() {
    ticking = false;
    if (!motion || !onScreen) return;
    var y = window.innerHeight * ANCHOR - journey.getBoundingClientRect().top;
    // Near the bottom of the page, finish the trail so it always reaches Contact.
    var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (window.pageYOffset >= maxScroll - 2) y = H;
    drawTo(y);
    for (var i = 0; i < stops.length; i++) {
      if (y >= markerYs[i] - 4) reveal(i);
    }
  }

  function requestUpdate() {
    if (!ticking && motion && onScreen) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  }

  function showAll() {
    drawTo(H);
    for (var i = 0; i < stops.length; i++) reveal(i);
  }

  function relayout() {
    build();
    if (motion) update(); else showAll();
  }

  function setMode() {
    motion = !reduce.matches;
    root.classList.toggle('journey-on', motion);
    if (motion) {
      window.addEventListener('scroll', requestUpdate, { passive: true });
      update();
    } else {
      window.removeEventListener('scroll', requestUpdate);
      showAll();
    }
  }

  if ('IntersectionObserver' in window) {
    // Only do scroll work while the journey is near the viewport.
    new IntersectionObserver(function (entries) {
      onScreen = entries[0].isIntersecting;
      if (onScreen) requestUpdate();
    }, { rootMargin: '200px 0px' }).observe(journey);
  }

  // Keyboard and find-in-page users: anything that receives focus is shown at once.
  journey.addEventListener('focusin', function (e) {
    for (var i = 0; i < stops.length; i++) {
      if (stops[i].contains(e.target)) reveal(i);
    }
  });

  // Rebuild when the layout changes (resizes, fonts, lazy-loaded images).
  var pending = false;
  function scheduleRelayout() {
    if (pending) return;
    pending = true;
    window.requestAnimationFrame(function () { pending = false; relayout(); });
  }
  if ('ResizeObserver' in window) new ResizeObserver(scheduleRelayout).observe(journey);
  window.addEventListener('resize', scheduleRelayout);
  window.addEventListener('load', scheduleRelayout);

  function onPreferenceChange() { setMode(); relayout(); }
  if (reduce.addEventListener) reduce.addEventListener('change', onPreferenceChange);
  else if (reduce.addListener) reduce.addListener(onPreferenceChange);

  build();
  journey.classList.add('has-trail');
  setMode();
})();
