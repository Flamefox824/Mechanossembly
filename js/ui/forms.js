// Form pieces shared by template build panels.
import { MATERIALS, SERVOS } from '../core/index.js';
import { h, numField, selectField } from './dom.js';

export const opts = (obj) => Object.entries(obj).map(([k, v]) => [k, v.name]);
export const servoOpts = Object.entries(SERVOS).map(([k, v]) => [k, `${v.name} · ${v.torque.at(-1)[1]} kg·cm · ${v.mass} g`]);
export const matOpts = opts(MATERIALS);

// Material select + infill slider (only for printable materials).
// get(nd) returns the object holding { material, infill } inside a fresh design copy.
export function materialFields(part, get, update, label = 'Material') {
  const m = MATERIALS[part.material];
  return [
    selectField(label, part.material, matOpts, (v) => update((nd) => { get(nd).material = v; }, true)),
    m?.printed ? numField('Infill', part.infill, { min: 5, max: 100, step: 5, unit: '%', slider: true, onChange: (v) => update((nd) => { get(nd).infill = v; }) }) : null,
  ];
}

// A card whose title has a status dot driven by check ids
export function makeCards() {
  const dots = {};
  const card = (title, key, checkIds, ...kids) => {
    const dot = h('span', { class: 'dot', 'aria-hidden': 'true' });
    dots[key] = { el: dot, checkIds };
    return h('section', { class: 'card' }, h('h3', {}, dot, title), ...kids);
  };
  const setStatus = (analysis, worstStatus) => {
    for (const { el, checkIds } of Object.values(dots)) {
      const cs = analysis.checks.filter((c) => checkIds.includes(c.id));
      const s = cs.length ? worstStatus(cs) : 'none';
      el.dataset.s = s;
      el.title = s === 'pass' ? 'Checks pass' : s === 'warn' ? 'Has warnings' : s === 'fail' ? 'Has problems' : '';
    }
  };
  return { card, setStatus };
}

export const grid2 = (...kids) => h('div', { class: 'grid2' }, ...kids);
export const hint = (t) => h('p', { class: 'hint' }, t);

export function customMaterialCard(d, update, card) {
  return card('Custom material', 'custom', [],
    hint('Enter the numbers from your material\'s datasheet.'),
    grid2(
      numField('Density', d.custom.density, { min: 0.01, max: 20, step: 0.01, unit: 'g/cm³', onChange: (v) => update((nd) => { nd.custom.density = v; }) }),
      numField('Strength', d.custom.strength, { min: 0.1, max: 2000, step: 1, unit: 'MPa', onChange: (v) => update((nd) => { nd.custom.strength = v; }) }),
      numField('Stiffness (E)', d.custom.E, { min: 0.01, max: 400, step: 0.1, unit: 'GPa', onChange: (v) => update((nd) => { nd.custom.E = v; }) })));
}
