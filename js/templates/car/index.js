// RC car template: design, physics checks, assembly, wiring and code.
import {
  MATERIALS, SERVOS, servoTorque, CONTROLLERS, DC_MOTORS, dcMotorAt, MOTOR_DRIVERS, BATTERIES,
  effectiveMaterial, check, gradeUtil, gradeMargin, fmt, deepMerge, pick, runtimeMin, G,
} from '../../core/index.js';
import { buildVehicleSketch, vehiclePins, VEHICLE_CONTROL_MODES } from '../../core/vehicle_sketch.js';

export { renderForm, renderCodeOptions } from './form.js';
export const loadModel = () => import('./model3d.js').then((m) => m.buildCarModel);
export const views = ['demo', 'explode', 'stress', 'com'];
export const CONTROL_MODES = VEHICLE_CONTROL_MODES;

export function defaultDesign() {
  return {
    template: 'car', version: 1, name: 'My RC car',
    chassis: { length: 220, width: 120, thickness: 4, material: 'acrylic', infill: 40 },
    wheels: { diameter: 65, width: 26 },
    wheelbase: 150, track: 140,
    drive: { layout: 'skid', motor: 'tt', motors: 4, driver: 'l298n' },
    steering: { servo: 'mg90s', maxDeg: 30 },
    battery: 'li18650', controller: 'esp32',
    ultrasonic: true, shell: false, shellMaterial: 'pla',
    payload: 200, slope: 10,
    code: { control: 'wifi', failsafe: true, ramp: true, obstacle: true },
    custom: { density: 1.2, strength: 40, E: 2.5 },
  };
}

export function normalizeDesign(d) {
  const out = deepMerge(defaultDesign(), d?.template === 'car' ? d : {});
  out.drive.motor = pick(out.drive.motor, DC_MOTORS, 'tt');
  out.drive.driver = pick(out.drive.driver, MOTOR_DRIVERS, 'l298n');
  out.drive.motors = out.drive.motors === 2 ? 2 : 4;
  if (!['skid', 'steer'].includes(out.drive.layout)) out.drive.layout = 'skid';
  out.steering.servo = pick(out.steering.servo, SERVOS, 'mg90s');
  out.battery = pick(out.battery, BATTERIES, 'li18650');
  out.controller = pick(out.controller, CONTROLLERS, 'esp32');
  out.chassis.material = pick(out.chassis.material, MATERIALS, 'acrylic');
  out.shellMaterial = pick(out.shellMaterial, MATERIALS, 'pla');
  if (!VEHICLE_CONTROL_MODES[out.code.control]) out.code.control = 'serial';
  return out;
}

export function controls(d) {
  return d.drive.layout === 'steer' ? [{ key: 'steer', name: 'Steering', min: -100, max: 100, home: 0, unit: '%' }] : [];
}
export const homePose = (d) => Object.fromEntries(controls(d).map((c) => [c.key, c.home]));

// Heights (mm) used by the physics and the 3D model
export function layout(d) {
  const r = d.wheels.diameter / 2;
  const mot = DC_MOTORS[d.drive.motor];
  const deckY = r + mot.size[2] / 2 + 2;            // motors hang under the deck at axle height
  return { r, deckY, topY: deckY + d.chassis.thickness, clearance: r - mot.size[2] / 2 };
}

export function analyze(d) {
  const mat = (p) => effectiveMaterial(p, d.custom);
  const bat = BATTERIES[d.battery];
  const drv = MOTOR_DRIVERS[d.drive.driver];
  const ctrl = CONTROLLERS[d.controller];
  const motor = DC_MOTORS[d.drive.motor];
  const n = d.drive.motors;
  const Lh = layout(d);
  const vMotor = Math.max(0, bat.volts - drv.drop);
  const mAt = dcMotorAt(d.drive.motor, vMotor);
  const checks = [];
  const partStatus = {};
  const mark = (id, s) => { const o = { fail: 0, warn: 1, pass: 2 }; if (!partStatus[id] || o[s] < o[partStatus[id]]) partStatus[id] = s; };

  // ---- masses (x forward, y up, z left) ----
  const c = d.chassis;
  const cm = mat(c);
  const items = [];
  const add = (id, name, mass, x, y, z = 0) => items.push({ id, name, mass, x, y, z });
  add('chassis', 'Chassis plate', c.length * c.width * c.thickness * cm.density / 1000, 0, Lh.deckY + c.thickness / 2);
  const wheelMass = Math.PI * (d.wheels.diameter / 2) ** 2 * d.wheels.width * 0.35 * 1.1 / 1000;
  const wb = d.wheelbase / 2, tr = d.track / 2;
  for (const [i, [x, z]] of [[wb, tr], [wb, -tr], [-wb, tr], [-wb, -tr]].entries()) add('wheel-' + i, 'Wheel', wheelMass, x, Lh.r, z);
  const motorPos = n === 4 ? [[wb, tr], [wb, -tr], [-wb, tr], [-wb, -tr]] : [[-wb, tr], [-wb, -tr]];
  motorPos.forEach(([x, z], i) => add('motor-' + i, motor.name, motor.mass + 5, x, Lh.r, z * 0.6));
  add('battery', bat.name, bat.mass, -c.length * 0.1, Lh.topY + 12);
  add('driver', drv.name, drv.mass, c.length * 0.12, Lh.topY + 10);
  add('controller', ctrl.name, ctrl.mass, -c.length * 0.3, Lh.topY + 8);
  if (d.drive.layout === 'steer') add('steer-servo', 'Steering servo + linkage', SERVOS[d.steering.servo].mass + 10, wb - 10, Lh.deckY - 10);
  if (d.ultrasonic) add('sonar', 'HC-SR04 distance sensor', 9, c.length / 2 - 10, Lh.topY + 15);
  if (d.shell) {
    const sm = mat({ material: d.shellMaterial, infill: 20 });
    const area = c.length * c.width + 2 * (c.length + c.width) * 45;
    add('shell', 'Body shell', area * 1.5 * sm.density / 1000, 0, Lh.topY + 35);
  }
  add('wires', 'Wires and screws', 25, 0, Lh.topY + 5);
  if (d.payload > 0) add('payload', 'Payload', d.payload, -c.length * 0.15, Lh.topY + 20 + Math.cbrt(d.payload) * 5);
  const mass = items.reduce((a, i) => a + i.mass, 0);
  const kg = mass / 1000;

  // ---- climbing ----
  const theta = d.slope * Math.PI / 180;
  const crr = 0.03;
  const force = kg * G * (Math.sin(theta) + crr * Math.cos(theta)) * 1.25; // N with an acceleration margin
  const r_m = Lh.r / 1000;
  const needKgcm = force * r_m / n * 10.197;
  const util = needKgcm / Math.max(0.01, mAt.stallKgcm);
  const tSt = gradeUtil(util, 0.5, 0.8);
  motorPos.forEach((_, i) => mark('motor-' + i, tSt));
  checks.push(check('climb', `Motor torque on a ${d.slope}° slope`, tSt, fmt.pct(util),
    `Each of the ${n} motors needs ${fmt.kgcm(needKgcm)} to climb a ${d.slope}° slope (with some margin to accelerate). At ${vMotor.toFixed(1)} V each ${motor.name} stalls at about ${fmt.kgcm(mAt.stallKgcm)}.`,
    tSt === 'pass' ? '' : 'Use stronger motors, smaller wheels (more torque, less speed), 4WD instead of 2WD, or a lighter build.', motorPos.map((_, i) => 'motor-' + i)));

  // traction
  const mu = 0.7;
  const tractionLimit = Math.atan(n === 4 ? mu : mu * 0.55) * 180 / Math.PI;
  const trSt = d.slope <= tractionLimit * 0.8 ? 'pass' : d.slope <= tractionLimit ? 'warn' : 'fail';
  checks.push(check('traction', 'Grip on the slope', trSt, `max ~${Math.round(tractionLimit)}°`,
    `With rubber tires on a hard surface, ${n === 4 ? 'all-wheel drive' : 'rear-wheel drive'} can climb about ${Math.round(tractionLimit)}° before the wheels spin.`,
    trSt === 'pass' ? '' : 'Drive all four wheels, add weight over the driven wheels, or use grippier tires.'));

  // ---- speed ----
  const v = mAt.rpm * 0.8 * Math.PI * d.wheels.diameter / 60000; // m/s
  checks.push(check('speed', 'Top speed', 'info', `${(v * 3.6).toFixed(1)} km/h`,
    `${Math.round(mAt.rpm * 0.8)} rpm under load × ${d.wheels.diameter} mm wheels ≈ ${v.toFixed(2)} m/s. Bigger wheels go faster but climb worse.`));

  // ---- driver and voltages ----
  const perChannel = Math.ceil(n / 2);
  const chPeak = perChannel * mAt.stallA * 0.7;
  const dU = chPeak / drv.ampsPerChannel;
  const dSt = dU <= 0.8 ? 'pass' : dU <= 1.2 ? 'warn' : 'fail';
  mark('driver', dSt);
  checks.push(check('driver', 'Motor driver current', dSt, `${fmt.a(chPeak)} / ${fmt.a(drv.ampsPerChannel)}`,
    `${perChannel} motor${perChannel > 1 ? 's' : ''} share each driver channel, pulling about ${fmt.a(chPeak)} when they strain. The ${drv.name} handles ${fmt.a(drv.ampsPerChannel)} per channel.`,
    dSt === 'pass' ? '' : 'Choose a bigger driver (BTS7960 for large motors) or smaller motors.', ['driver']));

  const vIssues = [];
  let vSt = 'pass';
  if (bat.volts < drv.vmin || bat.volts > drv.vmax) { vSt = 'fail'; vIssues.push(`The ${drv.name} needs ${drv.vmin}–${drv.vmax} V, the battery gives ${bat.volts} V.`); }
  if (vMotor > motor.vMax * 1.4) { vSt = 'fail'; vIssues.push(`Motors get ${vMotor.toFixed(1)} V but are rated up to ${motor.vMax} V: they'll burn out.`); }
  else if (vMotor > motor.vMax * 1.05) { if (vSt === 'pass') vSt = 'warn'; vIssues.push(`Motors get ${vMotor.toFixed(1)} V, above their ${motor.vMax} V rating: faster, but they run hot and wear sooner.`); }
  if (vMotor < motor.vNom * 0.6) { if (vSt === 'pass') vSt = 'warn'; vIssues.push(`Motors only get ${vMotor.toFixed(1)} V (rated ${motor.vNom} V), so they'll be slow and weak.`); }
  if (drv.drop >= 1.5) vIssues.push(`The ${drv.name} wastes about ${drv.drop} V as heat.`);
  checks.push(check('voltage', 'Voltages', vSt, `${bat.volts} V → ${vMotor.toFixed(1)} V`, vIssues.join(' ') || `Battery, driver and motors all match: motors get about ${vMotor.toFixed(1)} V.`,
    vSt === 'pass' ? '' : 'Match the battery to the motors\' voltage, or use a driver with less voltage loss (TB6612, DRV8833).'));

  const peakA = n * mAt.stallA * 0.6 + 0.3;
  const bSt = peakA <= bat.maxA * 0.8 ? 'pass' : peakA <= bat.maxA ? 'warn' : 'fail';
  mark('battery', bSt);
  checks.push(check('battery-current', 'Battery current', bSt, `${fmt.a(peakA)} / ${fmt.a(bat.maxA)}`,
    `Peak draw about ${fmt.a(peakA)}; the battery can safely give ${fmt.a(bat.maxA)}.`, bSt === 'pass' ? '' : 'Use a battery with a higher discharge rating (LiPo).', ['battery']));
  const typical = n * (mAt.freeA + 0.3 * (mAt.stallA - mAt.freeA)) + 0.15;
  checks.push(check('runtime', 'Battery runtime', 'info', `~${Math.round(runtimeMin(bat.mAh, typical))} min`,
    `Driving around at a typical ${fmt.a(typical)}. ${bat.chem === 'LiPo' ? 'Use a LiPo charger and stop at 3.5 V per cell.' : ''}`));

  // ---- chassis strength ----
  const F = kg * G * 1.5;                              // N, with bumps
  const I = c.width * c.thickness ** 3 / 12;
  const M = F * d.wheelbase / 4;
  const sigma = M * (c.thickness / 2) / I;
  const sf = cm.strength / sigma;
  const brittle = MATERIALS[c.material].brittle;
  const sSt = gradeMargin(sf, brittle ? 4 : 3, brittle ? 2 : 1.5);
  const sag = F * d.wheelbase ** 3 / (48 * cm.E * 1000 * I);
  const sagSt = sag <= 1 ? 'pass' : sag <= 3 ? 'warn' : 'fail';
  const chSt = { fail: 0, warn: 1, pass: 2 }[sSt] < { fail: 0, warn: 1, pass: 2 }[sagSt] ? sSt : sagSt;
  mark('chassis', chSt);
  checks.push(check('chassis', 'Chassis strength', chSt, `${sf > 99 ? '>99' : sf.toFixed(1)}× · ${sag.toFixed(1)} mm`,
    `Loaded between the axles (with 1.5× for bumps), the plate has a ${sf > 99 ? '>99' : sf.toFixed(1)}× safety factor and sags ${sag.toFixed(1)} mm in the middle.`,
    chSt === 'pass' ? '' : 'Use a thicker plate (thickness matters most), a stiffer material, or a shorter wheelbase.', ['chassis']));

  // ---- rollover ----
  const com = items.reduce((a, i) => a + i.mass * i.y, 0) / mass;
  const aRoll = (d.track / 2) / com;                    // in g
  const rSt = aRoll >= 0.8 ? 'pass' : aRoll >= 0.5 ? 'warn' : 'fail';
  const minR = v * v / (Math.min(aRoll, mu) * G);
  checks.push(check('rollover', 'Rolling over in turns', rSt, `${aRoll.toFixed(2)} g`,
    `The center of mass is ${Math.round(com)} mm up and the wheels are ${d.track} mm apart, so it would tip at ${aRoll.toFixed(2)} g sideways. ${aRoll >= mu ? 'The tires slide before that, which is safer.' : 'It can roll before the tires slide.'} At top speed, keep turns wider than about ${minR.toFixed(1)} m.`,
    rSt === 'pass' ? '' : 'Widen the track, lower heavy parts (battery under the deck), or use smaller wheels.'));

  const clr = Lh.clearance;
  checks.push(check('clearance', 'Ground clearance', clr >= 8 ? 'pass' : clr >= 4 ? 'warn' : 'fail', `${Math.round(clr)} mm`,
    'The motors hang below the deck between the wheels; this is the gap under them.',
    clr >= 8 ? '' : 'Use bigger wheels or mount the motors higher.'));

  // ---- steering ----
  if (d.drive.layout === 'steer') {
    const sv = SERVOS[d.steering.servo];
    const front = kg * 0.45;
    const scrub = (d.wheels.width * 0.5 + 5) / 10; // cm
    const need = front * mu * scrub;
    const avail = servoTorque(d.steering.servo, 5);
    const u = need / avail;
    const st = gradeUtil(u, 0.5, 0.8);
    mark('steer-servo', st);
    checks.push(check('steer', 'Steering servo torque', st, fmt.pct(u),
      `Turning the front wheels while standing still needs about ${fmt.kgcm(need)}; the ${sv.name} gives ${fmt.kgcm(avail)} at 5 V.`,
      st === 'pass' ? '' : 'Use a stronger steering servo.', ['steer-servo']));
  } else {
    checks.push(check('steer', 'Steering', 'info', 'Tank-style', 'It turns by running the left and right wheels at different speeds, like a tank. Simple and strong, but it scuffs tires on carpet.'));
  }

  // ---- controller ----
  const issues = [];
  let cSt = 'pass';
  if (d.code.control === 'wifi' && !ctrl.wifi) { cSt = 'fail'; issues.push(`${ctrl.name} has no Wi-Fi. Choose the ESP32.`); }
  if (d.code.control === 'bluetooth' && !ctrl.bt) issues.push('An HC-05 Bluetooth module is added to the parts list.');
  if (ctrl.board === 'esp32' && d.ultrasonic) issues.push('The HC-SR04 echo pin outputs 5 V: use a 1 kΩ/2 kΩ divider into the ESP32.');
  issues.push(`Power the ${ctrl.name} from a 5 V regulator (or the L298N's 5 V pin when the battery is 12 V or less).`);
  checks.push(check('controller', 'Controller and pins', cSt, cSt === 'pass' ? 'OK' : 'Problem', issues.join(' ')));
  checks.push(check('estimates', 'About these numbers', 'info', 'Estimates', 'Simplified physics with typical part specs. Real motors vary a lot between sellers: check yours.'));

  // ---- parts ----
  const parts = [
    { id: 'chassis', group: 'Structure', name: 'Chassis plate', spec: `${c.length} × ${c.width} × ${c.thickness} mm`, material: c.material, infill: c.infill, qty: 1, mass: items[0].mass },
    { id: 'wheels', group: 'Structure', name: 'Wheels with rubber tires', spec: `Ø${d.wheels.diameter} × ${d.wheels.width} mm`, qty: 4, mass: wheelMass },
    ...(d.shell ? [{ id: 'shell', group: 'Structure', name: 'Body shell', spec: '1.5 mm wall', material: d.shellMaterial, infill: 20, qty: 1, mass: items.find((i) => i.id === 'shell').mass }] : []),
    { id: 'motors', group: 'Drive', name: motor.name, spec: `${motor.vNom} V, ${motor.rpm} rpm`, qty: n, mass: motor.mass },
    { id: 'brackets', group: 'Drive', name: 'Motor brackets and screws', spec: '', qty: n, mass: 5 },
    ...(n === 2 ? [{ id: 'caster', group: 'Drive', name: 'Free-spinning front wheels on an axle', spec: '', qty: 1, mass: 0, note: 'included above' }] : []),
    { id: 'driver', group: 'Electronics', name: drv.name, spec: `${drv.vmin}–${drv.vmax} V, ${drv.ampsPerChannel} A/ch`, qty: 1, mass: drv.mass },
    { id: 'controller', group: 'Electronics', name: ctrl.name, spec: '', qty: 1, mass: ctrl.mass },
    { id: 'battery', group: 'Electronics', name: bat.name, spec: bat.chem, qty: 1, mass: bat.mass },
    { id: 'reg', group: 'Electronics', name: '5 V buck regulator (for the controller)', spec: '≥1 A', qty: 1, mass: 0, note: 'small' },
    { id: 'switch', group: 'Electronics', name: 'Power switch', spec: 'rated ≥ 5 A', qty: 1, mass: 0, note: 'small' },
    ...(d.drive.layout === 'steer' ? [{ id: 'steer-servo', group: 'Drive', name: SERVOS[d.steering.servo].name + ' + steering linkage', spec: `±${d.steering.maxDeg}°`, qty: 1, mass: SERVOS[d.steering.servo].mass + 10 }] : []),
    ...(d.ultrasonic ? [{ id: 'sonar', group: 'Electronics', name: 'HC-SR04 distance sensor', spec: '2–400 cm', qty: 1, mass: 9 }] : []),
    ...(d.code.control === 'bluetooth' && !ctrl.bt ? [{ id: 'bt', group: 'Electronics', name: 'HC-05 Bluetooth module', spec: '', qty: 1, mass: 3 }] : []),
    { id: 'wires', group: 'Electronics', name: 'Wires, screws, standoffs', spec: '', qty: 1, mass: 25 },
  ];

  const massById = Object.fromEntries(items.map((i) => [i.id, i.mass]));
  const worst = checks.some((x) => x.status === 'fail') ? 'fail' : checks.some((x) => x.status === 'warn') ? 'warn' : 'pass';
  return {
    checks, partStatus, parts, massById, items, worst, live: {},
    summary: { totalMass: mass - d.payload, tiles: [
      ['Total mass', fmt.g(mass - d.payload), d.payload ? `+ ${fmt.g(d.payload)} payload` : 'no payload'],
      ['Top speed', `${(v * 3.6).toFixed(1)} km/h`, `${Math.round(mAt.rpm * 0.8)} rpm loaded`],
      ['Climbs', `${d.slope}° at ${fmt.pct(util)}`, 'of motor stall torque'],
      ['Runtime', `~${Math.round(runtimeMin(bat.mAh, typical))} min`, `${bat.mAh} mAh`],
    ] },
  };
}

export function assemblySteps(d) {
  const c = d.chassis, m = MATERIALS[c.material];
  const how = m.printed ? `3D print in ${m.name.split(' ')[0]}` : m.metal ? `Cut from ${m.name}` : `Cut from ${m.name}`;
  const motor = DC_MOTORS[d.drive.motor];
  const s = [
    { n: 1, title: 'Make the chassis plate', text: `${how}: ${c.length} × ${c.width} mm, ${c.thickness} mm thick. Mark the axle lines ${d.wheelbase} mm apart and drill holes for the motor brackets.`, tip: 'Put the heavy battery low and between the axles for the best balance.' },
    { n: 2, title: 'Mount the motors', text: `Fix the ${d.drive.motors} × ${motor.name} under the plate with brackets${d.drive.motors === 2 ? ' at the rear, and an axle with two free wheels at the front' : ', one at each corner'}.`, tip: 'Solder a 100 nF capacitor across each motor\'s terminals to cut electrical noise.' },
    { n: 3, title: 'Fit the wheels', text: `Press the Ø${d.wheels.diameter} mm wheels onto the motor shafts (${d.track} mm apart side to side).`, tip: 'Check every wheel spins freely by hand.' },
  ];
  let n = 4;
  if (d.drive.layout === 'steer') s.push({ n: n++, title: 'Add the steering', text: `Mount the ${SERVOS[d.steering.servo].name} at the front and link it to the front wheel knuckles. Center the servo at 90° before fixing the horn.`, tip: `Set the end stops so the wheels turn no more than ${d.steering.maxDeg}° each way.` });
  s.push({ n: n++, title: 'Mount the electronics', text: `Fix the battery between the axles, then the ${MOTOR_DRIVERS[d.drive.driver].name} and ${CONTROLLERS[d.controller].name} on top${d.ultrasonic ? ', and the distance sensor facing forward at the front' : ''}. Add a power switch on the battery lead.`, tip: 'Use Velcro for the battery so it is easy to swap.' });
  s.push({ n: n++, title: 'Wire it up', text: 'Follow the Wiring tab. Connect all grounds together and keep motor wires away from signal wires.', tip: 'Test with the wheels off the ground: if a side runs backwards, swap that motor\'s two wires.' });
  if (d.shell || d.payload > 0) s.push({ n: n++, title: d.shell ? 'Fit the body shell' : 'Load the cargo', text: d.shell ? 'Fix the shell with clips or Velcro so you can reach the battery.' : `Strap the ${d.payload} g cargo down near the middle so it can't slide.`, tip: '' });
  return s;
}

export function stepOf(d, partId) {
  const steer = d.drive.layout === 'steer';
  const base = { chassis: 1, motor: 2, wheel: 3, 'steer-servo': 4 };
  const e = steer ? 5 : 4;
  const key = partId.replace(/-\d+$/, '');
  if (key in base) return base[key];
  if (['battery', 'driver', 'controller', 'sonar', 'wires'].includes(key)) return e;
  return e + 2;
}

export function wiring(d) {
  const ctrl = CONTROLLERS[d.controller];
  const drv = MOTOR_DRIVERS[d.drive.driver];
  const bat = BATTERIES[d.battery];
  const P = vehiclePins(sketchOpts(d));
  const nm = (p) => (ctrl.board === 'avr' ? (String(p).startsWith('A') ? p : 'D' + p) : 'GPIO ' + p);
  const rows = [
    { from: `${bat.name} +`, to: 'Power switch → driver motor supply (VM / 12V / B+)', wire: 'Red, 18–20 AWG', note: '' },
    { from: `${bat.name} −`, to: 'Driver GND', wire: 'Black, 18–20 AWG', note: '' },
    { from: 'Battery + (after switch)', to: '5 V regulator in → out to controller 5V/VIN', wire: 'Red', note: 'The L298N\'s 5V pin works too when the battery is ≤ 12 V' },
    { from: 'Driver GND', to: `${ctrl.name} GND`, wire: 'Black', note: 'Common ground: required' },
  ];
  for (const [k, v] of Object.entries(P)) {
    if (k === 'STEER') rows.push({ from: `${nm(v)}`, to: 'Steering servo signal (red → 5 V regulator, brown → GND)', wire: 'Orange', note: '' });
    else if (k === 'TRIG') rows.push({ from: nm(v), to: 'HC-SR04 TRIG (VCC → 5 V, GND → GND)', wire: 'Jumper', note: '' });
    else if (k === 'ECHO') rows.push({ from: 'HC-SR04 ECHO', to: nm(v), wire: 'Jumper', note: ctrl.board === 'esp32' ? 'Through a 1 kΩ/2 kΩ divider: ECHO is 5 V' : '' });
    else rows.push({ from: nm(v), to: `${drv.name} ${k.replace('_', ' ')}`, wire: 'Jumper', note: k === 'STBY' ? 'Held high to enable the driver' : k.startsWith('EN') ? 'Remove the ENA/ENB jumper caps' : '' });
  }
  const sides = d.drive.layout === 'skid' ? 'Left motors → channel A outputs, right motors → channel B' : 'Rear motors → channels A and B';
  rows.push({ from: 'Motors', to: sides, wire: 'Motor leads', note: d.drive.motors === 4 && d.drive.layout === 'skid' ? 'Two motors per side in parallel' : '' });
  if (d.code.control === 'bluetooth' && !ctrl.bt) rows.push({ from: 'HC-05 TXD / RXD', to: 'D0 / D1 (RXD through a 1 kΩ/2 kΩ divider)', wire: 'Jumpers', note: 'Unplug while uploading' });
  return { rows, warnings: ['Switch the battery off before changing any wiring.', 'Connect all grounds together.', ...(bat.chem === 'LiPo' ? ['LiPo packs can catch fire if punctured or over-discharged. Use a LiPo charger and a low-voltage alarm.'] : [])] };
}

export function sketchOpts(d) {
  return {
    title: d.name, controller: d.controller, mode: d.code.control, device: 'RoboCar',
    drive: { kind: 'dc', driver: d.drive.driver, layout: d.drive.layout },
    steerServo: d.drive.layout === 'steer', maxSteerDeg: d.steering.maxDeg,
    features: { failsafe: d.code.failsafe, ramp: d.code.ramp, obstacle: d.ultrasonic && d.code.obstacle },
    safety: ['    - Test with the wheels off the ground first.', '    - If a side spins backwards, swap that motor\'s two wires.'],
  };
}
export const generateCode = (d) => buildVehicleSketch(sketchOpts(d));
