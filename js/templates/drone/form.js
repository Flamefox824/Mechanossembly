// Drone build panel and setup options.
import { DRONE_POWER, ESCS, BATTERIES, FLIGHT_CONTROLLERS, worstStatus } from '../../core/index.js';
import { numField, selectField, checkField } from '../../ui/dom.js';
import { opts, materialFields, makeCards, grid2, hint, customMaterialCard } from '../../ui/forms.js';

const batOpts = Object.entries(BATTERIES).filter(([, b]) => b.chem === 'LiPo').map(([k, b]) => [k, b.name]);

export function renderForm(root, { design: d, update }) {
  root.replaceChildren();
  const { card, setStatus } = makeCards();
  const n = (label, val, set, o) => numField(label, val, { ...o, onChange: (v) => update((nd) => set(nd, v)) });
  root.append(
    card('Frame', 'frame', ['arms', 'props'],
      hint('Wheelbase is the diagonal distance between opposite motors.'),
      grid2(
        n('Wheelbase', d.frame.wheelbase, (nd, v) => { nd.frame.wheelbase = v; }, { min: 60, max: 800, step: 5, unit: 'mm', slider: true }),
        n('Arm width', d.frame.armWidth, (nd, v) => { nd.frame.armWidth = v; }, { min: 3, max: 40, step: 0.5, unit: 'mm' }),
        n('Arm thickness', d.frame.armThickness, (nd, v) => { nd.frame.armThickness = v; }, { min: 1, max: 20, step: 0.5, unit: 'mm' }),
        n('Plate thickness', d.frame.plate, (nd, v) => { nd.frame.plate = v; }, { min: 1, max: 6, step: 0.5, unit: 'mm' }),
        ...materialFields(d.frame, (nd) => nd.frame, update))),
    card('Power system', 'power', ['twr', 'cells', 'esc', 'battery-current', 'flight'],
      selectField('Motors and props', d.power, opts(DRONE_POWER), (v) => update((nd) => { nd.power = v; const w = DRONE_POWER[v].wheelbaseHint; if (nd.frame.wheelbase < w * 0.8) nd.frame.wheelbase = w; }, true)),
      selectField('ESCs', d.esc, opts(ESCS), (v) => update((nd) => { nd.esc = v; })),
      selectField('Battery', d.battery, batOpts, (v) => update((nd) => { nd.battery = v; })),
      selectField('Flight controller', d.fc, opts(FLIGHT_CONTROLLERS), (v) => update((nd) => { nd.fc = v; }, true))),
    card('Extras and payload', 'extras', ['payload'],
      checkField('FPV camera and video', d.extras.camera, (v) => update((nd) => { nd.extras.camera = v; })),
      checkField('GPS', d.extras.gps, (v) => update((nd) => { nd.extras.gps = v; })),
      checkField('Payload release hook', d.extras.release, (v) => update((nd) => { nd.extras.release = v; }), { hint: 'Drops the payload on a switch' }),
      n('Payload', d.payload, (nd, v) => { nd.payload = v; }, { min: 0, max: 3000, step: 10, unit: 'g', slider: true })),
  );
  if (d.frame.material === 'custom') root.append(customMaterialCard(d, update, card));
  return { setStatus: (a) => setStatus(a, worstStatus) };
}

export function renderCodeOptions(d, update) {
  if (FLIGHT_CONTROLLERS[d.fc].firmware !== 'Betaflight') return [];
  return [
    selectField('Motor protocol', d.code.dshot, [['DSHOT600', 'DShot600 (most boards)'], ['DSHOT300', 'DShot300 (older F4 boards)']], (v) => update((nd) => { nd.code.dshot = v; })),
    checkField('Props-out motor direction', d.code.propsOut, (v) => update((nd) => { nd.code.propsOut = v; })),
  ];
}
