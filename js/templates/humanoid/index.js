// Small humanoid robot template: 16–17 hobby servos, balance and joint-torque checks,
// walking and waving moves, code for a PCA9685 servo driver.
import {
  MATERIALS, SERVOS, servoTorque, CONTROLLERS, BATTERIES, effectiveMaterial,
  check, gradeUtil, fmt, deepMerge, pick, runtimeMin,
} from '../../core/index.js';
import { buildServoSketch, SERVO_CONTROL_MODES } from '../../core/servo_sketch.js';

export { renderForm, renderCodeOptions } from './form.js';
export const loadModel = () => import('./model3d.js').then((m) => m.buildHumanoidModel);
export const views = ['demo', 'explode', 'stress', 'com'];
export const CONTROL_MODES = { serial: SERVO_CONTROL_MODES.serial, bluetooth: SERVO_CONTROL_MODES.bluetooth, wifi: SERVO_CONTROL_MODES.wifi };

export const SUPPLIES = {
  ubec5:  { name: '6 V 5 A UBEC (from the battery)', volts: 6, amps: 5 },
  ubec10: { name: '6 V 10 A UBEC (from the battery)', volts: 6, amps: 10 },
  tether: { name: '6 V 10 A bench supply (tethered)', volts: 6, amps: 10, tether: true },
};

export function defaultDesign() {
  return {
    template: 'humanoid', version: 1, name: 'My humanoid robot',
    size: { thigh: 60, shin: 60, footL: 90, footW: 50, hipWidth: 70, torsoH: 95, torsoW: 90, torsoD: 50, upperArm: 55, forearm: 65 },
    servos: { legs: 'mg996r', arms: 'mg90s', head: 'sg90' },
    head: false, armDOF: 3,
    frame: { material: 'aluminum', thickness: 2, infill: 40 },
    battery: 'li2s', supply: 'ubec10', controller: 'esp32',
    payload: 0,
    code: { control: 'wifi', smooth: true, poses: true, record: true, limits: true },
    custom: { density: 1.2, strength: 40, E: 2.5 },
  };
}

export function normalizeDesign(d) {
  const o = deepMerge(defaultDesign(), d?.template === 'humanoid' ? d : {});
  for (const k of ['legs', 'arms', 'head']) o.servos[k] = pick(o.servos[k], SERVOS, k === 'legs' ? 'mg996r' : 'mg90s');
  o.frame.material = pick(o.frame.material, MATERIALS, 'aluminum');
  o.battery = pick(o.battery, BATTERIES, 'li2s');
  o.supply = pick(o.supply, SUPPLIES, 'ubec10');
  o.controller = pick(o.controller, CONTROLLERS, 'esp32');
  o.armDOF = o.armDOF === 2 ? 2 : 3;
  if (!CONTROL_MODES[o.code.control]) o.code.control = 'serial';
  return o;
}

// Joint order = PCA9685 channel order. Angles are offsets from standing straight (degrees).
export function jointList(d) {
  const J = [];
  const add = (key, name, group, axis, side, min, max) => J.push({ key, name, group, axis, side, min, max, home: 0, kind: axis });
  for (const [s, S, side] of [['l', 'Left', 1], ['r', 'Right', -1]]) {
    add(s + 'hr', `${S} hip roll`, 'legs', 'roll', side, -30, 30);
    add(s + 'hp', `${S} hip pitch`, 'legs', 'pitch', side, -60, 90);
    add(s + 'k', `${S} knee`, 'legs', 'pitch', side, -120, 0);
    add(s + 'ap', `${S} ankle pitch`, 'legs', 'pitch', side, -45, 45);
    add(s + 'ar', `${S} ankle roll`, 'legs', 'roll', side, -30, 30);
  }
  for (const [s, S, side] of [['l', 'Left', 1], ['r', 'Right', -1]]) {
    add(s + 'sp', `${S} shoulder pitch`, 'arms', 'pitch', side, -180, 60);
    add(s + 'sr', `${S} shoulder roll`, 'arms', 'roll', side, 0, 110);
    if (d.armDOF === 3) add(s + 'e', `${S} elbow`, 'arms', 'pitch', side, -110, 0);
  }
  if (d.head) add('head', 'Head', 'head', 'yaw', 1, -70, 70);
  return J;
}
export const controls = (d) => jointList(d).map((j) => ({ ...j, unit: '°' }));
export const homePose = (d) => Object.fromEntries(jointList(d).map((j) => [j.key, 0]));

// Built-in poses and moves (offset degrees per joint key)
export function moves(d) {
  const P = (o) => o;
  const stand = P({});
  const crouch = P({ lhp: 30, lk: -60, lap: 30, rhp: 30, rk: -60, rap: 30 });
  const wave = P({ rsr: 100, re: -60, rsp: -20 });
  const bow = P({ lhp: 40, rhp: 40, lap: -10, rap: -10, lsp: -20, rsp: -20 });
  const shift = 10;
  const walk = [
    { lhr: -shift, rhr: -shift, lar: shift, rar: shift },
    { lhr: -shift, rhr: -shift, lar: shift, rar: shift, lhp: 25, lk: -45, lap: 20 },
    { lhr: -shift, rhr: -shift, lar: shift, rar: shift, lhp: 15, lk: -10, lap: -5, rhp: -10, rap: 10 },
    { lhr: shift, rhr: shift, lar: -shift, rar: -shift, lhp: 10, lap: -5, rhp: -8, rap: 8 },
    { lhr: shift, rhr: shift, lar: -shift, rar: -shift, rhp: 25, rk: -45, rap: 20 },
    { lhr: shift, rhr: shift, lar: -shift, rar: -shift, rhp: 15, rk: -10, rap: -5, lhp: -10, lap: 10 },
  ].map((f) => ({ ...f, lsp: -(f.rhp || 0) * 0.8, rsp: -(f.lhp || 0) * 0.8 }));
  const waveMove = [{ rsr: 100, re: -30, rsp: -20 }, { rsr: 100, re: -80, rsp: -20 }];
  return { poses: { stand, crouch, wave, bow }, sequences: { walk, wavehand: waveMove } };
}

export function bodyGeom(d) {
  const s = d.size;
  const sl = SERVOS[d.servos.legs];
  const footT = 4, ankleH = sl.size[1] + 8;
  const ankleY = footT + ankleH * 0.5;
  const kneeY = ankleY + s.shin;
  const hipY = kneeY + s.thigh;
  const torsoY0 = hipY + sl.size[1];
  const shoulderY = torsoY0 + s.torsoH - 12;
  const top = torsoY0 + s.torsoH + (d.head ? 50 : 0);
  return { footT, ankleY, kneeY, hipY, torsoY0, shoulderY, top };
}

export function analyze(d) {
  const mat = (p) => effectiveMaterial(p, d.custom);
  const s = d.size;
  const fm = mat(d.frame);
  const t = d.frame.thickness;
  const sl = SERVOS[d.servos.legs], sa = SERVOS[d.servos.arms];
  const bat = BATTERIES[d.battery];
  const sup = SUPPLIES[d.supply];
  const ctrl = CONTROLLERS[d.controller];
  const joints = jointList(d);
  const geo = bodyGeom(d);
  const checks = [];
  const partStatus = {};
  const mark = (id, st) => { const o = { fail: 0, warn: 1, pass: 2 }; if (!partStatus[id] || o[st] < o[partStatus[id]]) partStatus[id] = st; };
  const bracket = (sv) => (sv.size[0] + 10) * (sv.size[2] + 10) * t * fm.density / 1000 * 1.5;
  const plates = (len, w = 20) => 2 * len * w * t * fm.density / 1000;

  // ---- masses ----
  const legServo = sl.mass + bracket(sl);
  const armServo = sa.mass + bracket(sa);
  const thigh = plates(s.thigh), shin = plates(s.shin), foot = s.footL * s.footW * t * 1.5 * fm.density / 1000;
  const leg = thigh + shin + foot + 5 * legServo;
  const upperArm = plates(s.upperArm, 14), forearm = plates(s.forearm, 14);
  const hand = 8;
  const arm = upperArm + forearm + hand + (d.armDOF === 3 ? 3 : 2) * armServo;
  const torsoShell = 2 * (s.torsoH * s.torsoW + s.torsoH * s.torsoD + s.torsoW * s.torsoD) * t * fm.density / 1000;
  const headMass = d.head ? SERVOS[d.servos.head].mass + 2 * 45 * 45 * 6 * t * fm.density / 1000 : 0;
  const electronics = ctrl.mass + 9 + 30;  // controller + PCA9685 + wires
  const battery = sup.tether ? 0 : bat.mass;
  const regulator = sup.tether ? 0 : 20;
  const upperBody = torsoShell + 2 * arm + headMass + electronics + battery + regulator + d.payload;
  const total = upperBody + 2 * leg;
  const massById = {
    torso: torsoShell, battery, electronics, head: headMass, payload: d.payload,
    'leg-l': leg, 'leg-r': leg, 'arm-l': arm, 'arm-r': arm,
  };

  // ---- joint torques (kg·cm) during walking, standing on one leg ----
  const kgcm = (g, mm) => g * mm / 10000;
  const stanceAnkleP = kgcm(total - foot, s.footL * 0.35);
  const stanceKnee = kgcm(total - shin - foot - 2 * legServo, s.thigh * Math.sin(25 * Math.PI / 180));
  const swingHipP = kgcm(leg - legServo, (s.thigh + s.shin) / 2 * Math.sin(30 * Math.PI / 180));
  const stanceHipR = kgcm(total - leg, s.hipWidth / 2);
  const stanceAnkleR = kgcm(total - foot, s.hipWidth / 2 * 0.6);
  const armMoment = (g) => kgcm(upperArm, g * s.upperArm / 2) + kgcm(sa.mass, g * s.upperArm) + kgcm(forearm, g * (s.upperArm + s.forearm / 2)) + kgcm(hand + d.payload / 2, g * (s.upperArm + s.forearm));
  const shoulder = armMoment(1);
  const elbow = kgcm(forearm, s.forearm / 2) + kgcm(hand + d.payload / 2, s.forearm);
  const legT = servoTorque(d.servos.legs, Math.min(sup.volts, sl.vmax));
  const armT = servoTorque(d.servos.arms, Math.min(sup.volts, sa.vmax));
  const jt = [
    ['ankle-p', 'Ankle (front-back)', stanceAnkleP, legT, 'legs', 'leg', 'Standing on one foot while the body leans over the toes.'],
    ['knee', 'Knee', stanceKnee, legT, 'legs', 'leg', 'Holding the whole body up on one bent knee.'],
    ['hip-r', 'Hip (side to side)', stanceHipR, legT, 'legs', 'leg', 'Holding the body level over one leg during a step.'],
    ['ankle-r', 'Ankle (side to side)', stanceAnkleR, legT, 'legs', 'leg', 'Shifting weight from foot to foot.'],
    ['hip-p', 'Hip (lifting the leg)', swingHipP, legT, 'legs', 'leg', 'Swinging the free leg forward.'],
    ['shoulder', 'Shoulder', shoulder, armT, 'arms', 'arm', `Holding the arm straight out${d.payload ? ` with ${fmt.g(d.payload / 2)} in the hand` : ''}.`],
    ...(d.armDOF === 3 ? [['elbow', 'Elbow', elbow, armT, 'arms', 'arm', 'Holding the forearm level.']] : []),
  ];
  const live = {};
  for (const [id, name, need, have, grp, part, why] of jt) {
    const u = need / have;
    const st = gradeUtil(u, 0.5, 0.8);
    mark(part + '-l', st); mark(part + '-r', st);
    checks.push(check('t-' + id, `${name} servo torque`, st, fmt.pct(u),
      `${why} Needs ${fmt.kgcm(need)} against ${fmt.kgcm(have)} from the ${SERVOS[d.servos[grp]].name} at ${sup.volts} V.`,
      st === 'pass' ? '' : `Use stronger ${grp === 'legs' ? 'leg' : 'arm'} servos, shorten the ${grp === 'legs' ? 'legs' : 'arms'}, or make the robot lighter (battery and torso matter most).`, [part + '-l', part + '-r']));
  }

  // ---- balance ----
  const comY = (2 * leg * (geo.hipY * 0.45) + upperBody * (geo.torsoY0 + s.torsoH * 0.45)) / total;
  const fb = Math.atan((s.footL / 2) / comY) * 180 / Math.PI;
  const side = Math.atan((s.hipWidth / 2 + s.footW / 2) / comY) * 180 / Math.PI;
  const worstAngle = Math.min(fb, side);
  const bSt = worstAngle >= 12 ? 'pass' : worstAngle >= 7 ? 'warn' : 'fail';
  mark('leg-l', bSt === 'fail' ? 'warn' : 'pass');
  checks.push(check('balance', 'Standing balance', bSt, `${worstAngle.toFixed(0)}° tip angle`,
    `The center of mass is ${Math.round(comY)} mm up. It tips over if it leans more than ${fb.toFixed(0)}° forward or back, or ${side.toFixed(0)}° sideways. Bigger feet and a lower battery help.`,
    bSt === 'pass' ? '' : `Make the feet longer (${Math.ceil(comY * Math.tan(12 * Math.PI / 180) * 2)} mm+ for 12°), move heavy parts lower, or shorten the torso.`));

  // ---- power ----
  const allServos = joints.map((j) => SERVOS[d.servos[j.group]]);
  const sumStall = allServos.reduce((a, sv) => a + sv.stallA, 0);
  const walkA = sumStall * 0.25;   // several servos loaded at once while walking
  const pu = walkA / sup.amps;
  const pSt = pu <= 0.8 ? 'pass' : pu <= 1.1 ? 'warn' : 'fail';
  checks.push(check('current', 'Servo power supply', pSt, `${fmt.a(walkA)} / ${fmt.a(sup.amps)}`,
    `Walking loads several servos at once: about ${fmt.a(walkA)} (all ${joints.length} stalled: ${fmt.a(sumStall)}). Too little current makes it collapse mid-step as the voltage sags.`,
    pSt === 'pass' ? 'Add a 1000–2200 µF capacitor on the servo power rail.' : 'Use a bigger UBEC (10 A or more) or smaller servos.'));
  const bad = [...new Set(allServos)].filter((sv) => sup.volts > sv.vmax);
  checks.push(check('voltage', 'Servo voltage', bad.length ? 'fail' : 'pass', `${sup.volts} V`, bad.length ? `${bad.map((x) => x.name).join(', ')} can't take ${sup.volts} V.` : 'Every servo is rated for the supply voltage.'));
  if (!sup.tether) {
    const typicalA = sumStall * 0.18 + 0.3;
    const batA = typicalA * 6 / bat.volts / 0.85;
    checks.push(check('runtime', 'Battery runtime', 'info', `~${Math.round(runtimeMin(bat.mAh, batA))} min`, `About ${fmt.a(batA)} from the battery when moving around.`));
    const bvSt = bat.volts < 6.5 ? 'fail' : 'pass';
    checks.push(check('battery-v', 'Battery for the UBEC', bvSt, `${bat.volts} V`, bvSt === 'pass' ? 'The UBEC steps the battery down to a steady 6 V for the servos.' : 'The UBEC needs at least about 6.5 V in to give 6 V out: use a 2S or 3S pack.'));
  }

  // ---- controller ----
  const chans = joints.length;
  const cIss = [];
  let cSt = 'pass';
  if (chans > 16) { cSt = 'fail'; cIss.push(`${chans} servos but one PCA9685 has 16 channels. Turn off the head servo or use 2-joint arms.`); }
  if (d.code.control === 'wifi' && !ctrl.wifi) { cSt = 'fail'; cIss.push(`${ctrl.name} has no Wi-Fi. Choose the ESP32.`); }
  cIss.push(`${chans} servos on a PCA9685 driver, controlled by the ${ctrl.name}.`);
  checks.push(check('controller', 'Controller and channels', cSt, `${chans} / 16`, cIss.join(' ')));

  const height = geo.top;
  checks.push(check('size', 'Size', 'info', `${Math.round(height)} mm tall`, `${fmt.g(total)} in total. Walking pace is roughly ${Math.round((s.thigh + s.shin) * 0.3)} mm per step.`));
  checks.push(check('estimates', 'About these numbers', 'info', 'Estimates', 'Walking is dynamic: real robots need their gait tuned on the real hardware. These checks catch servos that are too weak and bodies that tip too easily.'));

  const parts = [
    { id: 'legservos', group: 'Servos', name: SERVOS[d.servos.legs].name + ' (legs)', spec: `${legT.toFixed(1)} kg·cm`, qty: 10, mass: sl.mass },
    { id: 'armservos', group: 'Servos', name: SERVOS[d.servos.arms].name + ' (arms)', spec: `${armT.toFixed(1)} kg·cm`, qty: d.armDOF * 2, mass: sa.mass },
    ...(d.head ? [{ id: 'headservo', group: 'Servos', name: SERVOS[d.servos.head].name + ' (head)', spec: '', qty: 1, mass: SERVOS[d.servos.head].mass }] : []),
    { id: 'brackets', group: 'Structure', name: 'Servo brackets (U and L shapes)', spec: `${t} mm`, material: d.frame.material, infill: d.frame.infill, qty: chans, mass: bracket(sl) },
    { id: 'links', group: 'Structure', name: 'Thigh, shin and arm plates', spec: `${s.thigh}/${s.shin}/${s.upperArm}/${s.forearm} mm`, material: d.frame.material, infill: d.frame.infill, qty: 1, mass: 2 * (thigh + shin + upperArm + forearm) },
    { id: 'feet', group: 'Structure', name: 'Feet', spec: `${s.footL} × ${s.footW} mm`, material: d.frame.material, infill: d.frame.infill, qty: 2, mass: foot },
    { id: 'torso', group: 'Structure', name: 'Torso box', spec: `${s.torsoH} × ${s.torsoW} × ${s.torsoD} mm`, material: d.frame.material, infill: d.frame.infill, qty: 1, mass: torsoShell },
    { id: 'pca', group: 'Electronics', name: 'PCA9685 16-channel servo driver', spec: '', qty: 1, mass: 9 },
    { id: 'controller', group: 'Electronics', name: ctrl.name, spec: '', qty: 1, mass: ctrl.mass },
    { id: 'supply', group: 'Electronics', name: sup.name, spec: '', qty: 1, mass: regulator },
    ...(sup.tether ? [] : [{ id: 'battery', group: 'Electronics', name: bat.name, spec: bat.chem, qty: 1, mass: bat.mass }]),
    { id: 'wires', group: 'Electronics', name: 'Servo extension leads, wires, screws', spec: '', qty: 1, mass: 30 },
  ];
  const worst = checks.some((x) => x.status === 'fail') ? 'fail' : checks.some((x) => x.status === 'warn') ? 'warn' : 'pass';
  return {
    checks, partStatus, parts, massById, worst, live,
    physics: { comY, total },
    summary: { totalMass: total - d.payload, tiles: [
      ['Total mass', fmt.g(total - d.payload), `${chans} servos`],
      ['Height', `${Math.round(height)} mm`, 'standing'],
      ['Tip angle', `${worstAngle.toFixed(0)}°`, 'before it falls'],
      ['Walking current', fmt.a(walkA), `${sup.amps} A supply`],
    ] },
  };
}

export function assemblySteps(d) {
  const m = MATERIALS[d.frame.material];
  const how = m.printed ? `3D print in ${m.name.split(' ')[0]}` : m.metal ? `Bend from ${d.frame.thickness} mm ${m.name}` : `Cut from ${m.name}`;
  let n = 1;
  return [
    { n: n++, title: 'Center every servo first', text: 'Before building anything, power each servo and send it to 90°. Every joint is designed to be straight at 90°.', tip: 'Label each servo with its joint name and channel number from the Wiring tab.' },
    { n: n++, title: 'Build the feet and ankles', text: `${how}: two feet ${d.size.footL} × ${d.size.footW} mm. Mount the ankle roll and ankle pitch servos on each.`, tip: 'Rubber pads under the feet stop slipping.' },
    { n: n++, title: 'Build the legs', text: `Add the shin (${d.size.shin} mm), knee servo, thigh (${d.size.thigh} mm), then the hip pitch and hip roll servos.`, tip: 'Check both legs are exactly the same length.' },
    { n: n++, title: 'Build the torso and hips', text: `Make the torso box (${d.size.torsoH} × ${d.size.torsoW} × ${d.size.torsoD} mm) and join the hip servos to its base, ${d.size.hipWidth} mm apart.`, tip: 'Put the battery as low in the torso as you can.' },
    { n: n++, title: 'Add the arms', text: `Fit the shoulder servos at the top corners of the torso, then the upper arms (${d.size.upperArm} mm)${d.armDOF === 3 ? ', elbows' : ''} and forearms (${d.size.forearm} mm).`, tip: '' },
    ...(d.head ? [{ n: n++, title: 'Add the head', text: 'Mount the head servo on top of the torso and fit the head.', tip: '' }] : []),
    { n: n++, title: 'Wire and calibrate', text: 'Follow the Wiring tab, then use the code\'s "trim" offsets to make it stand perfectly straight before trying to walk.', tip: 'Hold it up by a string on its first walks so a fall doesn\'t break anything.' },
  ];
}

export function stepOf(d, id) {
  const head = d.head ? 1 : 0;
  const k = id.replace(/-[lr]$/, '');
  return { foot: 2, leg: 3, torso: 4, battery: 4, electronics: 4, arm: 5, head: 6, payload: 5 }[k] ?? 4 + head;
}

export function wiring(d) {
  const ctrl = CONTROLLERS[d.controller];
  const sup = SUPPLIES[d.supply];
  const nm = (p) => (ctrl.board === 'avr' ? p : 'GPIO ' + p);
  const rows = [
    { from: sup.tether ? sup.name : `${BATTERIES[d.battery].name} → ${sup.name}`, to: 'PCA9685 V+ / GND terminal', wire: 'Red/black 18 AWG', note: 'Servo power only' },
    { from: 'Supply GND', to: `${ctrl.name} GND`, wire: 'Black', note: 'Common ground' },
    { from: `${ctrl.name} ${ctrl.logic === 3.3 ? '3V3' : '5V'}`, to: 'PCA9685 VCC', wire: 'Red (thin)', note: '' },
    { from: `${ctrl.name} ${nm(ctrl.sda)} / ${nm(ctrl.scl)}`, to: 'PCA9685 SDA / SCL', wire: 'Blue / yellow', note: '' },
    { from: '2200 µF capacitor', to: 'Across PCA9685 V+ and GND', wire: '', note: 'Stops resets when many servos start at once' },
    ...jointList(d).map((j, i) => ({ from: `${j.name} servo`, to: `PCA9685 channel ${i}`, wire: 'Servo lead', note: i >= 16 ? 'No channel left: needs a second PCA9685' : '' })),
  ];
  return { rows, warnings: ['Never power the servos from the controller.', 'Unplug servo power before rewiring.', 'Keep a hand ready to catch it during the first walks.'] };
}

export function generateCode(d) {
  const J = jointList(d);
  const ang = (j, off) => Math.round(Math.min(180, Math.max(0, 90 + j.side * (off || 0))));
  const lim = (j) => { const a = ang(j, j.min), b = ang(j, j.max); return [Math.min(a, b), Math.max(a, b)]; };
  const pins = J.map((j, i) => { const [mn, mx] = lim(j); return { ...j, short: j.key, out: i, min: mn, max: mx, home: 90, kind: j.axis }; });
  const mv = moves(d);
  const frame = (o) => J.map((j) => ang(j, o[j.key]));
  return buildServoSketch({
    title: d.name, controller: d.controller, pca: true, mode: d.code.control, features: d.code, device: 'RoboBot',
    pins,
    poses: Object.entries(mv.poses).map(([name, o]) => ({ name, angles: frame(o) })),
    sequences: Object.entries(mv.sequences).map(([name, fr]) => ({ name, frames: fr.map(frame) })),
    dwellMs: d.code.smooth ? 120 : 400,
    extraHelp: ['', '  Joint names: l/r + hr hp k ap ar (hip roll, hip pitch, knee, ankle pitch, ankle roll),', '  sp sr e (shoulder pitch, shoulder roll, elbow). Right-side servos are mirrored.',
      '  Calibrate: if a joint isn\'t straight at "home", adjust its servo horn, or change HOME_ANGLE.'],
  });
}
