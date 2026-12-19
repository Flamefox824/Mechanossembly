// Workbench layout: a controls panel that can float, move, resize, shrink and hide,
// plus a draggable divider between the 3D view and the build details underneath.
// Everything is remembered in the browser. It only touches the layout, never the design.
const KEY = 'mechanossembly:layout';
const $ = (id) => document.getElementById(id);
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const saved = read();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* storage unavailable */ } };
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

const app = document.querySelector('.app');
const left = document.querySelector('.left');
const center = document.querySelector('.center');
const stage = document.querySelector('.center .stage');
const split = $('splitter');
const bar = $('win-bar');
const floatBtn = $('win-float');
const minBtn = $('win-min');

const wide = matchMedia('(min-width: 1181px)');
const fixedPage = matchMedia('(min-width: 1181px) and (min-height: 700px)');
const SCALES = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3];

if (app && left && center && stage && split && bar && floatBtn && minBtn) init();

function init() {
  // ----- controls panel -----
  const isFloating = () => app.classList.contains('left-floating') && wide.matches;

  function place() {
    const r = app.getBoundingClientRect();
    const w = clamp(saved.w ?? 340, 240, innerWidth * 0.9);
    const h = clamp(saved.h ?? Math.min(innerHeight * 0.7, r.height - 24), 120, innerHeight * 0.9);
    left.style.width = w + 'px';
    left.style.height = h + 'px';
    left.style.left = clamp(saved.x ?? 16, 0, innerWidth - 120) + 'px';
    left.style.top = clamp(saved.y ?? Math.max(r.top + 12, 8), 0, innerHeight - 48) + 'px';
  }

  function setFloating(on, persist = true) {
    app.classList.toggle('left-floating', on);
    floatBtn.setAttribute('aria-pressed', String(on));
    floatBtn.textContent = on ? 'Dock' : 'Float';
    if (on) place();
    else for (const p of ['left', 'top', 'width', 'height']) left.style[p] = '';
    saved.floating = on;
    if (persist) save();
  }

  function setScale(s, persist = true) {
    saved.scale = s;
    left.style.setProperty('--win-scale', String(s));
    if (persist) save();
  }

  function setMin(on, persist = true) {
    left.classList.toggle('minimised', on);
    minBtn.setAttribute('aria-expanded', String(!on));
    minBtn.textContent = on ? 'Show' : 'Hide';
    saved.min = on;
    if (persist) save();
  }

  floatBtn.addEventListener('click', () => setFloating(!app.classList.contains('left-floating')));
  minBtn.addEventListener('click', () => setMin(!left.classList.contains('minimised')));
  $('win-smaller').addEventListener('click', () => step(-1));
  $('win-larger').addEventListener('click', () => step(1));
  function step(d) {
    const i = SCALES.indexOf(saved.scale ?? 1);
    setScale(SCALES[clamp((i < 0 ? 3 : i) + d, 0, SCALES.length - 1)]);
  }

  // drag the panel by its title bar
  bar.addEventListener('pointerdown', (e) => {
    if (!isFloating() || e.button > 0 || e.target.closest('button')) return;
    e.preventDefault();
    bar.setPointerCapture(e.pointerId);
    const box = left.getBoundingClientRect();
    const dx = e.clientX - box.left;
    const dy = e.clientY - box.top;
    const move = (ev) => {
      saved.x = clamp(ev.clientX - dx, 0, innerWidth - 120);
      saved.y = clamp(ev.clientY - dy, 0, innerHeight - 48);
      left.style.left = saved.x + 'px';
      left.style.top = saved.y + 'px';
    };
    const up = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
      save();
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
  });

  // remember the size when it is resized with the corner handle
  let timer = 0;
  new ResizeObserver(() => {
    if (!isFloating() || left.classList.contains('minimised')) return;
    clearTimeout(timer);
    timer = setTimeout(() => { saved.w = left.offsetWidth; saved.h = left.offsetHeight; save(); }, 300);
  }).observe(left);

  // ----- divider between the 3D view and the steps -----
  const stageMax = () => (fixedPage.matches ? center.clientHeight - split.offsetHeight - 90 : Math.round(innerHeight * 0.9));
  function setStage(px, persist = false) {
    const v = Math.round(clamp(px, 140, stageMax()));
    center.style.setProperty('--stage-h', v + 'px');
    saved.stage = v;
    if (persist) save();
  }
  function resetStage() {
    center.style.removeProperty('--stage-h');
    delete saved.stage;
    save();
  }

  split.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    split.setPointerCapture(e.pointerId);
    split.classList.add('dragging');
    const top = center.getBoundingClientRect().top;
    const move = (ev) => setStage(ev.clientY - top - split.offsetHeight / 2);
    const up = () => {
      split.removeEventListener('pointermove', move);
      split.removeEventListener('pointerup', up);
      split.removeEventListener('pointercancel', up);
      split.classList.remove('dragging');
      save();
    };
    split.addEventListener('pointermove', move);
    split.addEventListener('pointerup', up);
    split.addEventListener('pointercancel', up);
  });
  split.addEventListener('keydown', (e) => {
    const k = { ArrowUp: -24, ArrowDown: 24 }[e.key];
    if (k) { e.preventDefault(); setStage(stage.getBoundingClientRect().height + k, true); }
    else if (e.key === 'Home' || e.key === 'Escape') { e.preventDefault(); resetStage(); }
  });
  split.addEventListener('dblclick', resetStage);

  // ----- restore, and keep things on screen when the window changes -----
  if (saved.scale) setScale(saved.scale, false);
  if (saved.min) setMin(true, false);
  if (saved.floating && wide.matches) setFloating(true, false);
  if (saved.stage) setStage(saved.stage);

  addEventListener('resize', () => {
    if (isFloating()) place();
    if (saved.stage) setStage(saved.stage);
  });
  wide.addEventListener('change', () => {
    if (!wide.matches) return;
    if (saved.floating && !app.classList.contains('left-floating')) setFloating(true, false);
    else if (app.classList.contains('left-floating')) place();
  });
}

// ----- movable, resizable "Joints" / "Controls" panel inside the 3D view -----
const pose = $('pose-wrap');
if (pose && stage) initPose();

function initPose() {
  const head = pose.querySelector('summary');
  head.title = 'Drag to move. Click to open or close. Drag the corner grip to resize.';
  let moved = false;

  const stageBox = () => ({ w: stage.clientWidth, h: stage.clientHeight });
  function put(x, y) {
    const s = stageBox();
    const nx = clamp(x, 0, s.w - pose.offsetWidth);
    const ny = clamp(y, 0, s.h - pose.offsetHeight);
    pose.style.left = nx + 'px';
    pose.style.top = ny + 'px';
    pose.style.bottom = 'auto';
    saved.px = nx; saved.py = ny;
  }

  head.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const box = pose.getBoundingClientRect();
    const dx = e.clientX - box.left;
    const dy = e.clientY - box.top;
    const sx = e.clientX, sy = e.clientY;
    let dragging = false;
    moved = false;
    const move = (ev) => {
      if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      if (!dragging) { dragging = true; moved = true; head.setPointerCapture(e.pointerId); }
      const sb = stage.getBoundingClientRect();
      put(ev.clientX - dx - sb.left, ev.clientY - dy - sb.top);
    };
    const up = () => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
      head.removeEventListener('pointercancel', up);
      if (dragging) save();
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  });
  // a drag must not also open or close the panel
  head.addEventListener('click', (e) => { if (moved) { e.preventDefault(); moved = false; } });

  // a grip in the bottom-right corner resizes it (works with a mouse or a finger)
  const grip = document.createElement('span');
  grip.className = 'pose-grip';
  grip.setAttribute('aria-hidden', 'true');
  grip.title = 'Drag to resize';
  pose.append(grip);
  grip.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    grip.setPointerCapture(e.pointerId);
    const w0 = pose.offsetWidth, h0 = pose.offsetHeight, x0 = e.clientX, y0 = e.clientY;
    const move = (ev) => {
      const s = stageBox();
      saved.pw = Math.round(clamp(w0 + ev.clientX - x0, 220, s.w - 24));
      saved.ph = Math.round(clamp(h0 + ev.clientY - y0, 80, s.h - 24));
      pose.style.width = saved.pw + 'px';
      pose.style.height = saved.ph + 'px';
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      save();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });

  if (saved.pw) pose.style.width = saved.pw + 'px';
  if (saved.ph) pose.style.height = saved.ph + 'px';
  if (saved.px != null) put(saved.px, saved.py ?? 0);
  // keep it inside the 3D view when that changes size
  new ResizeObserver(() => { if (saved.px != null) put(saved.px, saved.py ?? 0); }).observe(stage);
}
