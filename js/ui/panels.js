// Panels shared by every template: summary, checks, pose sliders, and the tabs.
import { h } from './dom.js';
import { MATERIALS, STATUS_ORDER, fmt } from '../core/index.js';

const LABEL = { pass: 'Pass', warn: 'Warning', fail: 'Problem', info: 'Note' };

export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 6500);
}

export function renderSummary(el, a) {
  const fails = a.checks.filter((c) => c.status === 'fail').length;
  const warns = a.checks.filter((c) => c.status === 'warn').length;
  const verdict = fails ? `${fails} problem${fails > 1 ? 's' : ''} to fix` : warns ? `Works, with ${warns} warning${warns > 1 ? 's' : ''}` : 'The math checks out';
  const sub = fails ? 'Red checks mean this build would fail or get damaged. Open one to see the fix.' : warns ? 'It should work, but check the amber items.' : 'Every check passes. Try the assembly steps next.';
  el.replaceChildren(
    h('div', { class: 'verdict', 'data-s': a.worst, role: 'status' }, h('strong', {}, verdict), h('span', {}, sub)),
    h('dl', { class: 'tiles' }, ...a.summary.tiles.map(([k, v, sm]) => h('div', { class: 'tile' }, h('dt', { class: 'k' }, k), h('dd', { class: 'v' }, v), h('dd', { class: 'sm' }, sm)))));
}

export function renderChecks(el, a, { onFocus }) {
  const sorted = [...a.checks].sort((x, y) => STATUS_ORDER[x.status] - STATUS_ORDER[y.status]);
  const open = new Set([...el.querySelectorAll('details[open]')].map((d) => d.dataset.id));
  el.replaceChildren(...sorted.map((c) => {
    const det = h('details', { class: 'chk', 'data-s': c.status, 'data-id': c.id, open: open.has(c.id) || (c.status === 'fail' && !el.dataset.seen) },
      h('summary', {},
        h('span', { class: 'badge', 'data-s': c.status }, LABEL[c.status]),
        h('span', { class: 't' }, c.title),
        h('span', { class: 'val' }, c.value)),
      h('p', {}, c.detail),
      c.fix ? h('p', { class: 'fix' }, h('b', {}, c.status === 'pass' ? 'Tip: ' : 'Fix: '), c.fix) : null);
    det.addEventListener('mouseenter', () => onFocus(c.parts));
    det.addEventListener('mouseleave', () => onFocus(null));
    det.addEventListener('toggle', () => onFocus(det.open ? c.parts : null));
    return det;
  }));
  el.dataset.seen = '1';
}

export function renderPose(el, { controls, pose, live, onChange, onHome }) {
  el.replaceChildren(
    h('div', { class: 'pose-head' }, h('span', { class: 'muted small' }, 'Drag to move. Load shows how hard each servo works.'), h('button', { class: 'btn ghost sm', type: 'button', onclick: onHome }, 'Reset')),
    ...controls.map((j) => {
      const id = 'pose-' + j.key;
      const unit = j.unit || '°';
      const out = h('output', { for: id }, `${Math.round(pose[j.key] ?? j.home)}${unit}`);
      const r = h('input', { type: 'range', id, min: j.min, max: j.max, step: 1, value: pose[j.key] ?? j.home });
      r.addEventListener('input', () => { out.textContent = `${r.value}${unit}`; onChange(j.key, +r.value); });
      const l = live?.[j.key];
      return h('div', { class: 'pose-row' },
        h('label', { for: id }, j.name),
        r, out,
        l != null ? h('span', { class: 'live', 'data-live': j.key, 'data-s': l > 0.8 ? 'fail' : l > 0.5 ? 'warn' : 'pass' }, `${Math.round(l * 100)}% load`) : null);
    }));
}

export function renderAssembly(el, steps, current, onStep) {
  const idx = current == null ? -1 : steps.findIndex((s) => s.n === current);
  el.replaceChildren(
    h('div', { class: 'tab-bar' },
      h('button', { class: 'btn ghost sm', type: 'button', disabled: idx <= 0, onclick: () => onStep(steps[idx - 1].n) }, '← Back'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => onStep(idx < 0 ? steps[0].n : idx < steps.length - 1 ? steps[idx + 1].n : null) }, idx < 0 ? 'Start step by step' : idx < steps.length - 1 ? 'Next step →' : 'Finish'),
      idx >= 0 ? h('button', { class: 'btn ghost sm', type: 'button', onclick: () => onStep(null) }, 'Show whole build') : null,
      h('span', { class: 'muted small' }, idx >= 0 ? `Step ${idx + 1} of ${steps.length}: the 3D view shows parts up to this step, new parts in orange.` : 'Tap a step to see it in 3D.')),
    h('ol', { class: 'steps' }, ...steps.map((s) => h('li', { class: s.n === current ? 'on' : '' },
      h('button', { type: 'button', class: 'step-btn', onclick: () => onStep(s.n === current ? null : s.n) },
        h('span', { class: 'num' }, String(s.n)),
        h('span', {}, h('strong', {}, s.title), h('span', { class: 'txt' }, s.text), s.tip ? h('span', { class: 'tip' }, s.tip) : null))))));
}

function download(name, text, type) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}
function copyBtn(label, getText) {
  const b = h('button', { class: 'btn ghost sm', type: 'button' }, label);
  b.addEventListener('click', () => navigator.clipboard?.writeText(getText()).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = label; }, 1500); }, () => toast('Copy failed: the browser blocked clipboard access.')));
  return b;
}

export function renderParts(el, a, d, { framed }) {
  const rows = a.parts.map((p) => ({
    ...p,
    matName: p.material ? MATERIALS[p.material].name + (MATERIALS[p.material].printed ? `, ${p.infill}% infill` : '') : '',
    total: p.mass * p.qty,
  }));
  const csv = () => ['Group,Part,Qty,Spec,Material,Mass each (g),Total (g)', ...rows.map((r) => [r.group, r.name, r.qty, r.spec, r.matName, r.mass.toFixed(1), r.total.toFixed(1)].map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n');
  const groups = [...new Set(rows.map((r) => r.group))];
  el.replaceChildren(
    h('div', { class: 'tab-bar' },
      copyBtn('Copy as CSV', csv),
      framed ? null : h('button', { class: 'btn ghost sm', type: 'button', onclick: () => download('parts.csv', csv(), 'text/csv') }, 'Download CSV'),
      h('span', { class: 'muted small' }, `Estimated build mass ${fmt.g(a.summary.totalMass)} (without the payload).`)),
    h('div', { class: 'scroll' }, h('table', { class: 'stack parts' },
      h('thead', {}, h('tr', {}, ...['Part', 'Qty', 'Spec', 'Material', 'Mass'].map((t) => h('th', {}, t)))),
      ...groups.map((g) => h('tbody', {},
        h('tr', { class: 'grp' }, h('th', { colspan: 5 }, g)),
        ...rows.filter((r) => r.group === g).map((r) => h('tr', { 'data-s': a.partStatus[r.id] || '' },
          h('td', { 'data-l': 'Part' }, r.name), h('td', { 'data-l': 'Qty' }, String(r.qty)), h('td', { 'data-l': 'Spec' }, r.spec),
          h('td', { 'data-l': 'Material' }, r.matName), h('td', { 'data-l': 'Mass' }, r.mass ? (r.qty > 1 ? `${fmt.g(r.mass)} each` : fmt.g(r.mass)) : (r.note || '—')))))))));
}

export function renderWiring(el, w) {
  el.replaceChildren(
    h('ul', { class: 'warn-list' }, ...w.warnings.map((t) => h('li', {}, t))),
    h('div', { class: 'scroll' }, h('table', { class: 'stack' },
      h('thead', {}, h('tr', {}, h('th', {}, 'From'), h('th', {}, 'To'), h('th', {}, 'Wire'), h('th', {}, 'Note'))),
      h('tbody', {}, ...w.rows.map((r) => h('tr', {}, h('td', { 'data-l': 'From' }, r.from), h('td', { 'data-l': 'To' }, r.to), h('td', { 'data-l': 'Wire' }, r.wire), h('td', { 'data-l': 'Note' }, r.note)))))));
}

export function renderCode(el, d, T, { framed, update }) {
  const gen = T.generateCode(d);
  const files = gen.files || [gen];
  const opts = (T.renderCodeOptions?.(d, update) || []).filter(Boolean);
  el.replaceChildren(...[
    opts.length ? h('div', { class: 'code-opts' }, ...opts) : null,
    ...gen.notes.map((n) => h('p', { class: 'note' }, n)),
    h('p', { class: 'muted small' }, `Libraries: ${gen.libraries.join(', ')}. Not tested on your hardware: check pins and power before switching on.`),
    ...files.map((f) => h('section', { class: 'code-file' },
      h('div', { class: 'tab-bar' },
        h('h3', { class: 'code-name' }, f.filename),
        copyBtn('Copy', () => f.code),
        framed ? null : h('button', { class: 'btn sm', type: 'button', onclick: () => download(f.filename, f.code, 'text/plain') }, 'Download')),
      h('pre', { class: 'code', tabindex: '0', 'aria-label': `${f.filename} contents` }, h('code', {}, f.code)))),
  ].filter(Boolean));
}
