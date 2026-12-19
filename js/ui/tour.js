// First-visit tour of the workbench. Shows once, and again from the Help button.
import { h } from './dom.js';

const KEY = 'mechanossembly:toured';
const STEPS = [
  { sel: '#templates', title: '1. Pick a machine', text: 'Start from one of five working designs: an arm, car, boat, drone or walking robot. Or type an idea in the box at the top.' },
  { sel: '#build', title: '2. Change the parts', text: 'Set sizes, materials, motors and batteries. Every number updates the design instantly. Undo is always one click away.' },
  { sel: '.right', title: '3. Watch the checks', text: 'Green means fine, amber means check it, red means it would fail. Open any check to see the fix. Keep changing parts until it\'s all green.' },
  { sel: '.stage', title: '4. See it in 3D', text: 'Drag to turn it, scroll or pinch to zoom, and click any part for its details. Press "How it moves" to watch it work, payload physics included.' },
  { sel: '.tabs', title: '5. Build it for real', text: 'Follow the assembly steps (each one lights up in 3D), then use the parts list, wiring table and ready-made code.' },
];

export function startTour(force) {
  let seen = false;
  try { seen = localStorage.getItem(KEY) === '1'; } catch { /* no storage */ }
  if (seen && !force) return;
  let i = 0;
  const ring = h('div', { class: 'tour-ring', 'aria-hidden': 'true' });
  const title = h('h2', { id: 'tour-title' });
  const text = h('p', { id: 'tour-text' });
  const count = h('span', { class: 'muted small' });
  const back = h('button', { class: 'btn ghost sm', type: 'button' }, 'Back');
  const next = h('button', { class: 'btn accent sm', type: 'button' }, 'Next');
  const skip = h('button', { class: 'btn ghost sm', type: 'button' }, 'Skip tour');
  const card = h('div', { class: 'tour-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-title', 'aria-describedby': 'tour-text', tabindex: '-1' },
    title, text, h('div', { class: 'tour-actions' }, count, skip, back, next));
  const layer = h('div', { class: 'tour' }, ring, card);
  const prevFocus = document.activeElement;

  const finish = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* no storage */ }
    layer.remove();
    window.removeEventListener('resize', place);
    document.removeEventListener('keydown', onKey);
    prevFocus?.focus?.();
  };
  function place() {
    const s = STEPS[i];
    const el = document.querySelector(s.sel);
    if (!el) return;
    el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
    const cw = Math.min(360, window.innerWidth - 24);
    card.style.width = cw + 'px';
    const below = r.bottom + 12 + 200 < window.innerHeight;
    const top = below ? r.bottom + 12 : Math.max(12, r.top - 12 - card.offsetHeight);
    const left = Math.min(window.innerWidth - cw - 12, Math.max(12, r.left));
    Object.assign(card.style, { top: `${Math.min(top, window.innerHeight - card.offsetHeight - 12)}px`, left: `${left}px` });
  }
  function show() {
    const s = STEPS[i];
    title.textContent = s.title;
    text.textContent = s.text;
    count.textContent = `${i + 1} of ${STEPS.length}`;
    back.disabled = i === 0;
    next.textContent = i === STEPS.length - 1 ? 'Start building' : 'Next';
    place();
    card.focus();
  }
  const onKey = (e) => {
    if (e.key === 'Escape') finish();
    if (e.key === 'ArrowRight' && i < STEPS.length - 1) { i++; show(); }
    if (e.key === 'ArrowLeft' && i > 0) { i--; show(); }
  };
  next.addEventListener('click', () => { if (i < STEPS.length - 1) { i++; show(); } else finish(); });
  back.addEventListener('click', () => { if (i > 0) { i--; show(); } });
  skip.addEventListener('click', finish);
  window.addEventListener('resize', place);
  document.addEventListener('keydown', onKey);
  document.body.append(layer);
  show();
}
