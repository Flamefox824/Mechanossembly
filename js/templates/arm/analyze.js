// Robotic arm physics: mass, joint torque, link stress and deflection, tipping, power.
// All results are estimates from simplified statics. Worst case = arm fully stretched out
// horizontally while holding the payload, which is when gravity loads are highest.
import {
  effectiveMaterial, MATERIALS, memberMass, discMass, sectionProps,
  SERVOS, servoTorque, CONTROLLERS, DRIVERS, POWER, GRIPPERS, BT_MODULE, JOINT_HARDWARE_G, G,
  check, gradeUtil, gradeMargin, fmt,
} from '../../core/index.js';
import { jointList } from './design.js';

const RAD = Math.PI / 180;
const NMM_PER_KGCM = 98.0665;      // 1 kg·cm = 98.0665 N·mm
const SERVO_PASS = 0.5, SERVO_FAIL = 0.8;

// Lay out the arm in its vertical plane for a set of pitch-joint servo angles.
// x = horizontal distance from the base axis (mm), y = height above the shoulder pivot (mm).
// item.after = k means the item sits beyond pitch joint k (so it loads joints 0..k).
function chain(d, angles) {
  const mat = (p) => effectiveMaterial(p, d.custom);
  const n = d.segments.length;
  const joints = [];
  const items = [];
  let x = 0, y = 0, dir = 0;
  d.segments.forEach((s, i) => {
    dir = i === 0 ? angles[0] : dir + (angles[i] - 90);
    joints.push({ x, y, dir });
    const c = Math.cos(dir * RAD), sn = Math.sin(dir * RAD);
    const linkMass = memberMass(s.section, s.length, mat(s).density);
    items.push({ id: 'link-' + i, name: s.name, mass: linkMass, x: x + c * s.length / 2, y: y + sn * s.length / 2, after: i });
    x += c * s.length; y += sn * s.length;
    if (i < n - 1) {
      const nx = d.segments[i + 1];
      items.push({ id: 'servo-' + (i + 1), name: nx.jointName + ' servo', mass: SERVOS[nx.servo].mass, x, y, after: i });
      items.push({ id: 'hw-' + (i + 1), name: nx.jointName + ' hardware', mass: JOINT_HARDWARE_G, x, y, after: i });
    }
  });
  const end = { x, y, dir };
  const c = Math.cos(dir * RAD), sn = Math.sin(dir * RAD);
  const at = (o) => ({ x: end.x + c * o, y: end.y + sn * o });
  const last = n - 1;
  let off = 0;
  if (d.wristRoll.enabled) {
    const rs = SERVOS[d.wristRoll.servo];
    const rl = rs.size[0] + 6;
    items.push({ id: 'roll-servo', name: 'Wrist roll servo', mass: rs.mass + JOINT_HARDWARE_G, ...at(rl / 2), after: last });
    off += rl;
  }
  let payloadAt;
  let tipOff = off;
  if (d.gripper.type !== 'none') {
    const g = GRIPPERS[d.gripper.type];
    const gm = g.volumeCm3 * mat(d.gripper).density;
    items.push({ id: 'gripper', name: g.name, mass: gm, ...at(off + g.length * 0.4), after: last });
    items.push({ id: 'gripper-servo', name: 'Gripper servo', mass: SERVOS[d.gripper.servo].mass, ...at(off + 15), after: last });
    payloadAt = off + g.length * 0.85;
    tipOff = off + g.length;
  } else {
    payloadAt = off + 10;
    tipOff = off + 15;
  }
  items.push({ id: 'payload', name: 'Payload', mass: d.payload, ...at(payloadAt), after: last, payload: true });
  const tip = at(tipOff);
  return { joints, items, end, tip };
}

// Gravity torque (kg·cm) about each pitch joint, from the items beyond it.
function pitchTorques(ch, includePayload = true) {
  return ch.joints.map((j, k) => {
    let t = 0;
    for (const it of ch.items) {
      if (it.after < k) continue;
      if (!includePayload && it.payload) continue;
      t += it.mass * (it.x - j.x);
    }
    return Math.abs(t) / 10000; // g·mm -> kg·cm
  });
}

export function poseAngles(d, pose) {
  return d.segments.map((s, i) => pose['seg' + i] ?? s.home);
}

export function analyze(d, pose = {}) {
  const mat = (p) => effectiveMaterial(p, d.custom);
  const ctrl = CONTROLLERS[d.electronics.controller];
  const drv = DRIVERS[d.electronics.driver];
  const pwr = POWER[d.electronics.power];
  const volts = pwr.volts;
  const n = d.segments.length;
  const joints = jointList(d);
  const checks = [];
  const partStatus = {};
  const mark = (id, status) => {
    const order = { fail: 0, warn: 1, pass: 2 };
    if (!partStatus[id] || order[status] < order[partStatus[id]]) partStatus[id] = status;
  };

  // ---------- Worst-case pose: all links horizontal ----------
  const worstAngles = d.segments.map((_, i) => (i === 0 ? 0 : 90));
  const W = chain(d, worstAngles);
  const torques = pitchTorques(W);
  const torquesNoLoad = pitchTorques(W, false);

  // ---------- Joint torque checks ----------
  const jointUtil = {};
  let safePayload = Infinity;
  const payloadItem = W.items.find((i) => i.payload);
  d.segments.forEach((s, k) => {
    const sv = SERVOS[s.servo];
    const rated = servoTorque(s.servo, Math.min(volts, sv.vmax));
    const util = torques[k] / rated;
    jointUtil['seg' + k] = util;
    const st = gradeUtil(util, SERVO_PASS, SERVO_FAIL);
    const perGram = (payloadItem.x - W.joints[k].x) / 10000;
    const allow = perGram > 0 ? (SERVO_PASS * rated - torquesNoLoad[k]) / perGram : Infinity;
    safePayload = Math.min(safePayload, allow);
    mark('servo-' + k, st);
    checks.push(check(
      'torque-' + k, `${s.jointName} servo torque`, st, fmt.pct(util),
      `Needs ${fmt.kgcm(torques[k])} with the arm stretched out flat, against ${fmt.kgcm(rated)} stall torque for the ${sv.name} at ${volts} V. Under 50% runs smooth and cool; over 80% the servo will struggle, buzz or stall.`,
      st === 'pass' ? '' : `Use a stronger servo (needs at least ${fmt.kgcm(torques[k] / SERVO_PASS)} stall torque to stay under 50%), shorten the links beyond this joint, use a lighter material, or reduce the payload.`,
      ['servo-' + k],
    ));
  });
  if (!isFinite(safePayload)) safePayload = 0;
  safePayload = Math.max(0, safePayload);

  // ---------- Base yaw ----------
  const shoulderBracketMat = mat(d.segments[0]);
  const yawFixed = [
    { id: 'turntable', name: 'Turntable', mass: discMass(d.base.diameter * 0.7, 5, mat(d.base).density), x: 0 },
    { id: 'bracket', name: 'Shoulder bracket', mass: 2 * (50 * d.shoulderHeight * 3) * shoulderBracketMat.density / 1000, x: 0 },
    { id: 'servo-0', name: d.segments[0].jointName + ' servo', mass: SERVOS[d.segments[0].servo].mass + JOINT_HARDWARE_G, x: 0 },
  ];
  const yawItems = [...yawFixed, ...W.items];
  const J = yawItems.reduce((a, it) => a + it.mass / 1000 * (it.x / 1000) ** 2, 0); // kg·m²
  const alpha = 15; // rad/s², a brisk servo move
  const yawNeed = J * alpha * 10.197 * 1.1 + (d.base.bearing ? 0.2 : 0.5); // kg·cm with friction allowance
  const bsv = SERVOS[d.base.servo];
  const yawRated = servoTorque(d.base.servo, Math.min(volts, bsv.vmax));
  const yawUtil = yawNeed / yawRated;
  jointUtil.base = yawUtil;
  const yawSt = gradeUtil(yawUtil, SERVO_PASS, SERVO_FAIL);
  mark('base-servo', yawSt);
  checks.push(check('torque-base', 'Base rotation torque', yawSt, fmt.pct(yawUtil),
    `Swinging the stretched-out arm quickly needs about ${fmt.kgcm(yawNeed)} against ${fmt.kgcm(yawRated)} available.`,
    yawSt === 'pass' ? '' : 'Use a stronger base servo, lighten the arm, or slow the base rotation down in code.', ['base-servo']));

  const sideMoment = yawItems.reduce((a, it) => a + it.mass * it.x, 0) / 10000; // kg·cm
  const sideLimit = bsv.cls === 'micro' ? 0.8 : 4;
  if (d.base.bearing) {
    checks.push(check('bearing', 'Base side load', 'pass', 'Bearing',
      `A turntable bearing carries the ${fmt.kgcm(sideMoment)} tipping moment of the arm, so the base servo only has to turn it.`, '', ['turntable']));
  } else {
    const r = sideMoment / sideLimit;
    const st = gradeUtil(r, 0.6, 1);
    mark('base-servo', st);
    checks.push(check('bearing', 'Base side load', st, fmt.pct(r),
      `Without a bearing, the base servo's output shaft carries the arm's ${fmt.kgcm(sideMoment)} tipping moment. Servo shafts aren't built for side loads (rough limit ${fmt.kgcm(sideLimit)} for this size), so they wear and wobble.`,
      st === 'pass' ? 'A lazy-susan bearing is still a cheap upgrade for smoother motion.' : 'Add a turntable (lazy-susan) bearing under the turntable.', ['base-servo']));
  }

  // ---------- Link strength and stiffness ----------
  let tipDeflection = 0;
  d.segments.forEach((s, k) => {
    const m = mat(s);
    const sp = sectionProps(s.section);
    const M = torques[k] * NMM_PER_KGCM; // root bending moment, N·mm
    const sigma = M * sp.c / sp.I;       // MPa
    const sf = sigma > 0 ? m.strength / sigma : Infinity;
    const brittle = MATERIALS[s.material].brittle;
    const st = gradeMargin(sf, brittle ? 4 : 3, brittle ? 2 : 1.5);
    mark('link-' + k, st);
    checks.push(check('stress-' + k, `${s.name} strength`, st, sf > 99 ? '>99×' : `${sf.toFixed(1)}×`,
      `Peak bending stress ${sigma.toFixed(1)} MPa against about ${m.strength.toFixed(0)} MPa for ${MATERIALS[s.material].name}${m.printed ? ` at ${s.infill}% infill` : ''}. Safety factor target: ${brittle ? 4 : 3}× or more${brittle ? ' (brittle material)' : ''}.`,
      st === 'pass' ? '' : 'Make the section taller (height matters most, it scales with height²), increase wall or plate thickness, raise infill, or switch to a stronger material.',
      ['link-' + k]));

    // deflection: cantilever with own weight + tip shear and tip moment from everything beyond
    const EI = m.E * 1000 * sp.I;            // N·mm²
    const L = s.length;
    const w = (W.items.find((i) => i.id === 'link-' + k).mass / 1000 * G) / L; // N/mm
    const xEnd = W.joints[k].x + L;
    let P = 0, Mtip = 0;
    for (const it of W.items) {
      if (it.after < k || it.id === 'link-' + k) continue;
      const F = it.mass / 1000 * G;
      P += F; Mtip += F * (it.x - xEnd);
    }
    const delta = P * L ** 3 / (3 * EI) + Mtip * L ** 2 / (2 * EI) + w * L ** 4 / (8 * EI);
    const theta = P * L ** 2 / (2 * EI) + Mtip * L / EI + w * L ** 3 / (6 * EI);
    tipDeflection += delta + theta * (W.tip.x - xEnd);
  });
  const dSt = tipDeflection <= 1 ? 'pass' : tipDeflection <= 5 ? 'warn' : 'fail';
  checks.push(check('deflection', 'Tip sag from flex', dSt, `${tipDeflection.toFixed(tipDeflection < 10 ? 2 : 0)} mm`,
    `How far the gripper droops when stretched out, from the links bending. Servo gear play adds more on top, typically 1–3 mm at the tip.`,
    dSt === 'pass' ? '' : 'Stiffen the longest links: taller sections, a stiffer material (aluminum, carbon fiber), or shorter links.',
    d.segments.map((_, k) => 'link-' + k)));

  // ---------- Tipping ----------
  const R = d.base.diameter / 2;
  const onBase = R >= 65;
  const elec = [];
  elec.push({ id: 'controller', name: ctrl.name, mass: ctrl.mass });
  if (drv.mass) elec.push({ id: 'driver', name: drv.name, mass: drv.mass });
  const needsBT = d.code.control === 'bluetooth' && !ctrl.bt;
  if (needsBT) elec.push({ id: 'bt', name: BT_MODULE.name, mass: BT_MODULE.mass });
  if (pwr.carried) elec.push({ id: 'battery', name: pwr.name, mass: pwr.mass });
  const fixed = [
    { id: 'base-plate', name: 'Base plate', mass: discMass(d.base.diameter, d.base.thickness, mat(d.base).density), x: 0 },
    { id: 'base-servo', name: 'Base servo', mass: bsv.mass, x: 0 },
    ...elec.map((e) => ({ ...e, x: onBase ? -0.55 * R : null })),
  ].filter((f) => f.x !== null);
  const sysItems = [...fixed, ...yawItems];
  const sysMass = sysItems.reduce((a, i) => a + i.mass, 0);
  const sysMoment = sysItems.reduce((a, i) => a + i.mass * i.x, 0);
  const comX = sysMoment / sysMass;
  if (d.base.clamped) {
    checks.push(check('tipping', 'Tipping over', 'pass', 'Clamped', 'The base is clamped or screwed down, so it can\'t tip.', '', ['base-plate']));
  } else {
    const r = comX / R;
    const st = r <= 0.6 ? 'pass' : r <= 0.9 ? 'warn' : 'fail';
    const cw = Math.max(0, sysMoment / (0.6 * R) - sysMass);
    mark('base-plate', st);
    checks.push(check('tipping', 'Tipping over', st, `${fmt.pct(Math.max(0, r))} of edge`,
      `With the arm stretched out, the center of mass sits ${Math.round(Math.max(0, comX))} mm from the base axis, and the base edge is at ${Math.round(R)} mm. Past 100% the arm falls over; quick moves need extra margin.`,
      st === 'pass' ? '' : `Clamp the base to the table, widen it, or add about ${fmt.g(cw)} of weight at the base center.`, ['base-plate']));
  }

  // ---------- Power ----------
  const servoIds = joints.map((j) => j.servo);
  const badV = [...new Set(servoIds)].filter((id) => volts > SERVOS[id].vmax || volts < SERVOS[id].vmin);
  const vSt = badV.some((id) => volts > SERVOS[id].vmax) ? 'fail' : badV.length ? 'warn' : 'pass';
  checks.push(check('voltage', 'Servo voltage', vSt, `${volts} V`,
    vSt === 'pass' ? `${volts} V is inside the rated range of every servo.` :
      `${badV.map((id) => `${SERVOS[id].name} (${SERVOS[id].vmin}–${SERVOS[id].vmax} V)`).join(', ')} ${vSt === 'fail' ? 'will be damaged' : 'will be weak'} at ${volts} V.`,
    vSt === 'pass' ? '' : 'Choose a supply inside every servo\'s range; 6 V suits most hobby servos.'));

  const sumStall = servoIds.reduce((a, id) => a + SERVOS[id].stallA, 0);
  const peak = sumStall * 0.6, typical = sumStall * 0.3;
  let cSt = pwr.amps >= peak ? 'pass' : pwr.amps >= typical ? 'warn' : 'fail';
  const standardCount = servoIds.filter((id) => SERVOS[id].cls === 'standard').length;
  let cDetail = `Typical while moving about ${fmt.a(typical)}, peaks around ${fmt.a(peak)} when several servos strain at once (all stalled: ${fmt.a(sumStall)}). The supply gives ${fmt.a(pwr.amps)}.`;
  let cFix = cSt === 'pass' ? 'Put a 1000 µF capacitor across the servo power rails to smooth spikes.' : `Use a supply rated for at least ${fmt.a(peak)}.`;
  if (d.electronics.power === 'usb' && (standardCount > 0 || servoIds.length > 2)) {
    cSt = 'fail';
    cDetail = 'The Arduino\'s 5 V pin can supply about 0.5 A. Servos pull far more, which resets the board or damages its regulator.';
    cFix = 'Power the servos from a separate supply, and connect its ground to the controller ground.';
  }
  checks.push(check('current', 'Power supply current', cSt, `${fmt.a(pwr.amps)} / ${fmt.a(peak)}`, cDetail, cFix));

  if (pwr.battery) {
    const cap = pwr.lipo ? 2200 : 2000;
    const mins = cap / (typical * 1000) * 60 * 0.8;
    checks.push(check('battery', 'Battery runtime', 'info', `~${Math.round(mins)} min`,
      `Estimated from a ${cap} mAh pack at typical draw. Holding heavy loads drains it faster.${pwr.lipo ? ' LiPo packs need a LiPo charger and a low-voltage alarm.' : ''}`));
  }

  // ---------- Controller ----------
  const servoCount = joints.length;
  const issues = [];
  let ctlSt = 'pass';
  if (d.code.control === 'wifi' && !ctrl.wifi) { ctlSt = 'fail'; issues.push(`${ctrl.name} has no Wi-Fi. Choose the ESP32 for the Wi-Fi remote.`); }
  if (d.electronics.driver === 'direct' && servoCount > ctrl.directPins.length) { ctlSt = 'fail'; issues.push(`${servoCount} servos but only ${ctrl.directPins.length} usable servo pins. Add a PCA9685 driver.`); }
  if (d.code.control === 'pots') {
    const avail = ctrl.analogPins.filter((p) => !(d.electronics.driver === 'pca9685' && (p === ctrl.sda || p === ctrl.scl)));
    if (servoCount > avail.length) { ctlSt = 'fail'; issues.push(`Potentiometer control needs ${servoCount} analog pins; ${avail.length} are free on the ${ctrl.name}${d.electronics.driver === 'pca9685' ? ' (A4/A5 are used by the driver)' : ''}.`); }
  }
  if (needsBT) issues.push('An HC-05 Bluetooth module is added to the parts list.');
  if (d.electronics.driver === 'direct' && servoCount > 4 && ctlSt !== 'fail') { ctlSt = 'warn'; issues.push('Driving many servos straight from the controller can cause jitter; a PCA9685 driver is smoother.'); }
  if (ctrl.logic === 3.3) issues.push('The ESP32 uses 3.3 V signals, which most hobby servos and the PCA9685 accept.');
  checks.push(check('controller', 'Controller and pins', ctlSt, ctlSt === 'pass' ? 'OK' : ctlSt === 'warn' ? 'Check' : 'Problem',
    issues.join(' ') || `${servoCount} servos on the ${ctrl.name} via ${drv.name.toLowerCase()}.`, ''));

  // ---------- Gripper ----------
  if (d.gripper.type !== 'none') {
    const gs = SERVOS[d.gripper.servo];
    const gripKgf = servoTorque(d.gripper.servo, Math.min(volts, gs.vmax)) / 3.5; // ~3.5 cm finger lever
    const needKgf = d.payload / 1000 / (2 * 0.4);                                // two pads, friction 0.4
    const u = needKgf / gripKgf;
    const st = gradeUtil(u, SERVO_PASS, SERVO_FAIL);
    mark('gripper-servo', st);
    checks.push(check('grip', 'Grip strength', st, fmt.pct(u),
      `Holding ${d.payload} g by friction needs about ${(needKgf * 1000).toFixed(0)} g of squeeze; the ${gs.name} gives roughly ${(gripKgf * 1000).toFixed(0)} g at the fingertips.`,
      st === 'pass' ? 'Rubber pads on the fingers improve grip a lot.' : 'Use a stronger gripper servo or add rubber finger pads.', ['gripper-servo']));
  }

  // ---------- Notes ----------
  const usesPrint = [d.base, ...d.segments, d.gripper].some((p) => MATERIALS[p.material]?.printed);
  if (usesPrint) {
    checks.push(check('printed', '3D-printed parts', 'info', 'Derated',
      'Printed strength is cut to about 60% of the solid material, scaled by infill, because layers bond weaker than the plastic itself. Print links lying flat so layers run along their length.'));
  }
  checks.push(check('estimates', 'About these numbers', 'info', 'Estimates',
    'Simplified physics with typical part specs. Screw holes, loose joints and real servo quality often matter more. Check your actual parts\' datasheets and test unloaded first.'));

  // ---------- Live pose readout ----------
  const L = chain(d, poseAngles(d, pose));
  const liveT = pitchTorques(L);
  const live = {};
  d.segments.forEach((s, k) => { live['seg' + k] = liveT[k] / servoTorque(s.servo, Math.min(volts, SERVOS[s.servo].vmax)); });

  // ---------- Parts (for bill of materials) ----------
  const parts = [];
  parts.push({ id: 'base-plate', group: 'Structure', name: 'Base plate', spec: `Ø${d.base.diameter} × ${d.base.thickness} mm`, material: d.base.material, infill: d.base.infill, qty: 1, mass: fixed[0].mass });
  parts.push({ id: 'turntable', group: 'Structure', name: 'Turntable disc', spec: `Ø${Math.round(d.base.diameter * 0.7)} × 5 mm`, material: d.base.material, infill: d.base.infill, qty: 1, mass: yawFixed[0].mass });
  parts.push({ id: 'bracket', group: 'Structure', name: 'Shoulder bracket (pair of uprights)', spec: `50 × ${d.shoulderHeight} × 3 mm, ×2`, material: d.segments[0].material, infill: d.segments[0].infill, qty: 1, mass: yawFixed[1].mass });
  d.segments.forEach((s, k) => {
    const sec = s.section;
    const dims = sec.type === 'ctube' ? `Ø${sec.d} × ${sec.t} wall` : sec.type === 'solid' ? `${sec.w} × ${sec.h}` : sec.type === 'plates' ? `2 plates ${sec.h} tall × ${sec.t} thick, ${sec.w} wide overall` : `${sec.w} × ${sec.h} × ${sec.t} wall`;
    parts.push({ id: 'link-' + k, group: 'Structure', name: s.name, spec: `${s.length} mm long, ${dims}`, material: s.material, infill: s.infill, qty: 1, mass: W.items.find((i) => i.id === 'link-' + k).mass });
  });
  if (d.gripper.type !== 'none') parts.push({ id: 'gripper', group: 'Structure', name: GRIPPERS[d.gripper.type].name, spec: `~${GRIPPERS[d.gripper.type].opening} mm opening`, material: d.gripper.material, infill: d.gripper.infill, qty: 1, mass: W.items.find((i) => i.id === 'gripper').mass });
  const servoCounts = {};
  for (const id of servoIds) servoCounts[id] = (servoCounts[id] || 0) + 1;
  for (const [id, q] of Object.entries(servoCounts)) parts.push({ id: 'servos-' + id, group: 'Motion', name: SERVOS[id].name, spec: `${SERVOS[id].torque.at(-1)[1]} kg·cm, ${SERVOS[id].vmin}–${SERVOS[id].vmax} V`, qty: q, mass: SERVOS[id].mass });
  if (d.base.bearing) parts.push({ id: 'bearing', group: 'Motion', name: 'Lazy-susan turntable bearing', spec: `~${Math.round(d.base.diameter * 0.5)} mm`, qty: 1, mass: 0, note: 'mass not modeled' });
  parts.push({ id: 'hardware', group: 'Motion', name: 'Servo horns, screws, bearings', spec: 'M3 screws and nuts, servo horns', qty: servoCount, mass: JOINT_HARDWARE_G });
  for (const e of elec) parts.push({ id: e.id, group: 'Electronics', name: e.name, spec: e.id === 'battery' ? `${pwr.volts} V, ${pwr.amps} A` : '', qty: 1, mass: e.mass });
  if (!pwr.carried) parts.push({ id: 'psu', group: 'Electronics', name: pwr.name, spec: `${pwr.volts} V, ${pwr.amps} A`, qty: 1, mass: 0, note: 'off the robot' });
  parts.push({ id: 'cap', group: 'Electronics', name: 'Electrolytic capacitor', spec: '1000 µF, 10 V or higher', qty: 1, mass: 2 });
  parts.push({ id: 'wires', group: 'Electronics', name: 'Wires and servo extension leads', spec: '22 AWG for power, jumper wires for signals', qty: 1, mass: 15 });

  const armMass = W.items.filter((i) => !i.payload).reduce((a, i) => a + i.mass, 0);
  const totalMass = sysMass - d.payload;
  const worst = checks.reduce((w, c) => (c.status === 'fail' ? 'fail' : c.status === 'warn' && w !== 'fail' ? 'warn' : w), 'pass');

  const massById = {};
  for (const it of [...fixed, ...yawItems]) massById[it.id] = it.mass;

  return {
    checks, partStatus, parts, jointUtil, live, worst, massById,
    summary: {
      totalMass, armMass, reach: W.tip.x, safePayload, peakCurrent: peak, sumStall, volts, servoCount,
      tipDeflection, comX, baseRadius: R, electronicsOnBase: onBase,
      tiles: [
        ['Total mass', fmt.g(totalMass), `arm ${fmt.g(armMass)}`],
        ['Reach', fmt.mm(W.tip.x), 'shoulder to fingertip'],
        ['Safe payload', safePayload > 5000 ? '5 kg+' : fmt.g(safePayload), 'keeps servos under 50%'],
        ['Peak current', fmt.a(peak), `${servoCount} servos at ${volts} V`],
      ],
    },
  };
}
