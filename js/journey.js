/*
 * Corgi journey: a trail draws itself down the home page as you scroll, and a corgi
 * walks it, pausing at each numbered stop while that section fades in, then sitting
 * at Contact.
 *
 * Progressive enhancement:
 *   - No JavaScript: every section is visible and a static dotted trail is shown (CSS).
 *   - prefers-reduced-motion: the full trail is drawn once, the corgi sits at Contact,
 *     nothing moves or fades, and no scroll listener is attached.
 *   - Otherwise: scroll-linked motion. Only transform and opacity change, and work only
 *     runs while the journey is on screen.
 * No dependencies.
 */
(function () {
  'use strict';

  var journey = document.getElementById('journey');
  if (!journey || !window.requestAnimationFrame || !document.createElementNS) return;

  var art = journey.querySelector('.journey-art');
  var clip = art.querySelector('.trail-clip');
  var inner = art.querySelector('.trail-inner');
  var svg = art.querySelector('.trail-svg');
  var path = art.querySelector('.trail-path');
  var corgi = art.querySelector('.corgi');
  var flip = corgi.querySelector('.corgi-flip');
  var stops = [].slice.call(journey.querySelectorAll('.stop'));
  var root = document.documentElement;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  var ANCHOR = 0.6;          // the corgi tracks a line 60% down the viewport
  var H = 0;                 // journey height
  var samples = [];          // points along the trail, sorted by y
  var knots = [];            // scroll position -> trail y, with flat stretches at stops
  var reveals = [];          // scroll position at which each stop reveals
  var endY = 0;              // where the corgi sits
  var corgiW = 0, corgiH = 0;
  var motion = false, onScreen = true, ticking = false;
  var lastY = null, facing = 1, walkTimer = null;

  function rel(el) {
    var r = el.getBoundingClientRect(), j = journey.getBoundingClientRect();
    return { x: r.left - j.left + r.width / 2, y: r.top - j.top + r.height / 2 };
  }

  /* ---------- Build the trail from the stop markers' positions ---------- */
  function build() {
    H = journey.offsetHeight;
    var gutter = art.offsetWidth;
    var cx = gutter / 2;
    var sway = Math.max(6, (gutter - corgi.offsetWidth) / 2 - 2); // wind as far as the gutter allows
    var A = sway / 0.289;           // control-point offset that gives that sway
    var markers = stops.map(function (s) { return rel(s.querySelector('.stop-marker')); });

    var pts = [{ x: cx, y: 0 }].concat(markers.map(function (m) { return { x: cx, y: m.y }; }));
    var d = 'M' + cx + ' 0';
    var side = 1;
    for (var i = 1; i < pts.length; i++) {
      var y0 = pts[i - 1].y, y1 = pts[i].y, span = y1 - y0;
      var n = Math.max(1, Math.round(span / 520));     // longer stretches wind more
      for (var k = 0; k < n; k++) {
        var a = y0 + span * k / n, b = y0 + span * (k + 1) / n, h = b - a;
        d += ' C' + (cx + side * A) + ' ' + (a + h / 3) + ' ' + (cx - side * A) + ' ' + (a + 2 * h / 3) + ' ' + cx + ' ' + b;
        side = -side;
      }
    }
    svg.setAttribute('width', gutter);
    svg.setAttribute('height', H);
    svg.setAttribute('viewBox', '0 0 ' + gutter + ' ' + H);
    path.setAttribute('d', d);
    clip.style.height = H + 'px';

    // Sample the curve once; y increases monotonically, so we can look points up by y.
    samples = [];
    var total = path.getTotalLength();
    var count = Math.max(2, Math.ceil(total / 6));
    for (var s = 0; s <= count; s++) {
      var p = path.getPointAtLength(total * s / count);
      samples.push({ x: p.x, y: p.y });
    }

    corgiW = corgi.offsetWidth;
    corgiH = corgi.offsetHeight;

    // Scroll mapping. The corgi stands just above each marker for a stretch of scroll
    // (the pause), then catches up to the next one.
    var vh = window.innerHeight;
    var lift = markers.length ? 4 + stops[0].querySelector('.stop-marker').offsetHeight / 2 : 0;
    var pause = Math.min(vh * 0.18, 150);
    var targets = markers.map(function (m) { return m.y - lift; });
    endY = targets[targets.length - 1];
    knots = [{ s: -1e9, y: 0 }, { s: 0, y: 0 }];
    reveals = [];
    var prev = 0;
    targets.forEach(function (t, idx) {
      var w = Math.max(10, Math.min(pause, (t - prev) / 3));
      knots.push({ s: t - w, y: t });
      reveals.push(t - w);
      if (idx < targets.length - 1) knots.push({ s: t + w, y: t });
      prev = t + w;
    });

    // Make sure the end is reachable even when Contact is near the bottom of the page.
    var docH = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    var jTop = journey.getBoundingClientRect().top + window.pageYOffset;
    var sMax = docH - vh + vh * ANCHOR - jTop - 2;
    var last = knots[knots.length - 1].s;
    if (last > sMax && last > 0) {
      var f = sMax / last;
      knots.forEach(function (kn) { if (kn.s > 0) kn.s *= f; });
      reveals = reveals.map(function (r) { return r * f; });
    }
    knots.push({ s: 1e9, y: endY });
  }

  function trailY(s) {
    for (var i = 1; i < knots.length; i++) {
      if (s <= knots[i].s) {
        var a = knots[i - 1], b = knots[i];
        var t = b.s === a.s ? 1 : (s - a.s) / (b.s - a.s);
        return a.y + (b.y - a.y) * Math.max(0, Math.min(1, t));
      }
    }
    return endY;
  }

  function pointAt(y) {
    var lo = 0, hi = samples.length - 1;
    if (y <= samples[0].y) return samples[0];
    if (y >= samples[hi].y) return samples[hi];
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (samples[mid].y < y) lo = mid; else hi = mid;
    }
    var a = samples[lo], b = samples[hi];
    var t = b.y === a.y ? 0 : (y - a.y) / (b.y - a.y);
    return { x: a.x + (b.x - a.x) * t, y: y };
  }

  /* ---------- Placement ---------- */
  function drawTo(d) {
    d = Math.max(0, Math.min(H, d));
    clip.style.transform = 'translate3d(0,' + (d - H) + 'px,0)';
    inner.style.transform = 'translate3d(0,' + (H - d) + 'px,0)';
  }

  function placeCorgi(y) {
    var p = pointAt(y);
    corgi.style.transform = 'translate3d(' + (p.x - corgiW / 2) + 'px,' + (p.y - corgiH + 2) + 'px,0)';
    return p;
  }

  function reveal(stop) {
    if (!stop.classList.contains('is-revealed')) stop.classList.add('is-revealed');
  }

  /* ---------- Motion version ---------- */
  function update() {
    ticking = false;
    if (!motion || !onScreen) return;
    var s = window.innerHeight * ANCHOR - journey.getBoundingClientRect().top;
    var y = trailY(s);
    var p = placeCorgi(y);
    drawTo(y + 6);

    for (var i = 0; i < stops.length; i++) {
      if (s >= reveals[i]) reveal(stops[i]);
    }

    var sitting = y >= endY - 0.5;
    var moving = lastY !== null && Math.abs(y - lastY) > 0.5;
    if (moving) {
      var ahead = pointAt(y + (y > lastY ? 6 : -6));
      var dx = ahead.x - p.x;
      if (Math.abs(dx) > 0.2) facing = dx > 0 ? 1 : -1;
      flip.style.transform = 'scaleX(' + facing + ')';
      corgi.classList.add('is-walking');
      corgi.classList.remove('is-paused');
      clearTimeout(walkTimer);
      walkTimer = setTimeout(function () {
        corgi.classList.remove('is-walking');
        if (!corgi.classList.contains('is-sitting')) corgi.classList.add('is-paused');
      }, 160);
    }
    corgi.classList.toggle('is-sitting', sitting);
    if (sitting) corgi.classList.remove('is-paused');
    lastY = y;
  }

  function requestUpdate() {
    if (!ticking && motion && onScreen) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  }

  /* ---------- Static version (reduced motion) ---------- */
  function placeStatic() {
    drawTo(H);
    var p = placeCorgi(endY);
    flip.style.transform = 'scaleX(1)';
    corgi.classList.remove('is-walking', 'is-paused');
    corgi.classList.add('is-sitting');
    stops.forEach(reveal);
    return p;
  }

  /* ---------- Setup ---------- */
  function relayout() {
    build();
    if (motion) { lastY = null; update(); } else placeStatic();
  }

  function setMode() {
    motion = !reduce.matches;
    root.classList.toggle('journey-on', motion);
    if (!motion) {
      window.removeEventListener('scroll', requestUpdate);
      placeStatic();
    } else {
      window.addEventListener('scroll', requestUpdate, { passive: true });
      lastY = null;
      update();
    }
  }

  // Only do work while the journey is near the viewport.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      onScreen = entries[0].isIntersecting;
      art.classList.toggle('is-offscreen', !onScreen);
      if (onScreen) requestUpdate();
      else corgi.classList.remove('is-walking', 'is-paused');
    }, { rootMargin: '200px 0px' }).observe(journey);
  }

  // Keyboard and find-in-page users: anything that gets focus is shown at once.
  journey.addEventListener('focusin', function (e) {
    for (var i = 0; i < stops.length; i++) {
      if (stops[i].contains(e.target)) reveal(stops[i]);
    }
  });

  // Rebuild when the layout changes (resizes, fonts, lazy images).
  var pending = false;
  function scheduleRelayout() {
    if (pending) return;
    pending = true;
    window.requestAnimationFrame(function () { pending = false; relayout(); });
  }
  if ('ResizeObserver' in window) new ResizeObserver(scheduleRelayout).observe(journey);
  window.addEventListener('resize', scheduleRelayout);
  window.addEventListener('load', scheduleRelayout);

  if (reduce.addEventListener) reduce.addEventListener('change', function () { setMode(); relayout(); });
  else if (reduce.addListener) reduce.addListener(function () { setMode(); relayout(); });

  build();
  journey.classList.add('has-trail');
  setMode();
  relayout();
})();
