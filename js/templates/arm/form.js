// Robotic arm: the build panel (links, base, end of arm, electronics, materials).
import { MATERIALS, SECTIONS, FIELD_LABELS, SERVOS, CONTROLLERS, DRIVERS, POWER, GRIPPERS, worstStatus } from '../../core/index.js';
import { h, numField, selectField, checkField } from '../../ui/dom.js';
import { defaultSegment, jointList } from './design.js';
import { CONTROL_MODES } from './codegen.js';

const opts = (obj) => Object.entries(obj).map(([k, v]) => [k, v.name]);
const servoOpts = Object.entries(SERVOS).map(([k, v]) => [k, `${v.name} · ${v.torque.at(-1)[1]} kg·cm · ${v.mass} g`]);
const matOpts = opts(MATERIALS);

function materialFields(part, update) {
  const m = MATERIALS[part.material];
  return [
    selectField('Material', part.material, matOpts, (v) => update((d) => { target(d, part).material = v; }, true)),
    m?.printed ? numField('Infill', part.infill, { min: 5, max: 100, step: 5, unit: '%', slider: true, onChange: (v) => update((d) => { target(d, part).infill = v; }) }) : null,
  ];
}

// Find the live object for a part in a fresh copy of the design
function target(d, part) {
  if (part.id) return d.segments.find((s) => s.id === part.id);
  return d[part.__key];
}

export function renderForm(root, ctx) {
  const { design: d, update } = ctx;
  root.replaceChildren();
  const dots = {};
  const dot = (key, checkIds) => { const el = h('span', { class: 'dot', 'aria-hidden': 'true' }); dots[key] = { el, checkIds }; return el; };
  const card = (title, key, checkIds, ...kids) => h('section', { class: 'card' }, h('h3', {}, dot(key, checkIds), title), ...kids);
  const base = Object.assign(d.base, { __key: 'base' });
  const grip = Object.assign(d.gripper, { __key: 'gripper' });

  // ---- Links
  const links = d.segments.map((s, i) => {
    const sec = s.section;
    const secFields = SECTIONS[sec.type].fields.map((f) => numField(FIELD_LABELS[f], sec[f], {
      min: f === 't' ? 0.5 : 4, max: f === 't' ? 20 : 120, step: f === 't' ? 0.5 : 1, unit: 'mm',
      onChange: (v) => update((nd) => { target(nd, s).section[f] = v; }),
    }));
    return h('div', { class: 'link-card' },
      h('div', { class: 'link-head' },
        dot('seg' + i, ['torque-' + i, 'stress-' + i]),
        h('strong', {}, s.name),
        h('span', { class: 'muted' }, ` · ${s.jointName.toLowerCase()} joint`),
        d.segments.length > 1 ? h('button', { class: 'icon-btn', type: 'button', title: `Remove ${s.name}`, 'aria-label': `Remove ${s.name}`, onclick: () => update((nd) => { nd.segments = nd.segments.filter((x) => x.id !== s.id); }, true) }, '×') : null),
      h('div', { class: 'grid2' },
        numField('Length (joint to joint)', s.length, { min: 20, max: 400, step: 5, unit: 'mm', slider: true, onChange: (v) => update((nd) => { target(nd, s).length = v; }) }),
        selectField('Joint servo', s.servo, servoOpts, (v) => update((nd) => { target(nd, s).servo = v; })),
        selectField('Cross-section', sec.type, opts(SECTIONS), (v) => update((nd) => { target(nd, s).section.type = v; }, true)),
        ...secFields,
        ...materialFields(s, update)));
  });
  const addBtn = d.segments.length < 5 ? h('button', { class: 'btn ghost wide', type: 'button', onclick: () => update((nd) => {
    const seg = defaultSegment(nd.segments.length);
    nd.segments.push(seg);
  }, true) }, '+ Add a link') : h('p', { class: 'muted small' }, 'Five links is the maximum.');

  root.append(
    card('Arm links', 'links', d.segments.flatMap((_, i) => ['torque-' + i, 'stress-' + i, 'deflection']),
      h('p', { class: 'hint' }, 'Each link hangs off a servo joint. Lengths are between joint centers.'),
      ...links, addBtn),

    card('Base', 'base', ['torque-base', 'bearing', 'tipping'],
      h('div', { class: 'grid2' },
        numField('Diameter', base.diameter, { min: 80, max: 400, step: 5, unit: 'mm', slider: true, onChange: (v) => update((nd) => { nd.base.diameter = v; }) }),
        numField('Thickness', base.thickness, { min: 2, max: 40, step: 1, unit: 'mm', onChange: (v) => update((nd) => { nd.base.thickness = v; }) }),
        selectField('Base servo', base.servo, servoOpts, (v) => update((nd) => { nd.base.servo = v; })),
        numField('Shoulder height', d.shoulderHeight, { min: 20, max: 200, step: 5, unit: 'mm', onChange: (v) => update((nd) => { nd.shoulderHeight = v; }) }),
        ...materialFields(base, update)),
      checkField('Turntable bearing', base.bearing, (v) => update((nd) => { nd.base.bearing = v; }), { hint: 'Takes the side load off the base servo' }),
      checkField('Clamped or screwed to the table', base.clamped, (v) => update((nd) => { nd.base.clamped = v; }), { hint: 'Stops it tipping' })),

    card('End of the arm', 'end', ['grip'],
      checkField('Wrist roll joint', d.wristRoll.enabled, (v) => update((nd) => { nd.wristRoll.enabled = v; }, true), { hint: 'Twists the gripper' }),
      d.wristRoll.enabled ? selectField('Wrist roll servo', d.wristRoll.servo, servoOpts, (v) => update((nd) => { nd.wristRoll.servo = v; })) : null,
      h('div', { class: 'grid2' },
        selectField('Gripper', grip.type, opts(GRIPPERS), (v) => update((nd) => { nd.gripper.type = v; }, true)),
        grip.type !== 'none' ? selectField('Gripper servo', grip.servo, servoOpts, (v) => update((nd) => { nd.gripper.servo = v; })) : null,
        ...(grip.type !== 'none' ? materialFields(grip, update) : []),
        numField('Payload to lift', d.payload, { min: 0, max: 2000, step: 10, unit: 'g', slider: true, onChange: (v) => update((nd) => { nd.payload = v; }) }))),

    card('Electronics and power', 'elec', ['voltage', 'current', 'controller'],
      selectField('Controller', d.electronics.controller, opts(CONTROLLERS), (v) => update((nd) => { nd.electronics.controller = v; }, true)),
      selectField('Servo connection', d.electronics.driver, opts(DRIVERS), (v) => update((nd) => { nd.electronics.driver = v; })),
      selectField('Power supply', d.electronics.power, Object.entries(POWER).map(([k, v]) => [k, v.name]), (v) => update((nd) => { nd.electronics.power = v; }))),
  );

  const usesCustom = [d.base, d.gripper, ...d.segments].some((p) => p.material === 'custom');
  if (usesCustom) {
    root.append(card('Custom material', 'custom', [],
      h('p', { class: 'hint' }, 'Enter the numbers from your material\'s datasheet.'),
      h('div', { class: 'grid2' },
        numField('Density', d.custom.density, { min: 0.01, max: 20, step: 0.01, unit: 'g/cm³', onChange: (v) => update((nd) => { nd.custom.density = v; }) }),
        numField('Strength', d.custom.strength, { min: 0.1, max: 2000, step: 1, unit: 'MPa', onChange: (v) => update((nd) => { nd.custom.strength = v; }) }),
        numField('Stiffness (E)', d.custom.E, { min: 0.01, max: 400, step: 0.1, unit: 'GPa', onChange: (v) => update((nd) => { nd.custom.E = v; }) }))));
  }

  return {
    setStatus(analysis) {
      for (const { el, checkIds } of Object.values(dots)) {
        const cs = analysis.checks.filter((c) => checkIds.includes(c.id));
        const s = cs.length ? worstStatus(cs) : 'none';
        el.dataset.s = s;
        el.title = s === 'pass' ? 'Checks pass' : s === 'warn' ? 'Has warnings' : s === 'fail' ? 'Has problems' : '';
      }
    },
  };
}

// Code tab options: control method, features and joint limits
export function renderCodeOptions(d, update) {
  const joints = jointList(d);
  const setLimit = (j, key, v) => update((nd) => {
    const obj = j.kind === 'yaw' ? nd.base : j.kind === 'pitch' ? nd.segments[j.segIndex] : j.kind === 'roll' ? nd.wristRoll : nd.gripper;
    obj[key] = v;
    if (obj.min > obj.max) obj[key === 'min' ? 'max' : 'min'] = v;
    obj.home = Math.min(obj.max, Math.max(obj.min, obj.home));
  });
  return [
    selectField('Control', d.code.control, Object.entries(CONTROL_MODES), (v) => update((nd) => { nd.code.control = v; if (v === 'wifi') nd.electronics.controller = 'esp32'; }, true)),
    checkField('Smooth motion', d.code.smooth, (v) => update((nd) => { nd.code.smooth = v; })),
    checkField('Named poses', d.code.poses, (v) => update((nd) => { nd.code.poses = v; })),
    checkField('Record and play back', d.code.record, (v) => update((nd) => { nd.code.record = v; })),
    checkField('Angle limits', d.code.limits, (v) => update((nd) => { nd.code.limits = v; })),
    h('details', { class: 'limits' }, h('summary', {}, 'Joint angle limits and home positions'),
      h('div', { class: 'scroll' }, h('table', {},
        h('caption', { class: 'sr' }, 'Joint angle limits'),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Joint'), h('th', { scope: 'col' }, 'Min °'), h('th', { scope: 'col' }, 'Home °'), h('th', { scope: 'col' }, 'Max °'))),
        h('tbody', {}, ...joints.map((j) => h('tr', {}, h('th', { scope: 'row' }, j.name),
          ...['min', 'home', 'max'].map((k) => h('td', {}, numField(`${j.name} ${k}`, j[k], { min: 0, max: 180, step: 1, hideLabel: true, onChange: (v) => setLimit(j, k, v) }))))))))),
  ];
}
