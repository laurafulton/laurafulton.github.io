/*
 * Corgi journey (home page).
 *
 * A rail in the left margin runs from Research Highlights to stop 6 (Bagpipes and Community).
 * As the visitor scrolls, a GSAP ScrollTrigger timeline (scrub: true, so it is tied directly
 * to scroll position):
 *   - draws the dotted SVG path from top to bottom,
 *   - walks the corgi down the rail along that path, with a gentle bob while it moves,
 *   - holds the corgi at each of the six stops, filling the stop's badge when it arrives,
 *   - lets the corgi act out the stop while it is there: a 300ms crossfade to that stop's pose
 *     (earbuds, smartwatch, accessibility symbol, reading glasses, standing, bagpipes), and back to the
 *     standing corgi when it walks on. At stop 1 the waveform's bars pulse; at stop 6 the
 *     larger bagpiper bobs gently in time. No sound.
 * The journey ends at stop 6. Scrolling back up reverses everything (the timeline is scrubbed).
 * The sitting corgi at Contact is a plain image in the page, not part of this script.
 *
 * The corgi moves by transform and the poses crossfade by opacity. The path is revealed by
 * the height of a small clipping box in the rail (no layer tricks, so every browser clips it the
 * same way). The corgi lives inside the rail (which clips it), so it
 * never overlaps content.
 *
 * Static version: with prefers-reduced-motion, or if GSAP fails to load, the path is fully
 * drawn, every badge is filled, and the bagpipes corgi rests at stop 6 with no travel, no bob
 * and no pulsing.
 * Without JavaScript, CSS shows a dotted path and filled badges.
 */
(function () {
  'use strict';

  var journey = document.getElementById('journey');
  if (!journey) return;

  var art = journey.querySelector('.journey-art');
  var clip = art.querySelector('.trail-clip');
  var inner = art.querySelector('.trail-inner');
  var svg = art.querySelector('.trail-svg');
  var path = art.querySelector('.trail-path');
  var corgi = art.querySelector('.rail-corgi');
  var markers = [].slice.call(journey.querySelectorAll('.stop-marker'));
  var stops = markers.map(function (m) { return m.closest('.stop'); });
  // The pose the corgi takes at each stop (null: it stays standing).
  var STOP_POSES = ['earbuds', 'watch', 'accessibility', 'reading', null, 'bagpipes'];
  var poseImgs = {};
  [].forEach.call(corgi.querySelectorAll('.corgi-pose'), function (img) {
    poseImgs[img.className.match(/pose-(\w+)/)[1]] = img;
  });
  var currentPose = 'standing', playingStop = -1, lastArrived = -1, hopTimer = null;
  var zones = null;   // scroll ranges (motion mode) in which each stop's pose is shown
  var startEl = document.getElementById('research-title');
  var root = document.documentElement;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var hasGsap = !!(window.gsap && window.ScrollTrigger);
  if (hasGsap) window.gsap.registerPlugin(window.ScrollTrigger);

  var ANCHOR = 0.5;        // a stop is reached when its badge crosses the middle of the viewport
  var H = 0, samples = [], startY = 0, stopYs = [], endY = 0, corgiW = 0, corgiH = 0;
  var tl = null, proxy = { y: 0 }, lastY = null, walkTimer = null;

  function relY(el) {
    var r = el.getBoundingClientRect();
    return r.top - journey.getBoundingClientRect().top + r.height / 2;
  }

  /* ---------- Geometry: a gently curving path down the middle of the rail ---------- */
  function buildPath() {
    H = journey.offsetHeight;
    var rail = art.offsetWidth;
    corgiW = corgi.offsetWidth;
    corgiH = corgi.offsetHeight;
    var cx = rail / 2;
    var sway = Math.max(1, Math.min(5, (rail - corgiW) / 2 - 2));  // keeps the corgi inside the rail
    var A = sway / 0.289;                                           // control offset giving that sway
    var badge = markers.length ? markers[0].offsetHeight : 24;

    // Where the corgi's feet rest: top of the rail, then just above each badge.
    // The path ends where the corgi stands at stop 6.
    startY = Math.max(corgiH + 6, relY(startEl));
    stopYs = markers.map(function (m) { return relY(m) - badge / 2 - 4; });
    endY = stopYs[stopYs.length - 1];

    // The path's last point is where the corgi stands at stop 6, so the corgi is centred in the
    // rail there and the larger bagpipes finale fits without clipping.
    var ys = [startY].concat(markers.map(relY));
    ys[ys.length - 1] = endY;
    var d = 'M' + cx + ' ' + startY, side = 1;
    for (var i = 1; i < ys.length; i++) {
      var y0 = ys[i - 1], y1 = ys[i], span = y1 - y0;
      var n = Math.max(1, Math.round(span / 600));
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

    samples = [];
    var total = path.getTotalLength(), count = Math.max(2, Math.ceil(total / 6));
    for (var s = 0; s <= count; s++) {
      var p = path.getPointAtLength(total * s / count);
      samples.push({ x: p.x, y: p.y });
    }
  }

  function pointAt(y) {
    var lo = 0, hi = samples.length - 1;
    if (y <= samples[0].y) return { x: samples[0].x, y: y };
    if (y >= samples[hi].y) return { x: samples[hi].x, y: y };
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (samples[mid].y < y) lo = mid; else hi = mid;
    }
    var a = samples[lo], b = samples[hi], t = b.y === a.y ? 0 : (y - a.y) / (b.y - a.y);
    return { x: a.x + (b.x - a.x) * t, y: y };
  }

  /* ---------- One moment of the journey (transform and opacity only) ---------- */
  function render(y) {
    var p = pointAt(y);
    corgi.style.transform = 'translate3d(' + (p.x - corgiW / 2) + 'px,' + (p.y - corgiH) + 'px,0)';

    // Draw the path down to the corgi's feet: two opposing translations reveal it top to bottom.
    var d = Math.max(0, Math.min(H, y + 2));
    clip.style.height = d + 'px';

    for (var i = 0; i < markers.length; i++) {
      markers[i].classList.toggle('is-reached', y >= stopYs[i] - 1);
    }
    updatePose(y);

    if (lastY !== null && Math.abs(y - lastY) > 0.5) {
      corgi.classList.add('is-walking');
      clearTimeout(walkTimer);
      walkTimer = setTimeout(function () { corgi.classList.remove('is-walking'); }, 140);
    }
    lastY = y;

    // A small hop the moment the corgi arrives at a stop (either direction), to draw the eye
    // to its new pose. Motion mode only.
    var arrived = -1;
    if (zones) for (var a = 0; a < stopYs.length; a++) if (Math.abs(y - stopYs[a]) <= 1) arrived = a;
    if (arrived !== lastArrived) {
      if (arrived >= 0 && lastArrived !== -2) hop();
      lastArrived = arrived;
    }
  }

  // Which stop the corgi is acting out. In motion mode this is a scroll range around each stop:
  // from just before the corgi arrives until just after it walks on, so even a quick scroll
  // spends time in it. In the static version the corgi rests at stop 6.
  function stopAt(y) {
    if (zones) {
      var s = window.pageYOffset;
      for (var k = 0; k < zones.length; k++) {
        if (s >= zones[k][0] && s <= zones[k][1]) return k;
      }
      return -1;
    }
    for (var i = 0; i < stopYs.length; i++) if (Math.abs(y - stopYs[i]) <= 1) return i;
    return -1;
  }

  function updatePose(y) {
    var k = stopAt(y);
    setPose(k >= 0 && STOP_POSES[k] ? STOP_POSES[k] : 'standing');
    // Stop 1: the waveform pulses only while the corgi is there (motion mode only).
    var playing = zones && k === 0 ? 0 : -1;
    if (playing !== playingStop) {
      stops[0].classList.toggle('is-playing', playing === 0);
      playingStop = playing;
    }
  }

  function hop() {
    corgi.classList.remove('is-hopping');
    void corgi.offsetWidth;            // restart the animation if it is already running
    corgi.classList.add('is-hopping');
    clearTimeout(hopTimer);
    hopTimer = setTimeout(function () { corgi.classList.remove('is-hopping'); }, 600);
  }

  function setPose(name) {
    if (name === currentPose || !poseImgs[name]) return;
    poseImgs[currentPose].classList.remove('is-shown');
    poseImgs[name].classList.add('is-shown');
    currentPose = name;
  }

  /* ---------- Scroll timeline (scroll distance in px = timeline time) ---------- */
  function killTimeline() {
    zones = null;
    lastArrived = -2;
    if (tl) { if (tl.scrollTrigger) tl.scrollTrigger.kill(); tl.kill(); tl = null; }
  }

  function buildTimeline() {
    killTimeline();
    var vh = window.innerHeight;
    var maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
    var jTop = journey.getBoundingClientRect().top + window.pageYOffset;
    var at = function (y) { return jTop + y - ANCHOR * vh; };  // scroll offset where y meets the anchor line

    // Arrival scroll positions for each stop, in order and reachable.
    var arrive = markers.map(function (m) { return at(relY(m)); });
    var last = arrive.length - 1;
    arrive[last] = Math.min(arrive[last], maxScroll - 1);
    for (var i = last - 1; i >= 0; i--) arrive[i] = Math.min(arrive[i], arrive[i + 1] - 60);
    var t0 = Math.max(0, Math.min(at(startY), arrive[0] - 60));
    arrive[0] = Math.max(arrive[0], t0 + 1);
    for (var j = 1; j <= last; j++) arrive[j] = Math.max(arrive[j], arrive[j - 1] + 1);

    // Hold at each stop while its heading rises from mid-screen to near the top (HOLD of the
    // viewport), then walk on. Walking slightly faster than the page keeps the corgi in view
    // through long sections. Short sections get a shorter hold so the walk still fits.
    var HOLD = 0.35;
    var leave = arrive.slice(0, last).map(function (a, k) {
      return a + Math.min(HOLD * vh, 0.55 * (arrive[k + 1] - a));
    });

    // Pose zones: the hold at each stop, widened by MARGIN of the viewport on both sides
    // (never past halfway to the neighbouring stop's hold). Stop 6 lasts to the end of the page.
    var MARGIN = 0.12 * vh;
    zones = arrive.map(function (a, k) {
      var from = a - MARGIN, to = k < last ? leave[k] + MARGIN : Infinity;
      if (k > 0) from = Math.max(from, (leave[k - 1] + a) / 2);
      if (k < last) to = Math.min(to, (leave[k] + arrive[k + 1]) / 2);
      return [from, to];
    });

    var targets = stopYs;
    proxy.y = startY;
    tl = window.gsap.timeline({
      defaults: { ease: 'none' },
      onUpdate: function () { render(proxy.y); },
      scrollTrigger: { start: t0, end: arrive[last], scrub: true }
    });
    var from = t0;
    targets.forEach(function (y, k) {
      tl.to(proxy, { y: y, duration: Math.max(0.001, arrive[k] - from) }, from - t0);
      if (k < leave.length) from = leave[k];
    });
    tl.scrollTrigger.update();
    render(proxy.y);
  }

  /* ---------- Static version ---------- */
  function renderStatic() {
    killTimeline();
    lastY = null;
    render(endY);
    clearTimeout(walkTimer);
    corgi.classList.remove('is-walking');
  }

  function motionOn() { return hasGsap && !reduce.matches; }

  function relayout() {
    buildPath();
    root.classList.toggle('journey-on', motionOn());
    if (motionOn()) buildTimeline(); else renderStatic();
  }

  // Rebuild when the layout changes (resize, fonts, lazy-loaded images).
  var pending = false, lastH = 0;
  function scheduleRelayout() {
    if (pending) return;
    pending = true;
    window.requestAnimationFrame(function () { pending = false; relayout(); });
  }
  if ('ResizeObserver' in window) {
    new ResizeObserver(function () {
      if (journey.offsetHeight !== lastH) { lastH = journey.offsetHeight; scheduleRelayout(); }
    }).observe(journey);
  }
  window.addEventListener('resize', scheduleRelayout);
  window.addEventListener('scroll', function () { if (zones) updatePose(lastY); }, { passive: true });
  window.addEventListener('load', scheduleRelayout);
  if (reduce.addEventListener) reduce.addEventListener('change', relayout);
  else if (reduce.addListener) reduce.addListener(relayout);

  journey.classList.add('has-trail');
  lastH = journey.offsetHeight;
  relayout();
})();
