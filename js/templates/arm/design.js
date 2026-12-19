// Robotic arm: design data model, defaults and joint list.
import { SERVOS, CONTROLLERS, POWER, DRIVERS, GRIPPERS } from '../../core/catalog.js';
import { MATERIALS, SECTIONS } from '../../core/index.js';

let uid = 0;
export const newId = () => 's' + Date.now().toString(36) + (uid++);

export function defaultSegment(i) {
  const presets = [
    { name: 'Upper arm', jointName: 'Shoulder', length: 110, servo: 'mg996r', section: { type: 'plates', w: 34, h: 28, t: 3, d: 20 } },
    { name: 'Forearm',   jointName: 'Elbow',    length: 100, servo: 'mg996r', section: { type: 'plates', w: 30, h: 24, t: 3, d: 18 } },
    { name: 'Wrist link', jointName: 'Wrist',   length: 45,  servo: 'mg90s',  section: { type: 'solid', w: 16, h: 14, t: 2, d: 14 } },
  ];
  const p = presets[i] || { name: `Link ${i + 1}`, jointName: `Joint ${i + 1}`, length: 80, servo: 'mg996r', section: { type: 'plates', w: 30, h: 24, t: 3, d: 18 } };
  return { id: newId(), ...structuredClone(p), material: 'pla', infill: 40, min: 0, max: 180, home: 90 };
}

export function defaultDesign() {
  const segs = [defaultSegment(0), defaultSegment(1), defaultSegment(2)];
  segs[0].home = 100; segs[1].home = 20; segs[2].home = 60;
  return {
    template: 'arm',
    version: 1,
    name: 'My robotic arm',
    base: { diameter: 200, thickness: 12, material: 'plywood', infill: 40, servo: 'mg996r', bearing: true, clamped: false, min: 0, max: 180, home: 90 },
    shoulderHeight: 55,
    segments: segs,
    wristRoll: { enabled: false, servo: 'mg90s', min: 0, max: 180, home: 90 },
    gripper: { type: 'claw', servo: 'sg90', material: 'pla', infill: 40, min: 20, max: 110, home: 30 },
    payload: 50,
    electronics: { controller: 'esp32', driver: 'pca9685', power: 'a6v10' },
    code: { control: 'wifi', smooth: true, poses: true, record: true, limits: true },
    custom: { density: 1.2, strength: 40, E: 2.5 },
  };
}

// Fill gaps / repair a design loaded from storage or a file.
export function normalizeDesign(d) {
  const def = defaultDesign();
  if (!d || d.template !== 'arm') return def;
  const out = { ...def, ...d };
  out.base = { ...def.base, ...d.base };
  out.wristRoll = { ...def.wristRoll, ...d.wristRoll };
  out.gripper = { ...def.gripper, ...d.gripper };
  out.electronics = { ...def.electronics, ...d.electronics };
  out.code = { ...def.code, ...d.code };
  out.custom = { ...def.custom, ...d.custom };
  out.segments = (Array.isArray(d.segments) && d.segments.length ? d.segments : def.segments).slice(0, 5).map((s, i) => {
    const ds = defaultSegment(i);
    const seg = { ...ds, ...s, section: { ...ds.section, ...(s.section || {}) } };
    if (!SECTIONS[seg.section.type]) seg.section.type = 'plates';
    if (!MATERIALS[seg.material]) seg.material = 'pla';
    if (!SERVOS[seg.servo]) seg.servo = 'mg996r';
    return seg;
  });
  if (!MATERIALS[out.base.material]) out.base.material = 'plywood';
  if (!SERVOS[out.base.servo]) out.base.servo = 'mg996r';
  if (!GRIPPERS[out.gripper.type]) out.gripper.type = 'claw';
  if (!CONTROLLERS[out.electronics.controller]) out.electronics.controller = 'esp32';
  if (!DRIVERS[out.electronics.driver]) out.electronics.driver = 'pca9685';
  if (!POWER[out.electronics.power]) out.electronics.power = 'a6v5';
  return out;
}

// Ordered list of every servo-driven joint. Used by the pose sliders, physics and code.
export function jointList(d) {
  const joints = [{ key: 'base', name: 'Base', short: 'base', servo: d.base.servo, min: d.base.min, max: d.base.max, home: d.base.home, kind: 'yaw' }];
  d.segments.forEach((s, i) => joints.push({ key: 'seg' + i, segIndex: i, name: s.jointName, short: s.jointName.toLowerCase().replace(/[^a-z0-9]+/g, ''), servo: s.servo, min: s.min, max: s.max, home: s.home, kind: 'pitch' }));
  if (d.wristRoll.enabled) joints.push({ key: 'roll', name: 'Wrist roll', short: 'roll', servo: d.wristRoll.servo, min: d.wristRoll.min, max: d.wristRoll.max, home: d.wristRoll.home, kind: 'roll' });
  if (d.gripper.type !== 'none') joints.push({ key: 'grip', name: 'Gripper', short: 'grip', servo: d.gripper.servo, min: d.gripper.min, max: d.gripper.max, home: d.gripper.home, kind: 'grip' });
  // make short names unique for serial commands
  const seen = {};
  for (const j of joints) { if (seen[j.short]) j.short += ++seen[j.short]; else seen[j.short] = 1; }
  return joints;
}

export function homePose(d) {
  const pose = {};
  for (const j of jointList(d)) pose[j.key] = j.home;
  return pose;
}

// Map design parts to assembly step numbers (shared with assembly.js)
export function assemblyStepIndex(d) {
  let k = 1;
  const s = { base: k++, baseServo: k++, turntable: k++, servo0: k++, links: [] };
  d.segments.forEach(() => s.links.push(k++));
  if (d.wristRoll.enabled) s.roll = k++;
  if (d.gripper.type !== 'none' || d.payload > 0) s.gripper = k++;
  s.electronics = k++;
  s.total = k - 1;
  return s;
}
