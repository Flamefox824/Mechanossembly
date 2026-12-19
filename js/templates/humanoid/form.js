// Humanoid build panel and code options.
import { BATTERIES, CONTROLLERS, worstStatus } from '../../core/index.js';
import { numField, selectField, checkField } from '../../ui/dom.js';
import { opts, servoOpts, materialFields, makeCards, grid2, hint, customMaterialCard } from '../../ui/forms.js';
import { SUPPLIES, CONTROL_MODES } from './index.js';

export function renderForm(root, { design: d, update }) {
  root.replaceChildren();
  const { card, setStatus } = makeCards();
  const n = (label, key, o) => numField(label, d.size[key], { min: 20, max: 250, step: 5, unit: 'mm', ...o, onChange: (v) => update((nd) => { nd.size[key] = v; }) });
  root.append(
    card('Legs and feet', 'legs', ['t-ankle-p', 't-knee', 't-hip-r', 't-ankle-r', 't-hip-p', 'balance'],
      hint('Each leg has 5 servos: hip roll, hip pitch, knee, ankle pitch, ankle roll.'),
      grid2(
        n('Thigh', 'thigh', { slider: true }), n('Shin', 'shin'),
        n('Foot length', 'footL', { slider: true }), n('Foot width', 'footW'),
        n('Hip width', 'hipWidth'),
        selectField('Leg servos', d.servos.legs, servoOpts, (v) => update((nd) => { nd.servos.legs = v; })))),
    card('Torso, arms and head', 'upper', ['t-shoulder', 't-elbow'],
      grid2(
        n('Torso height', 'torsoH'), n('Torso width', 'torsoW'), n('Torso depth', 'torsoD'),
        n('Upper arm', 'upperArm'), n('Forearm', 'forearm'),
        selectField('Arm servos', d.servos.arms, servoOpts, (v) => update((nd) => { nd.servos.arms = v; })),
        selectField('Arm joints', String(d.armDOF), [['3', '3 per arm (with elbow)'], ['2', '2 per arm']], (v) => update((nd) => { nd.armDOF = +v; }, true))),
      checkField('Head that turns', d.head, (v) => update((nd) => { nd.head = v; }, true), { hint: 'Adds a 17th servo: needs a second driver' }),
      numField('Carry in the right hand', d.payload, { min: 0, max: 1000, step: 10, unit: 'g', slider: true, onChange: (v) => update((nd) => { nd.payload = v; }) })),
    card('Frame material', 'frame', [],
      grid2(numField('Bracket thickness', d.frame.thickness, { min: 1, max: 6, step: 0.5, unit: 'mm', onChange: (v) => update((nd) => { nd.frame.thickness = v; }) }),
        ...materialFields(d.frame, (nd) => nd.frame, update))),
    card('Electronics and power', 'elec', ['current', 'voltage', 'battery-v', 'controller'],
      selectField('Servo power', d.supply, opts(SUPPLIES), (v) => update((nd) => { nd.supply = v; }, true)),
      SUPPLIES[d.supply].tether ? null : selectField('Battery', d.battery, opts(BATTERIES), (v) => update((nd) => { nd.battery = v; })),
      selectField('Controller', d.controller, opts(CONTROLLERS), (v) => update((nd) => { nd.controller = v; }, true))),
  );
  if (d.frame.material === 'custom') root.append(customMaterialCard(d, update, card));
  return { setStatus: (a) => setStatus(a, worstStatus) };
}

export function renderCodeOptions(d, update) {
  return [
    selectField('Control', d.code.control, Object.entries(CONTROL_MODES), (v) => update((nd) => { nd.code.control = v; if (v === 'wifi') nd.controller = 'esp32'; }, true)),
    checkField('Smooth motion', d.code.smooth, (v) => update((nd) => { nd.code.smooth = v; })),
    checkField('Named poses', d.code.poses, (v) => update((nd) => { nd.code.poses = v; })),
    checkField('Record and play back', d.code.record, (v) => update((nd) => { nd.code.record = v; })),
    checkField('Angle limits', d.code.limits, (v) => update((nd) => { nd.code.limits = v; })),
  ];
}
