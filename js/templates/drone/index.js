// Drone (quadcopter) template: thrust-to-weight, hover current, flight time,
// prop clearance, arm strength, battery/ESC ratings, and flight-controller setup.
import {
  MATERIALS, DRONE_POWER, ESCS, FLIGHT_CONTROLLERS, BATTERIES, effectiveMaterial,
  check, gradeMargin, fmt, deepMerge, pick, runtimeMin, G,
} from '../../core/index.js';

export { renderForm, renderCodeOptions } from './form.js';
export const loadModel = () => import('./model3d.js').then((m) => m.buildDroneModel);
export const views = ['demo', 'explode', 'stress', 'com'];
export const CONTROL_MODES = {};

export function defaultDesign() {
  return {
    template: 'drone', version: 1, name: 'My 5-inch quad',
    frame: { wheelbase: 220, armWidth: 12, armThickness: 5, plate: 2, material: 'carbon', infill: 40 },
    power: 'f2306', esc: 'e45', battery: 'li4s1500', fc: 'f405',
    extras: { camera: true, gps: false, release: false },
    payload: 0,
    code: { dshot: 'DSHOT600', propsOut: true },
    custom: { density: 1.2, strength: 40, E: 2.5 },
  };
}

export function normalizeDesign(d) {
  const o = deepMerge(defaultDesign(), d?.template === 'drone' ? d : {});
  o.frame.material = pick(o.frame.material, MATERIALS, 'carbon');
  o.power = pick(o.power, DRONE_POWER, 'f2306');
  o.esc = pick(o.esc, ESCS, 'e45');
  o.battery = pick(o.battery, BATTERIES, 'li4s1500');
  o.fc = pick(o.fc, FLIGHT_CONTROLLERS, 'f405');
  if (!['DSHOT300', 'DSHOT600'].includes(o.code.dshot)) o.code.dshot = 'DSHOT600';
  return o;
}

export const controls = () => [];
export const homePose = () => ({});
const cellsOf = (b) => Math.round(BATTERIES[b].volts / 3.7);

export function geometry(d) {
  const p = DRONE_POWER[d.power];
  const arm = d.frame.wheelbase / 2;
  const plate = Math.max(36, d.frame.wheelbase * 0.28);
  return { arm, plate, propD: p.propIn * 25.4, side: d.frame.wheelbase / Math.SQRT2 };
}

export function analyze(d) {
  const mat = (x) => effectiveMaterial(x, d.custom);
  const p = DRONE_POWER[d.power];
  const esc = ESCS[d.esc];
  const bat = BATTERIES[d.battery];
  const fc = FLIGHT_CONTROLLERS[d.fc];
  const geo = geometry(d);
  const fm = mat(d.frame);
  const checks = [];
  const partStatus = {};
  const mark = (id, s) => { const o = { fail: 0, warn: 1, pass: 2 }; if (!partStatus[id] || o[s] < o[partStatus[id]]) partStatus[id] = s; };

  // ---- masses ----
  const items = [];
  const add = (id, name, mass, y = 0, x = 0) => items.push({ id, name, mass, y, x });
  const armLen = geo.arm - geo.plate * 0.35;
  const armMass = armLen * d.frame.armWidth * d.frame.armThickness * fm.density / 1000;
  for (let i = 0; i < 4; i++) add('arm-' + i, 'Arm', armMass);
  add('plates', 'Top and bottom plates', 2 * geo.plate ** 2 * d.frame.plate * fm.density / 1000, 10);
  const propMass = p.propIn ** 2 * 0.16;
  for (let i = 0; i < 4; i++) add('motor-' + i, p.name.split(' +')[0] + ' motor + prop', p.motorMass + propMass, 12);
  add('esc', esc.name + ' (4 in 1 or 4 singles)', esc.mass * 4, 8);
  add('fc', fc.name, fc.mass + 3, 18);
  add('battery', bat.name, bat.mass, 35);
  if (d.extras.camera) add('camera', 'FPV camera + video transmitter', 18, 15, geo.plate / 2);
  if (d.extras.gps) add('gps', 'GPS module + mast', 22, 60);
  if (d.extras.release) add('release', 'Payload release servo + hook', 14, -12);
  add('extras', 'Receiver, antenna, straps, wires', 28, 12);
  if (d.payload > 0) add('payload', 'Payload', d.payload, -60);
  const auw = items.reduce((a, i) => a + i.mass, 0);

  // ---- thrust ----
  const cells = cellsOf(d.battery);
  const vf = Math.max(0.4, Math.min(1.6, cells / p.cells));
  const thrustMotor = p.thrust * vf ** 1.5;
  const thrust = 4 * thrustMotor;
  const twr = thrust / auw;
  const twSt = twr >= 2 ? 'pass' : twr >= 1.5 ? 'warn' : 'fail';
  for (let i = 0; i < 4; i++) mark('motor-' + i, twSt);
  checks.push(check('twr', 'Thrust-to-weight', twSt, `${twr.toFixed(1)} : 1`,
    `${fmt.g(thrust)} of total thrust lifting ${fmt.g(auw)}. You want at least 2:1 to fly with control (4:1+ for freestyle, 2–3:1 for long flights). ${twr < 1 ? 'Below 1:1 it can\'t take off at all.' : ''}`,
    twSt === 'pass' ? '' : 'Lighten it (smaller battery, lighter frame, less payload) or use a bigger power system.', [...Array(4)].map((_, i) => 'motor-' + i)));

  // ---- cell count ----
  const cSt = cells === p.cells ? 'pass' : cells < p.cells ? 'warn' : cells - p.cells >= 2 ? 'fail' : 'warn';
  mark('battery', cSt);
  checks.push(check('cells', 'Battery cell count', cSt, `${cells}S on ${p.cells}S motors`,
    cells === p.cells ? 'The battery matches the motors.' : cells < p.cells ? 'Fewer cells than the motors are made for: less thrust and sluggish.' : 'More cells than the motors are made for: they will overheat and can burn out.',
    cSt === 'pass' ? '' : `Use a ${p.cells}S battery with this power system.`, ['battery']));

  // ---- currents ----
  const ampsMotor = p.amps * vf ** 1.5;
  const eu = ampsMotor / esc.amps;
  const eSt = eu <= 0.83 ? 'pass' : eu <= 1 ? 'warn' : 'fail';
  mark('esc', eSt);
  checks.push(check('esc', 'ESC rating', eSt, `${fmt.a(ampsMotor)} / ${fmt.a(esc.amps)}`,
    `Each motor pulls about ${fmt.a(ampsMotor)} at full throttle; the ESCs are rated ${fmt.a(esc.amps)}. Keep 20% spare.`,
    eSt === 'pass' ? '' : `Choose ESCs of at least ${Math.ceil(ampsMotor * 1.2)} A.`, ['esc']));
  const maxA = 4 * ampsMotor * 0.85 + 1;   // all four rarely peak at once
  const bSt = maxA <= bat.maxA * 0.8 ? 'pass' : maxA <= bat.maxA ? 'warn' : 'fail';
  mark('battery', bSt);
  checks.push(check('battery-current', 'Battery discharge rating', bSt, `${fmt.a(maxA)} / ${fmt.a(bat.maxA)}`,
    `Full throttle draws about ${fmt.a(maxA)}; the battery's C rating allows ${fmt.a(bat.maxA)}. Pushing past it sags the voltage and puffs the pack.`,
    bSt === 'pass' ? '' : 'Use a battery with a higher C rating or more capacity.', ['battery']));

  // ---- hover and flight time ----
  const hover = Math.min(1, auw / thrust);
  const hoverA = 4 * ampsMotor * hover ** 1.2 + 0.6;   // props are less efficient at low throttle
  const mins = runtimeMin(bat.mAh, hoverA);
  const ftSt = hover >= 1 ? 'fail' : mins >= 5 ? 'pass' : mins >= 3 ? 'warn' : 'fail';
  checks.push(check('flight', 'Flight time (hovering)', ftSt, hover >= 1 ? 'Can\'t hover' : `~${mins.toFixed(1)} min`,
    hover >= 1 ? 'It needs more than full throttle just to hover.' : `Hovers at about ${Math.round(hover * 100)}% throttle, drawing ${fmt.a(hoverA)}. Using 80% of the ${bat.mAh} mAh pack. Fast flying roughly halves this.`,
    ftSt === 'pass' ? '' : 'Lighten the drone or use a bigger battery (but more battery is more weight: try a step up and check again).'));

  // ---- props fit ----
  const gap = geo.side - geo.propD;
  const pSt = gap >= 8 ? 'pass' : gap >= 2 ? 'warn' : 'fail';
  checks.push(check('props', 'Propeller clearance', pSt, `${Math.round(gap)} mm gap`,
    `Neighbouring motors are ${Math.round(geo.side)} mm apart and the props are ${Math.round(geo.propD)} mm across.`,
    pSt === 'pass' ? '' : `Props would hit each other. Use a frame of at least ${Math.ceil((geo.propD + 10) * Math.SQRT2 / 5) * 5} mm wheelbase or smaller props.`));

  // ---- arm strength ----
  const F = thrustMotor / 1000 * G * 2;   // N, 2× for hard manoeuvres and bumps
  const I = d.frame.armWidth * d.frame.armThickness ** 3 / 12;
  const M = F * armLen;
  const sigma = M * (d.frame.armThickness / 2) / I;
  const sf = fm.strength / sigma;
  const brittle = MATERIALS[d.frame.material].brittle;
  const aSt = gradeMargin(sf, brittle ? 4 : 3, brittle ? 2 : 1.5);
  const flex = F * armLen ** 3 / (3 * fm.E * 1000 * I);
  for (let i = 0; i < 4; i++) mark('arm-' + i, aSt);
  checks.push(check('arms', 'Arm strength', aSt, `${sf > 99 ? '>99' : sf.toFixed(1)}×`,
    `At twice full thrust (hard flips, bumps) each arm sees ${sigma.toFixed(0)} MPa, against about ${fm.strength.toFixed(0)} MPa for ${MATERIALS[d.frame.material].name}. Arm tips flex ${flex.toFixed(2)} mm, ${flex > 0.5 ? 'which can cause vibration (jello in video, hot motors).' : 'stiff enough.'}`,
    aSt === 'pass' ? (flex > 0.5 ? 'Thicker arms would cut vibration.' : '') : 'Make the arms thicker (thickness matters most) or use carbon fiber.', [...Array(4)].map((_, i) => 'arm-' + i)));

  // ---- payload and rules ----
  if (d.payload > 0) {
    checks.push(check('payload', 'Payload', d.extras.release ? 'pass' : 'info', fmt.g(d.payload),
      `Carried ${fmt.g(d.payload)} costs thrust and flight time (included above).${d.extras.release ? ' The release servo can drop it on a switch.' : ' Add the release servo to drop it.'}`, ''));
  }
  checks.push(check('rules', 'Rules and safety', 'info', auw >= 250 ? 'Register' : 'Under 250 g',
    `${auw >= 250 ? 'At 250 g or more, many countries require registration and an operator ID. ' : 'Under 250 g is lightly regulated in many countries, but local rules vary. '}Never fly over people. Take the props off whenever it's on the bench and plugged in.`));
  checks.push(check('estimates', 'About these numbers', 'info', 'Estimates', 'Thrust figures are typical static bench numbers for each motor and prop combo. Your real thrust depends on the exact prop, battery health and temperature.'));

  const parts = [
    { id: 'arms', group: 'Frame', name: 'Arms', spec: `${Math.round(armLen)} × ${d.frame.armWidth} × ${d.frame.armThickness} mm`, material: d.frame.material, infill: d.frame.infill, qty: 4, mass: armMass },
    { id: 'plates', group: 'Frame', name: 'Top and bottom plates', spec: `${Math.round(geo.plate)} mm square, ${d.frame.plate} mm`, material: d.frame.material, infill: d.frame.infill, qty: 2, mass: items.find((i) => i.id === 'plates').mass / 2 },
    { id: 'motors', group: 'Power', name: p.name.split(' +')[0] + ' brushless motor', spec: `${p.cells}S`, qty: 4, mass: p.motorMass },
    { id: 'props', group: 'Power', name: `${p.propIn}" propellers (2 CW, 2 CCW)`, spec: 'carry spares', qty: 4, mass: propMass },
    { id: 'esc', group: 'Electronics', name: esc.name, spec: 'BLHeli_32 or Bluejay firmware', qty: 4, mass: esc.mass },
    { id: 'fc', group: 'Electronics', name: fc.name, spec: fc.firmware, qty: 1, mass: fc.mass },
    { id: 'rx', group: 'Electronics', name: 'Radio receiver (ELRS) + transmitter', spec: '', qty: 1, mass: 3 },
    { id: 'battery', group: 'Electronics', name: bat.name, spec: 'XT60 plug', qty: 1, mass: bat.mass },
    ...(d.extras.camera ? [{ id: 'camera', group: 'Electronics', name: 'FPV camera + video transmitter', spec: '', qty: 1, mass: 18 }] : []),
    ...(d.extras.gps ? [{ id: 'gps', group: 'Electronics', name: 'GPS module + mast', spec: '', qty: 1, mass: 22 }] : []),
    ...(d.extras.release ? [{ id: 'release', group: 'Electronics', name: 'Micro servo + drop hook (+ Arduino Nano)', spec: '', qty: 1, mass: 14 }] : []),
    { id: 'extras', group: 'Electronics', name: 'Straps, standoffs, wires, smoke stopper', spec: '', qty: 1, mass: 25 },
  ];
  const massById = Object.fromEntries(items.map((i) => [i.id, i.mass]));
  const worst = checks.some((x) => x.status === 'fail') ? 'fail' : checks.some((x) => x.status === 'warn') ? 'warn' : 'pass';
  return {
    checks, partStatus, parts, massById, worst, live: {},
    physics: { twr, hover, auw },
    summary: { totalMass: auw - d.payload, tiles: [
      ['All-up weight', fmt.g(auw), d.payload ? `incl. ${fmt.g(d.payload)} payload` : 'ready to fly'],
      ['Thrust-to-weight', `${twr.toFixed(1)} : 1`, `${fmt.g(thrust)} thrust`],
      ['Flight time', hover >= 1 ? '—' : `~${mins.toFixed(1)} min`, `hover at ${Math.round(hover * 100)}%`],
      ['Max current', fmt.a(maxA), `${cells}S battery`],
    ] },
  };
}

export function assemblySteps(d) {
  const fc = FLIGHT_CONTROLLERS[d.fc];
  const m = MATERIALS[d.frame.material];
  let n = 1;
  return [
    { n: n++, title: 'Build the frame', text: `${m.printed ? `Print the arms and plates in ${m.name.split(' ')[0]}` : `Cut the arms and plates from ${m.name}`}, then bolt the four arms between the plates in an X.`, tip: 'Use thread-locker on every frame screw: vibration loosens them.' },
    { n: n++, title: 'Mount the motors', text: 'Screw a motor to the end of each arm. Make sure the screws don\'t touch the motor windings (spin by hand: it must be smooth).', tip: 'Front-right and back-left spin one way, the other two the other way.' },
    { n: n++, title: 'Install the ESC and flight controller stack', text: `Mount the ESC on soft rubber grommets, then the ${fc.name} on top, arrow facing forward. Solder each motor's three wires to its ESC pads.`, tip: 'Solder the battery lead with a capacitor (35 V for 4S, 50 V for 6S) across it.' },
    { n: n++, title: 'Add the receiver and extras', text: `Fit the radio receiver${d.extras.camera ? ', the FPV camera at the front' : ''}${d.extras.gps ? ', the GPS on a mast away from power wires' : ''}${d.extras.release ? ', and the release servo and hook underneath' : ''}.`, tip: '' },
    { n: n++, title: 'Strap on the battery', text: 'Use a battery strap and a grippy pad on the top plate. Plug in through a smoke stopper the first time.', tip: 'A smoke stopper cuts power if there\'s a short, saving your electronics.' },
    { n: n++, title: 'Set up and test (props off)', text: `Connect to ${fc.firmware === 'Betaflight' ? 'Betaflight Configurator' : 'Mission Planner'}, paste the setup from the Code tab, check motor order and direction, and set your arm switch.`, tip: 'Only fit the props for the first hover, outdoors, away from people.' },
    { n: n++, title: 'Fit the propellers', text: 'Fit each prop to match its motor\'s spin direction (props out: front props spin away from the camera view at the top).', tip: '' },
  ];
}

export function stepOf(d, id) {
  const k = id.replace(/-\d+$/, '');
  return { arm: 1, plates: 1, motor: 2, esc: 3, fc: 3, camera: 4, gps: 4, release: 4, extras: 4, battery: 5, prop: 7, payload: 5 }[k] ?? 4;
}

export function wiring(d) {
  const fc = FLIGHT_CONTROLLERS[d.fc];
  const rows = [
    { from: 'Battery (XT60)', to: 'ESC battery pads + low-ESR capacitor', wire: '14–16 AWG silicone', note: 'Double-check + and −: reversing it destroys the ESC' },
    { from: 'ESC motor pads 1–4', to: 'Motors 1–4 (3 wires each)', wire: 'Motor leads', note: 'Wrong spin direction is fixed in software, not by re-soldering' },
    { from: 'ESC 8-pin harness', to: `${fc.name}`, wire: 'Supplied cable', note: 'Carries motor signals, current sensor and battery voltage' },
    { from: 'Receiver (ELRS) TX / RX / 5V / GND', to: 'FC UART RX / TX / 5V / GND', wire: '4 wires', note: 'TX goes to RX, and RX to TX' },
  ];
  if (d.extras.camera) rows.push({ from: 'FPV camera + VTX', to: 'FC camera and VTX pads (or 9 V/5 V pads)', wire: '', note: 'Never power a VTX without its antenna' });
  if (d.extras.gps) rows.push({ from: 'GPS TX / RX / 5V / GND', to: 'FC spare UART', wire: '', note: 'Keep it away from the ESC and VTX' });
  if (d.extras.release) rows.push({ from: 'Receiver spare channel (PWM out) or FC servo output', to: 'Arduino Nano D2 (see Code tab) → servo on D9', wire: '', note: 'Or use the FC\'s servo output directly (ArduPilot: SERVO9_FUNCTION = 28)' });
  return { rows, warnings: ['Props OFF whenever the drone is on the bench with a battery plugged in.', 'Use a smoke stopper for the first power-up.', 'LiPo packs can catch fire: charge on a fireproof surface, never leave them charging unattended.'] };
}

export function generateCode(d) {
  const fc = FLIGHT_CONTROLLERS[d.fc];
  const p = DRONE_POWER[d.power];
  const cells = cellsOf(d.battery);
  const name = String(d.name).replace(/[^A-Za-z0-9 _\-]/g, '').trim() || 'Drone';
  const files = [];
  if (fc.firmware === 'Betaflight') {
    files.push({ filename: 'betaflight_setup.txt', lang: 'Betaflight CLI', code: [
      `# ${name}: Betaflight setup generated by Mechanossembly (Betaflight 4.4 or newer)`,
      '# PROPS OFF. Paste into the CLI tab of Betaflight Configurator, press Enter, then it saves and reboots.',
      '# Do the Setup tab accelerometer calibration on a level surface first.',
      '',
      `set motor_pwm_protocol = ${p.propIn <= 2 ? 'DSHOT300' : d.code.dshot}`,
      '# RPM filtering: needs ESC firmware with bidirectional DShot (BLHeli_32, Bluejay or AM32)',
      'set dshot_bidir = ON',
      'set motor_poles = 14',
      ...(d.code.propsOut ? ['# Props-out (front props spin outward): fewer crashes into the ground in tight turns', 'set yaw_motors_reversed = ON'] : []),
      '',
      `# Battery: ${cells}S`,
      'set vbat_max_cell_voltage = 430',
      'set vbat_warning_cell_voltage = 350',
      'set vbat_min_cell_voltage = 330',
      '',
      '# Safety',
      'set small_angle = 25',
      'set failsafe_procedure = DROP',
      '',
      'save',
      '',
      '# Then, in the Modes tab:',
      '#   ARM on a two-position switch (AUX1)',
      '#   ANGLE (self-levelling) on AUX2 for your first flights',
      ...(d.extras.release ? ['#   Payload release: map a spare switch to a receiver channel wired to the release servo controller'] : []),
      '# In the Motors tab (props off!), check each motor spins in the right direction.',
    ].join('\n') });
  } else {
    files.push({ filename: 'ardupilot_params.txt', lang: 'ArduPilot parameters', code: [
      `# ${name}: ArduPilot Copter parameters generated by Mechanossembly`,
      '# PROPS OFF. Set these in Mission Planner > Config > Full Parameter List, then write and reboot.',
      '# Then run the accelerometer, compass and radio calibrations.',
      '',
      'FRAME_CLASS,1      # quad',
      'FRAME_TYPE,1       # X',
      'BATT_MONITOR,4     # analog voltage and current',
      `BATT_LOW_VOLT,${(cells * 3.5).toFixed(1)}`,
      `BATT_CRT_VOLT,${(cells * 3.3).toFixed(1)}`,
      'BATT_FS_LOW_ACT,2  # return to launch',
      'BATT_FS_CRT_ACT,1  # land',
      'FS_THR_ENABLE,1    # radio lost: return to launch',
      'ARMING_CHECK,1',
      ...(d.extras.release ? ['GRIP_ENABLE,1', 'GRIP_TYPE,1        # servo gripper', 'SERVO9_FUNCTION,28 # gripper on AUX OUT 1'] : []),
    ].join('\n') });
  }
  if (d.extras.release && fc.firmware === 'Betaflight') {
    files.push({ filename: 'payload_release.ino', lang: 'Arduino', code: [
      '/*',
      `  ${name}: payload release, generated by Mechanossembly`,
      '  Board: Arduino Nano. Reads one receiver channel (PWM) and opens a hook servo.',
      '  Wiring: receiver channel signal -> D2, servo signal -> D9, servo power from a 5 V BEC.',
      '  Switch high (> 1700 us) = open, low = closed.',
      '*/',
      '#include <Servo.h>',
      '',
      'const uint8_t PIN_RX = 2;',
      'const uint8_t PIN_SERVO = 9;',
      'const int CLOSED_DEG = 20;   // adjust so the hook latches',
      'const int OPEN_DEG = 110;',
      'Servo hook;',
      '',
      'void setup() {',
      '  pinMode(PIN_RX, INPUT);',
      '  hook.attach(PIN_SERVO);',
      '  hook.write(CLOSED_DEG);',
      '}',
      '',
      'void loop() {',
      '  unsigned long us = pulseIn(PIN_RX, HIGH, 30000);  // 0 if no signal',
      '  static int openCount = 0;',
      '  if (us > 1700 && us < 2200) openCount++;',
      '  else openCount = 0;',
      '  hook.write(openCount >= 3 ? OPEN_DEG : CLOSED_DEG);  // needs 3 readings in a row, so glitches don\'t drop it',
      '  delay(20);',
      '}',
    ].join('\n') });
  }
  return { filename: files[0].filename, code: files[0].code, files, libraries: ['none: this is flight controller setup'], notes: ['Flight control runs on the flight controller\'s own firmware, which is tested by thousands of pilots. Writing your own flight code is unsafe, so this gives you the setup instead.'] };
}
