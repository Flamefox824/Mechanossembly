// RC car build panel and code options.
import { DC_MOTORS, MOTOR_DRIVERS, BATTERIES, CONTROLLERS, worstStatus } from '../../core/index.js';
import { numField, selectField, checkField } from '../../ui/dom.js';
import { opts, servoOpts, materialFields, makeCards, grid2, hint, customMaterialCard } from '../../ui/forms.js';
import { VEHICLE_CONTROL_MODES } from '../../core/vehicle_sketch.js';

export function renderForm(root, { design: d, update }) {
  root.replaceChildren();
  const { card, setStatus } = makeCards();
  const n = (label, get, set, o) => numField(label, get, { ...o, onChange: (v) => update((nd) => set(nd, v)) });
  root.append(
    card('Chassis', 'chassis', ['chassis', 'rollover', 'clearance'],
      hint('The flat plate everything bolts to.'),
      grid2(
        n('Length', d.chassis.length, (nd, v) => { nd.chassis.length = v; }, { min: 100, max: 600, step: 5, unit: 'mm', slider: true }),
        n('Width', d.chassis.width, (nd, v) => { nd.chassis.width = v; }, { min: 60, max: 400, step: 5, unit: 'mm' }),
        n('Thickness', d.chassis.thickness, (nd, v) => { nd.chassis.thickness = v; }, { min: 1, max: 20, step: 0.5, unit: 'mm' }),
        ...materialFields(d.chassis, (nd) => nd.chassis, update))),
    card('Wheels and drive', 'drive', ['climb', 'traction', 'steer'],
      grid2(
        n('Wheel diameter', d.wheels.diameter, (nd, v) => { nd.wheels.diameter = v; }, { min: 30, max: 200, step: 1, unit: 'mm', slider: true }),
        n('Wheel width', d.wheels.width, (nd, v) => { nd.wheels.width = v; }, { min: 8, max: 80, step: 1, unit: 'mm' }),
        n('Wheelbase (front to rear axle)', d.wheelbase, (nd, v) => { nd.wheelbase = v; }, { min: 60, max: 500, step: 5, unit: 'mm' }),
        n('Track (left to right wheel)', d.track, (nd, v) => { nd.track = v; }, { min: 60, max: 450, step: 5, unit: 'mm' }),
        selectField('Steering', d.drive.layout, [['skid', 'Tank-style (wheel speeds)'], ['steer', 'Servo steering (front wheels)']], (v) => update((nd) => { nd.drive.layout = v; if (v === 'steer') nd.drive.motors = 2; }, true)),
        selectField('Driven wheels', String(d.drive.motors), [['4', '4 motors (4WD)'], ['2', '2 motors (rear)']], (v) => update((nd) => { nd.drive.motors = +v; })),
        selectField('Motors', d.drive.motor, opts(DC_MOTORS), (v) => update((nd) => { nd.drive.motor = v; })),
        d.drive.layout === 'steer' ? selectField('Steering servo', d.steering.servo, servoOpts, (v) => update((nd) => { nd.steering.servo = v; })) : null,
        n('Hill to climb', d.slope, (nd, v) => { nd.slope = v; }, { min: 0, max: 45, step: 1, unit: '°', slider: true }))),
    card('Electronics and power', 'elec', ['driver', 'voltage', 'battery-current', 'controller'],
      selectField('Motor driver', d.drive.driver, opts(MOTOR_DRIVERS), (v) => update((nd) => { nd.drive.driver = v; })),
      selectField('Battery', d.battery, opts(BATTERIES), (v) => update((nd) => { nd.battery = v; })),
      selectField('Controller', d.controller, opts(CONTROLLERS), (v) => update((nd) => { nd.controller = v; }, true)),
      checkField('Distance sensor (HC-SR04)', d.ultrasonic, (v) => update((nd) => { nd.ultrasonic = v; }, true), { hint: 'Brakes before obstacles; enables self-driving mode' })),
    card('Body and cargo', 'body', [],
      checkField('Body shell', d.shell, (v) => update((nd) => { nd.shell = v; }, true)),
      d.shell ? materialFields({ material: d.shellMaterial, infill: 20 }, (nd) => ({ set material(v) { nd.shellMaterial = v; }, set infill(v) {} }), update, 'Shell material')[0] : null,
      n('Cargo / payload', d.payload, (nd, v) => { nd.payload = v; }, { min: 0, max: 5000, step: 50, unit: 'g', slider: true })),
  );
  if ([d.chassis.material, d.shellMaterial].includes('custom')) root.append(customMaterialCard(d, update, card));
  return { setStatus: (a) => setStatus(a, worstStatus) };
}

export function renderCodeOptions(d, update) {
  return [
    selectField('Control', d.code.control, Object.entries(VEHICLE_CONTROL_MODES), (v) => update((nd) => { nd.code.control = v; if (v === 'wifi') nd.controller = 'esp32'; }, true)),
    checkField('Failsafe stop if the remote goes quiet', d.code.failsafe, (v) => update((nd) => { nd.code.failsafe = v; })),
    checkField('Smooth acceleration', d.code.ramp, (v) => update((nd) => { nd.code.ramp = v; })),
    d.ultrasonic ? checkField('Obstacle braking and auto mode', d.code.obstacle, (v) => update((nd) => { nd.code.obstacle = v; })) : null,
  ];
}
