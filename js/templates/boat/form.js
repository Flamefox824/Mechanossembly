// Boat build panel and code options.
import { BATTERIES, CONTROLLERS, BOAT_DRIVES, worstStatus } from '../../core/index.js';
import { numField, selectField, checkField } from '../../ui/dom.js';
import { opts, servoOpts, materialFields, makeCards, grid2, hint, customMaterialCard } from '../../ui/forms.js';
import { VEHICLE_CONTROL_MODES } from '../../core/vehicle_sketch.js';

export function renderForm(root, { design: d, update }) {
  root.replaceChildren();
  const { card, setStatus } = makeCards();
  const n = (label, val, set, o) => numField(label, val, { ...o, onChange: (v) => update((nd) => set(nd, v)) });
  const cat = d.hull.type === 'cat';
  root.append(
    card('Hull', 'hull', ['float', 'stability', 'water'],
      hint('The hull\'s size decides how much it can carry (buoyancy) and how steady it is.'),
      selectField('Hull type', d.hull.type, [['mono', 'Single hull (monohull)'], ['cat', 'Catamaran (two pontoons)']], (v) => update((nd) => { nd.hull.type = v; }, true)),
      grid2(
        n('Length', d.hull.length, (nd, v) => { nd.hull.length = v; }, { min: 150, max: 1500, step: 10, unit: 'mm', slider: true }),
        n(cat ? 'Pontoon width (max)' : 'Width (beam)', d.hull.beam, (nd, v) => { nd.hull.beam = v; }, { min: 40, max: 600, step: 5, unit: 'mm' }),
        n('Depth', d.hull.height, (nd, v) => { nd.hull.height = v; }, { min: 30, max: 400, step: 5, unit: 'mm' }),
        cat ? n('Pontoon spacing', d.hull.spacing, (nd, v) => { nd.hull.spacing = v; }, { min: 80, max: 800, step: 5, unit: 'mm' }) : null,
        n('Wall thickness', d.hull.wall, (nd, v) => { nd.hull.wall = v; }, { min: 0.8, max: 10, step: 0.2, unit: 'mm' }),
        ...materialFields(d.hull, (nd) => nd.hull, update, 'Hull material'),
        ...materialFields(d.deck, (nd) => nd.deck, update, 'Deck material'))),
    card('Propulsion', 'drive', ['thrust', 'voltage'],
      selectField('Drive unit', d.drive.unit, opts(BOAT_DRIVES), (v) => update((nd) => { nd.drive.unit = v; }, true)),
      selectField('Motors', String(d.drive.count), [['1', '1 motor + rudder'], ['2', '2 motors, steer by thrust']], (v) => update((nd) => { nd.drive.count = +v; }, true)),
      d.drive.count === 1 ? selectField('Rudder servo', d.rudderServo, servoOpts, (v) => update((nd) => { nd.rudderServo = v; })) : null,
      BOAT_DRIVES[d.drive.unit].kind === 'water' ? checkField('Reversible ESC (can go backwards)', d.drive.reversible, (v) => update((nd) => { nd.drive.reversible = v; })) : null),
    card('Electronics', 'elec', ['battery-current', 'controller'],
      selectField('Battery', d.battery, opts(BATTERIES), (v) => update((nd) => { nd.battery = v; })),
      selectField('Controller', d.controller, opts(CONTROLLERS), (v) => update((nd) => { nd.controller = v; }, true))),
    card('Cargo', 'cargo', [],
      hint('Heavy cargo sinks the hull deeper; cargo up high makes it roll more.'),
      grid2(
        n('Payload', d.payload, (nd, v) => { nd.payload = v; }, { min: 0, max: 10000, step: 50, unit: 'g', slider: true }),
        n('Its center above the deck', d.payloadHeight, (nd, v) => { nd.payloadHeight = v; }, { min: 0, max: 300, step: 5, unit: 'mm' }))),
  );
  if ([d.hull.material, d.deck.material].includes('custom')) root.append(customMaterialCard(d, update, card));
  return { setStatus: (a) => setStatus(a, worstStatus) };
}

export function renderCodeOptions(d, update) {
  return [
    selectField('Control', d.code.control, Object.entries(VEHICLE_CONTROL_MODES), (v) => update((nd) => { nd.code.control = v; if (v === 'wifi') nd.controller = 'esp32'; }, true)),
    checkField('Failsafe: stop if the remote goes quiet', d.code.failsafe, (v) => update((nd) => { nd.code.failsafe = v; })),
    checkField('Smooth throttle', d.code.ramp, (v) => update((nd) => { nd.code.ramp = v; })),
  ];
}
