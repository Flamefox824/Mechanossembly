// Humanoid 3D model, facing +X. Joint offsets are degrees from standing straight.
// Demo: walk forward a few steps, then wave.
import * as THREE from 'three';
import { SERVOS, BATTERIES } from '../../core/index.js';
import { bodyGeom, jointList, moves, stepOf, SUPPLIES } from './index.js';
import { matFor, plainMat, Builder } from '../../scene/kit.js';

const RAD = Math.PI / 180;

export function buildHumanoidModel(d, analysis) {
  const B = new Builder(analysis, (id) => stepOf(d, id));
  const s = d.size;
  const geo = bodyGeom(d);
  const fm = () => matFor(d.frame.material);
  const sl = SERVOS[d.servos.legs], sa = SERVOS[d.servos.arms];
  const servoBox = (sv, id, name, parent, rotY = 0) => {
    const m = B.mesh(B.box(sv.size[1], sv.size[0], sv.size[2], plainMat(sv.cls === 'micro' ? '#2f62c4' : '#1c1e22')), id, name, parent);
    m.rotation.y = rotY;
    return m;
  };
  const body = new THREE.Group();     // moves forward while walking
  B.root.add(body);
  const pelvis = new THREE.Group();
  pelvis.position.y = geo.hipY;
  body.add(pelvis);
  const G = {};                        // joint key -> group

  // legs
  for (const [p, side] of [['l', 1], ['r', -1]]) {
    const id = 'leg-' + p;
    const hr = new THREE.Group(); hr.position.z = side * s.hipWidth / 2; pelvis.add(hr); G[p + 'hr'] = hr;
    servoBox(sl, id, 'Hip roll servo', hr).position.y = 8;
    const hp = new THREE.Group(); hr.add(hp); G[p + 'hp'] = hp;
    servoBox(sl, id, 'Hip pitch servo', hp, Math.PI / 2).position.y = -6;
    for (const zz of [-1, 1]) B.mesh(B.box(20, s.thigh, 2.5, fm()), id, 'Thigh plate', hp).position.set(0, -s.thigh / 2, zz * 13);
    const k = new THREE.Group(); k.position.y = -s.thigh; hp.add(k); G[p + 'k'] = k;
    servoBox(sl, id, 'Knee servo', k, Math.PI / 2);
    for (const zz of [-1, 1]) B.mesh(B.box(20, s.shin, 2.5, fm()), id, 'Shin plate', k).position.set(0, -s.shin / 2, zz * 13);
    const ap = new THREE.Group(); ap.position.y = -s.shin; k.add(ap); G[p + 'ap'] = ap;
    servoBox(sl, id, 'Ankle pitch servo', ap, Math.PI / 2);
    const ar = new THREE.Group(); ar.position.y = -(geo.ankleY - geo.footT) * 0.9; ap.add(ar); G[p + 'ar'] = ar;
    servoBox(sl, id, 'Ankle roll servo', ar).position.y = 6;
    const foot = B.mesh(B.box(s.footL, geo.footT, s.footW, fm()), 'foot-' + p, 'Foot', ar);
    foot.position.set(s.footL * 0.15, -(geo.ankleY - geo.footT) * 0.1 - geo.footT / 2, 0);
    B.mass(hp, id, 0, -s.thigh * 0.8, 0);
    B.explode(hr, [0, -30, side * 40]);
  }

  // torso
  const torso = new THREE.Group();
  torso.position.y = geo.torsoY0 - geo.hipY;
  pelvis.add(torso);
  const shell = B.mesh(B.box(s.torsoD, s.torsoH, s.torsoW, fm()), 'torso', 'Torso', torso);
  shell.position.y = s.torsoH / 2;
  B.mass(torso, 'torso', 0, s.torsoH / 2, 0);
  B.explode(torso, [0, 40, 0]);
  const sup = SUPPLIES[d.supply];
  if (!sup.tether) {
    const bat = BATTERIES[d.battery];
    const bm = B.mesh(B.box(s.torsoD * 0.7, 22, s.torsoW * 0.7, plainMat(bat.chem === 'LiPo' ? '#c8362e' : '#2c62c9')), 'battery', bat.name, torso);
    bm.position.set(s.torsoD * 0.55, 18, 0);
    B.mass(torso, 'battery', 0, 18, 0);
  }
  const pcb = B.mesh(B.box(4, s.torsoH * 0.55, s.torsoW * 0.7, plainMat('#2e3a8c')), 'electronics', 'Controller + PCA9685', torso);
  pcb.position.set(-s.torsoD / 2 - 3, s.torsoH * 0.55, 0);
  B.mass(torso, 'electronics', 0, s.torsoH * 0.55, 0);
  const chest = B.mesh(new THREE.Mesh(new THREE.CircleGeometry(10, 24), plainMat('#ff7a1a')), 'torso', 'Torso', torso);
  chest.rotation.y = Math.PI / 2;
  chest.position.set(s.torsoD / 2 + 0.6, s.torsoH * 0.7, 0);

  // arms
  for (const [p, side] of [['l', 1], ['r', -1]]) {
    const id = 'arm-' + p;
    const sp = new THREE.Group(); sp.position.set(0, s.torsoH - 12, side * (s.torsoW / 2 + 8)); torso.add(sp); G[p + 'sp'] = sp;
    servoBox(sa, id, 'Shoulder pitch servo', sp, Math.PI / 2);
    const sr = new THREE.Group(); sr.position.z = side * 10; sp.add(sr); G[p + 'sr'] = sr;
    servoBox(sa, id, 'Shoulder roll servo', sr).position.y = -10;
    B.mesh(B.box(14, s.upperArm, 2.5, fm()), id, 'Upper arm', sr).position.y = -s.upperArm / 2 - 10;
    const e = new THREE.Group(); e.position.y = -s.upperArm - 10; sr.add(e);
    if (d.armDOF === 3) { G[p + 'e'] = e; servoBox(sa, id, 'Elbow servo', e, Math.PI / 2); }
    B.mesh(B.box(14, s.forearm, 2.5, fm()), id, 'Forearm', e).position.y = -s.forearm / 2;
    const handM = B.mesh(new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), plainMat('#e6e9ee')), id, 'Hand', e);
    handM.position.y = -s.forearm - 4;
    B.mass(sr, id, 0, -s.upperArm, 0);
    B.explode(sp, [0, 10, side * 40]);
    if (d.payload > 0 && p === 'r') {
      const sz = Math.min(Math.cbrt(d.payload) * 10, 30);
      const pm = B.mesh(B.box(sz, sz, sz, plainMat('#34c38f')), 'payload', `Payload (${d.payload} g)`, e);
      pm.position.y = -s.forearm - 6 - sz / 2;
      B.mass(e, 'payload', 0, -s.forearm, 0);
    }
  }
  if (d.head) {
    const hd = new THREE.Group(); hd.position.y = s.torsoH; torso.add(hd); G.head = hd;
    servoBox(SERVOS[d.servos.head], 'head', 'Head servo', hd).position.y = 8;
    const skull = B.mesh(B.box(42, 38, 46, fm()), 'head', 'Head', hd);
    skull.position.y = 36;
    for (const z of [-10, 10]) B.mesh(new THREE.Mesh(new THREE.SphereGeometry(5, 12, 8), plainMat('#4fb3e8', { emissive: '#4fb3e8', emissiveIntensity: 0.4 })), 'head', 'Eye', hd).position.set(22, 40, z);
    B.mass(hd, 'head', 0, 30, 0);
    B.explode(hd, [0, 60, 0]);
  }

  const joints = jointList(d);
  function setPose(pose) {
    for (const j of joints) {
      const g = G[j.key];
      if (!g) continue;
      const a = (pose[j.key] ?? 0) * RAD;
      if (j.axis === 'pitch') g.rotation.z = a;
      else if (j.axis === 'roll') g.rotation.x = j.key.endsWith('sr') ? -j.side * a : a;
      else g.rotation.y = a;
    }
    // keep the stance foot on the ground: lower the body by how much the legs bend
    const legDrop = (p) => {
      const hp = (pose[p + 'hp'] ?? 0) * RAD, k = (pose[p + 'k'] ?? 0) * RAD;
      const kneeY = -s.thigh * Math.cos(hp);
      const ankleY = kneeY - s.shin * Math.cos(hp + k);
      return s.thigh + s.shin + ankleY;
    };
    pelvis.position.y = geo.hipY - Math.max(0, Math.min(legDrop('l'), legDrop('r')));
  }

  // demo: walk, then wave
  const mv = moves(d);
  const keys = joints.map((j) => j.key);
  const full = (o) => Object.fromEntries(keys.map((k) => [k, o[k] ?? 0]));
  const seq = [
    ...[...mv.sequences.walk, ...mv.sequences.walk].map((f) => [full(f), 0.45, true]),
    [full({}), 0.6, false],
    [full(mv.poses.wave), 0.8, false],
    ...[0, 1, 2].flatMap(() => mv.sequences.wavehand.map((f) => [full(f), 0.35, false])),
    [full({}), 0.8, false],
  ];
  let running = false, i = 0, tt = 0, from = full({});
  const stride = (s.thigh + s.shin) * 0.3;
  return {
    root: B.root, meshes: B.meshes, massPoints: B.massPoints, setPose, setExplode: B.setExplode,
    baseRadius: Math.max(s.footL, s.hipWidth + s.footW) / 2, envelope: null,
    startDemo() { running = true; i = 0; tt = 0; from = full({}); body.position.set(0, 0, 0); },
    stopDemo() { running = false; body.position.set(0, 0, 0); setPose({}); },
    tickDemo(dt) {
      if (!running) return null;
      const [to, dur, walking] = seq[i];
      tt += dt / dur;
      const k = Math.min(1, tt);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const pose = {};
      for (const key of keys) pose[key] = from[key] + (to[key] - from[key]) * e;
      setPose(pose);
      if (walking) body.position.x += (stride / 3) * dt / dur;
      if (k >= 1) { from = to; tt = 0; i = (i + 1) % seq.length; if (i === 0) body.position.x = 0; }
      return pose;
    },
  };
}
