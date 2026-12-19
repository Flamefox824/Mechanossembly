// Tiny DOM helpers and reusable form controls. Text is always set with textContent.
let fid = 0;
export const uid = (p = 'f') => `${p}${++fid}`;

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

// Number input with optional slider, unit and change callback.
export function numField(label, value, { min = 0, max = 1000, step = 1, unit = '', slider = false, id, hideLabel = false, onChange }) {
  const inputId = id || uid('n');
  const num = h('input', { type: 'number', id: inputId, min, max, step, value, inputmode: 'decimal' });
  const rng = slider ? h('input', { type: 'range', min, max, step, value, 'aria-label': label, tabindex: -1 }) : null;
  const commit = (raw, from) => {
    let v = parseFloat(raw);
    const bad = !isFinite(v) || v < min || v > max;
    num.setAttribute('aria-invalid', String(bad));
    num.title = bad ? `Enter a number from ${min} to ${max}` : '';
    if (!isFinite(v)) return;
    v = Math.min(max, Math.max(min, v));
    if (from !== num) num.value = v;
    if (rng && from !== rng) rng.value = v;
    onChange(v);
  };
  num.addEventListener('input', () => commit(num.value, num));
  num.addEventListener('blur', () => { const v = Math.min(max, Math.max(min, parseFloat(num.value) || min)); num.value = v; num.setAttribute('aria-invalid', 'false'); num.title = ''; });
  rng?.addEventListener('input', () => commit(rng.value, rng));
  return h('div', { class: 'field' + (slider ? ' has-slider' : '') },
    h('label', { for: inputId, class: hideLabel ? 'sr' : null }, label),
    h('div', { class: 'num-wrap' }, num, unit ? h('span', { class: 'unit', 'aria-hidden': 'true' }, unit) : null),
    rng);
}

export function selectField(label, value, options, onChange, { id } = {}) {
  const sid = id || uid('s');
  const sel = h('select', { id: sid }, ...options.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
  sel.addEventListener('change', () => onChange(sel.value));
  return h('div', { class: 'field' }, h('label', { for: sid }, label), sel);
}

export function checkField(label, checked, onChange, { id, hint } = {}) {
  const cid = id || uid('c');
  const box = h('input', { type: 'checkbox', id: cid, checked });
  box.addEventListener('change', () => onChange(box.checked));
  return h('div', { class: 'check' }, box, h('label', { for: cid }, label, hint ? h('small', {}, hint) : null));
}

export function section(title, ...kids) {
  return h('section', { class: 'card' }, h('h3', {}, title), ...kids);
}
