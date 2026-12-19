// Robotic arm: builds the three.js scene graph from a design.
// Units are millimetres. Y is up, the arm reaches along +X when the base is at 90°.
import * as THREE from 'three';
import { MATERIALS, SERVOS, CONTROLLERS, DRIVERS, POWER, GRIPPERS, sectionProps } from '../../core/index.js';
import { jointList, assemblyStepIndex } from './design.js';
import { Payload } from '../../scene/physics.js';

const RAD = Math.PI / 180;

function matFor(materialId) {
  const m = MATERIALS[materialId] || MATERIALS.pla;
  return new THREE.MeshStandardMaterial({
    color: m.color,
    metalness: m.metal ? 0.75 : materialId === 'carbon' ? 0.3 : 0.05,
    roughness: m.metal ? 0.32 : 0.62,
    transparent: !!m.clear,
    opacity: m.clear ? 0.72 : 1,
  });
}
const servoMat = (id) => new THREE.MeshStandardMaterial({ color: id === 'sg90' ? '#2f62c4' : id === 'mg90s' ? '#3a3d44' : '#1c1e22', roughness: 0.5, metalness: 0.1 });
const plainMat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, ...extra });

export function buildArmModel(d, analysis) {
  const steps = assemblyStepIndex(d);
  const root = new THREE.Group();
  const meshes = [];
  const massPoints = [];
  const explodables = []; // { obj, base: Vector3, dir: Vector3 }

  const tag = (mesh, partId, name, step) => {
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData = { partId, name, step };
    meshes.push(mesh);
    return mesh;
  };
  const box = (x, y, z, mat) => new THREE.Mesh(new THREE.BoxGeometry(x, y, z), mat);
  const massPoint = (parent, id, x, y, z) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    o.userData.mass = analysis.massById[id] || 0;
    parent.add(o);
    massPoints.push(o);
  };
  const explode = (obj, dir) => explodables.push({ obj, base: obj.position.clone(), dir: new THREE.Vector3(...dir) });

  const R = d.base.diameter / 2;
  const t = d.base.thickness;
  const bsv = SERVOS[d.base.servo];

  // --- Base plate
  const plate = tag(new THREE.Mesh(new THREE.CylinderGeometry(R, R, t, 72), matFor(d.base.material)), 'base-plate', 'Base plate', steps.base);
  plate.position.y = t / 2;
  root.add(plate);
  massPoint(root, 'base-plate', 0, t / 2, 0);
  explode(plate, [0, -40, 0]);

  // --- Base servo, standing with the shaft up, long side along Z
  const baseServoGroup = new THREE.Group();
  baseServoGroup.position.y = t;
  root.add(baseServoGroup);
  const bs = tag(box(bsv.size[1], bsv.size[2], bsv.size[0], servoMat(d.base.servo)), 'base-servo', bsv.name + ' (base)', steps.baseServo);
  bs.position.set(0, bsv.size[2] / 2, bsv.size[0] * 0.22);
  baseServoGroup.add(bs);
  massPoint(baseServoGroup, 'base-servo', 0, bsv.size[2] / 2, 0);
  explode(baseServoGroup, [0, -15, 0]);
  if (d.base.bearing) {
    const ring = tag(new THREE.Mesh(new THREE.TorusGeometry(R * 0.38, 3, 10, 48), plainMat('#9aa1a9', { metalness: 0.8, roughness: 0.3 })), 'bearing', 'Turntable bearing', steps.baseServo);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = bsv.size[2] - 2;
    baseServoGroup.add(ring);
  }

  // --- Yaw group (rotates with the base servo)
  const yaw = new THREE.Group();
  yaw.position.y = t + bsv.size[2] + 2;
  root.add(yaw);
  explode(yaw, [0, 25, 0]);
  const turntable = tag(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.7, R * 0.7, 5, 64), matFor(d.base.material)), 'turntable', 'Turntable', steps.turntable);
  turntable.position.y = 2.5;
  yaw.add(turntable);
  massPoint(yaw, 'turntable', 0, 2.5, 0);

  const s0 = d.segments[0];
  const sv0 = SERVOS[s0.servo];
  const SH = d.shoulderHeight;
  const gap = Math.max(sectionProps(s0.section).outerW, sv0.size[2]) + 8;
  const bracketMat = matFor(s0.material);
  for (const side of [-1, 1]) {
    const up = tag(box(50, SH + 12, 3, bracketMat.clone()), 'bracket', 'Shoulder bracket', steps.turntable);
    up.position.set(0, 5 + (SH + 12) / 2, side * (gap / 2 + 1.5));
    yaw.add(up);
  }
  massPoint(yaw, 'bracket', 0, 5 + SH / 2, 0);

  const pivotY = 5 + SH;
  const shoulderServo = tag(box(sv0.size[0], sv0.size[1], sv0.size[2], servoMat(s0.servo)), 'servo-0', s0.jointName + ' servo', steps.servo0);
  shoulderServo.position.set(-sv0.size[0] * 0.22, pivotY, 0);
  yaw.add(shoulderServo);
  massPoint(yaw, 'servo-0', 0, pivotY, 0);

  // --- Pitch chain
  const pitchGroups = [];
  let parent = yaw;
  const n = d.segments.length;
  d.segments.forEach((s, i) => {
    const g = new THREE.Group();
    if (i === 0) g.position.set(0, pivotY, 0);
    else g.position.set(d.segments[i - 1].length, 0, 0);
    parent.add(g);
    pitchGroups.push(g);
    if (i > 0) explode(g, [30, 0, 0]);
    else explode(g, [0, 25, 0]);

    const L = s.length;
    const sec = s.section;
    const m = matFor(s.material);
    const step = steps.links[i];
    if (sec.type === 'ctube') {
      const tube = tag(new THREE.Mesh(new THREE.CylinderGeometry(sec.d / 2, sec.d / 2, L, 28), m), 'link-' + i, s.name, step);
      tube.rotation.z = -Math.PI / 2;
      tube.position.x = L / 2;
      g.add(tube);
    } else if (sec.type === 'plates') {
      for (const side of [-1, 1]) {
        const pl = tag(box(L + 16, sec.h, sec.t, m.clone()), 'link-' + i, s.name, step);
        pl.position.set(L / 2, 0, side * (sec.w / 2 - sec.t / 2));
        g.add(pl);
      }
    } else {
      const bar = tag(box(L, sec.h, sec.w, m), 'link-' + i, s.name, step);
      bar.position.x = L / 2;
      g.add(bar);
    }
    massPoint(g, 'link-' + i, L / 2, 0, 0);

    // horn at the joint
    const horn = tag(new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 3, 20), plainMat('#f2f2ee')), 'link-' + i, s.jointName + ' horn', step);
    horn.rotation.x = Math.PI / 2;
    horn.position.z = SERVOS[s.servo].size[2] / 2 + 1.5;
    g.add(horn);

    if (i < n - 1) {
      const nx = d.segments[i + 1];
      const sv = SERVOS[nx.servo];
      const srv = tag(box(sv.size[0], sv.size[1], sv.size[2], servoMat(nx.servo)), 'servo-' + (i + 1), nx.jointName + ' servo', step);
      srv.position.set(L - sv.size[0] * 0.22, 0, 0);
      g.add(srv);
      massPoint(g, 'servo-' + (i + 1), L, 0, 0);
      massPoint(g, 'hw-' + (i + 1), L, 0, 0);
    }
    parent = g;
  });

  // --- End effector
  const last = d.segments[n - 1];
  const endG = new THREE.Group();
  endG.position.set(last.length, 0, 0);
  parent.add(endG);
  explode(endG, [30, 0, 0]);
  let rollGroup = endG;
  let off = 0;
  if (d.wristRoll.enabled) {
    const rs = SERVOS[d.wristRoll.servo];
    const rl = rs.size[0] + 6;
    const rsv = tag(box(rl - 4, rs.size[1], rs.size[2] * 0.8, servoMat(d.wristRoll.servo)), 'roll-servo', 'Wrist roll servo', steps.roll);
    rsv.position.x = rl / 2;
    endG.add(rsv);
    massPoint(endG, 'roll-servo', rl / 2, 0, 0);
    rollGroup = new THREE.Group();
    rollGroup.position.x = rl;
    endG.add(rollGroup);
    off = rl;
  }
  const fingers = [];
  const gr = GRIPPERS[d.gripper.type];
  if (d.gripper.type !== 'none') {
    const gm = matFor(d.gripper.material);
    const palm = tag(box(20, 26, 36, gm), 'gripper', gr.name, steps.gripper);
    palm.position.x = 10;
    rollGroup.add(palm);
    const gsv = SERVOS[d.gripper.servo];
    const gs = tag(box(gsv.size[0], gsv.size[2] * 0.7, gsv.size[1], servoMat(d.gripper.servo)), 'gripper-servo', 'Gripper servo', steps.gripper);
    gs.position.set(10, 13 + gsv.size[2] * 0.35, 0);
    rollGroup.add(gs);
    const fl = gr.length * 0.72;
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(20, 0, side * 10);
      const f = tag(box(fl, 14, 4, gm.clone()), 'gripper', gr.name + ' finger', steps.gripper);
      f.position.x = fl / 2;
      pivot.add(f);
      const pad = tag(box(fl * 0.4, 12, 2, plainMat('#2b2b2b')), 'gripper', 'Finger pad', steps.gripper);
      pad.position.set(fl * 0.78, 0, -side * 3);
      pivot.add(pad);
      rollGroup.add(pivot);
      fingers.push({ pivot, side });
    }
    massPoint(rollGroup, 'gripper', gr.length * 0.4, 0, 0);
    massPoint(rollGroup, 'gripper-servo', 15, 0, 0);
  }
  let payloadMesh = null, payloadX = 0, payloadSize = 0;
  if (d.payload > 0) {
    payloadSize = Math.min(Math.cbrt(d.payload) * 10, 40); // ~1 g/cm³ cube, in mm
    payloadMesh = tag(box(payloadSize, payloadSize, payloadSize, plainMat('#34c38f', { transparent: true, opacity: 0.8 })), 'payload', `Payload (${d.payload} g)`, steps.gripper);
    payloadX = d.gripper.type !== 'none' ? gr.length * 0.85 : 10;
    payloadMesh.position.x = payloadX;
    rollGroup.add(payloadMesh);
    massPoint(rollGroup, 'payload', payloadX, 0, 0);
  }
  const toolLen = off + (d.gripper.type !== 'none' ? gr.length * 0.85 : 10);

  // --- Electronics
  const ctrl = CONTROLLERS[d.electronics.controller];
  const elecG = new THREE.Group();
  const onBase = analysis.summary.electronicsOnBase;
  elecG.position.set(onBase ? -0.55 * R : -(R + 55), onBase ? t : 0, 0);
  root.add(elecG);
  explode(elecG, [-40, 20, 0]);
  const board = tag(box(ctrl.size[1], 2, ctrl.size[0], plainMat(d.electronics.controller === 'esp32' ? '#1f2a36' : '#13708a')), 'controller', ctrl.name, steps.electronics);
  board.position.y = 6;
  elecG.add(board);
  const chip = tag(box(ctrl.size[1] * 0.35, 3, ctrl.size[0] * 0.3, plainMat('#111')), 'controller', ctrl.name, steps.electronics);
  chip.position.y = 8.5;
  elecG.add(chip);
  massPoint(elecG, 'controller', 0, 6, 0);
  let stackY = 12;
  if (d.electronics.driver === 'pca9685') {
    const drv = tag(box(25, 2, 62, plainMat('#2e3a8c')), 'driver', DRIVERS.pca9685.name, steps.electronics);
    drv.position.set(0, stackY + 6, 0);
    elecG.add(drv);
    massPoint(elecG, 'driver', 0, stackY + 6, 0);
    stackY += 10;
  }
  if (d.code.control === 'bluetooth' && !ctrl.bt) {
    const bt = tag(box(16, 4, 37, plainMat('#1b4fd1')), 'bt', 'HC-05 Bluetooth module', steps.electronics);
    bt.position.set(onBase ? 0 : 30, stackY + 6, 0);
    elecG.add(bt);
    massPoint(elecG, 'bt', 0, stackY + 6, 0);
    stackY += 8;
  }
  const pwr = POWER[d.electronics.power];
  if (pwr.carried) {
    const bat = tag(box(34, 22, 70, plainMat(pwr.lipo ? '#c8362e' : '#2c2c2c')), 'battery', pwr.name, steps.electronics);
    bat.position.set(0, stackY + 16, 0);
    elecG.add(bat);
    massPoint(elecG, 'battery', 0, stackY + 16, 0);
  }

  // --- Pose and explode controls
  const joints = jointList(d);
  const gripRange = (a) => {
    const j = joints.find((x) => x.key === 'grip');
    const u = j ? (a - j.min) / Math.max(1, j.max - j.min) : 0;
    return (1 - Math.min(1, Math.max(0, u))) * 32 * RAD; // min angle = fully open
  };
  function setPose(pose) {
    yaw.rotation.y = ((pose.base ?? d.base.home) - 90) * RAD;
    pitchGroups.forEach((g, i) => {
      const a = pose['seg' + i] ?? d.segments[i].home;
      g.rotation.z = (i === 0 ? a : a - 90) * RAD;
    });
    if (d.wristRoll.enabled) rollGroup.rotation.x = ((pose.roll ?? d.wristRoll.home) - 90) * RAD;
    const open = gripRange(pose.grip ?? d.gripper.home);
    for (const f of fingers) f.pivot.rotation.y = -f.side * open;
  }
  function setExplode(e) {
    for (const x of explodables) x.obj.position.copy(x.base).addScaledVector(x.dir, e);
  }

  const shoulderPivot = new THREE.Vector3(0, t + bsv.size[2] + 2 + pivotY, 0);
  const demo = makeArmDemo({ d, joints, root, rollGroup, payloadMesh, payloadX, payloadSize, setPose, shoulderPivot, toolLen, R, fingerLen: gr ? gr.length * 0.72 : 0 });
  return {
    root, meshes, massPoints, setPose, setExplode, baseRadius: R,
    envelope: { center: shoulderPivot, radius: analysis.summary.reach },
    startDemo: demo.start, stopDemo: demo.stop, tickDemo: demo.tick,
  };
}

// ---------- "How it moves": inverse kinematics pick-and-place with a real falling payload ----------
function makeArmDemo({ d, joints, root, rollGroup, payloadMesh, payloadX, payloadSize, setPose, shoulderPivot, toolLen, R, fingerLen }) {
  const RADd = 180 / Math.PI;
  const lim = Object.fromEntries(joints.map((j) => [j.key, j]));
  const clampJ = (k, a) => Math.min(lim[k].max, Math.max(lim[k].min, a));
  const segs = d.segments;
  const n = segs.length;
  const home = Object.fromEntries(joints.map((j) => [j.key, j.home]));
  const grip = lim.grip;
  const half = payloadSize / 2;

  // Solve joint angles that put the gripper (pointing down) at a world point.
  function ik(x, y, z) {
    const pose = { ...home };
    pose.base = clampJ('base', 90 + Math.atan2(-z, x) * RADd);
    const r = Math.hypot(x, z);
    let ok = true;
    if (n === 1) {
      pose.seg0 = clampJ('seg0', Math.atan2(y - shoulderPivot.y, r) * RADd);
      return { pose, ok: false };
    }
    const last = n >= 3 ? segs[n - 1].length : 0;
    const tool = n >= 3 ? toolLen + last : 0;           // wrist link + tool hang straight down
    const a = segs[0].length;
    let b = segs.slice(1, n >= 3 ? n - 1 : n).reduce((s, g) => s + g.length, 0) + (n === 2 ? toolLen : 0);
    const dx = r, dy = (y + tool) - shoulderPivot.y;
    let D = Math.hypot(dx, dy);
    if (D > a + b - 1) { D = a + b - 1; ok = false; }
    if (D < Math.abs(a - b) + 1) { D = Math.abs(a - b) + 1; ok = false; }
    const phi = Math.atan2(dy, dx);
    const alpha = Math.acos(Math.min(1, Math.max(-1, (a * a + D * D - b * b) / (2 * a * D))));
    const gamma = Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - D * D) / (2 * a * b))));
    const dir0 = phi + alpha;
    const dir1 = dir0 - (Math.PI - gamma);
    const want = { seg0: dir0 * RADd, seg1: 90 + (dir1 - dir0) * RADd };
    for (let i = 2; i < n - 1; i++) want['seg' + i] = 90;
    if (n >= 3) want['seg' + (n - 1)] = 90 + (-90 - dir1 * RADd);
    for (const [k, v] of Object.entries(want)) {
      const c = clampJ(k, v);
      if (Math.abs(c - v) > 1) ok = false;
      pose[k] = c;
    }
    return { pose, ok };
  }

  // Pick a reachable spot on the floor, clear of the base plate.
  function findSpot(azDeg) {
    const az = azDeg / RADd;
    const reachH = segs.reduce((s, g) => s + g.length, 0) + toolLen;
    for (let f = 0.8; f >= 0.25; f -= 0.05) {
      const r = Math.max(R + half + 15, reachH * f);
      const x = Math.cos(az) * r, z = -Math.sin(az) * r;
      const top = ik(x, half + 60, z), bottom = ik(x, half, z);
      if (top.ok && bottom.ok) return { x, z, top: top.pose, bottom: bottom.pose };
    }
    return null;
  }

  let body = null, frames = [], fi = 0, ft = 0, from = null, spots = null, at = 0, running = false;
  const gripClosedFor = () => {
    if (!grip) return home.grip;
    const open = Math.asin(Math.min(1, Math.max(0, (half + 3 - 10) / Math.max(1, fingerLen * 0.78))));
    const u = 1 - Math.min(1, (open * RADd) / 32);
    return grip.min + u * (grip.max - grip.min);
  };

  function plan() {
    const g = (p, v) => (grip ? { ...p, grip: v } : p);
    const closed = gripClosedFor();
    const A = spots[at], B = spots[1 - at];
    const lift = (p) => ({ ...p });
    frames = [
      [g(home, grip?.min ?? 0), 1.0],
      [g(A.top, grip?.min ?? 0), 1.3],
      [g(A.bottom, grip?.min ?? 0), 0.8],
      [g(A.bottom, closed), 0.5, 'grab'],
      [g(lift(A.top), closed), 0.7],
      [g(B.top, closed), 1.4],
      [g(B.top, closed), 0.3],
      [g(B.top, grip?.min ?? 0), 0.4, 'release'],
      [g(home, grip?.min ?? 0), 1.2],
    ];
    fi = 0; ft = 0;
  }

  function start() {
    running = true;
    from = { ...home };
    spots = payloadMesh && grip ? [findSpot(60), findSpot(125)] : null;
    if (spots && spots[0] && spots[1]) {
      root.attach(payloadMesh);
      payloadMesh.rotation.set(0, 0, 0);
      body = new Payload(payloadMesh, { halfHeight: half });
      at = 0;
      body.placeAt(spots[0].x, spots[0].z);
      plan();
    } else {
      // can't reach the floor with a gripper: show a simple motion loop instead
      spots = null; body = null;
      const swing = (b) => ({ ...home, base: clampJ('base', b) });
      frames = [[swing(60), 1.2], [swing(125), 1.6], [home, 1.2]];
      fi = 0; ft = 0;
    }
  }

  function stop() {
    running = false;
    if (payloadMesh && payloadMesh.parent !== rollGroup) {
      rollGroup.add(payloadMesh);
      payloadMesh.position.set(payloadX, 0, 0);
      payloadMesh.rotation.set(0, 0, 0);
    }
    body = null;
  }

  function tick(dt) {
    if (!running) return null;
    const [to, dur, action] = frames[fi];
    ft += dt / dur;
    const k = Math.min(1, ft);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    const pose = {};
    for (const key of Object.keys(home)) pose[key] = (from[key] ?? home[key]) + ((to[key] ?? home[key]) - (from[key] ?? home[key])) * e;
    setPose(pose);
    if (k >= 1) {
      if (body && action === 'grab') body.grab(rollGroup);
      if (body && action === 'release') body.release(body.vel.clone());
      from = { ...to };
      ft = 0;
      fi++;
      if (fi >= frames.length) {
        fi = 0;
        if (body) { at = 1 - at; plan(); }
      }
    }
    body?.step(dt);
    return pose;
  }
  return { start, stop, tick };
}

