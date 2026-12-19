// RC car 3D model with a driving demo. X forward, Y up.
import * as THREE from 'three';
import { MATERIALS, DC_MOTORS, MOTOR_DRIVERS, CONTROLLERS, BATTERIES, SERVOS } from '../../core/index.js';
import { layout, stepOf } from './index.js';
import { Payload } from '../../scene/physics.js';
import { matFor, plainMat, Builder } from '../../scene/kit.js';

export function buildCarModel(d, analysis) {
  const B = new Builder(analysis, (id) => stepOf(d, id));
  const L = layout(d);
  const c = d.chassis;
  const body = new THREE.Group();      // everything that drives around
  B.root.add(body);
  const r = L.r;

  const plate = B.mesh(B.box(c.length, c.thickness, c.width, matFor(c.material)), 'chassis', 'Chassis plate', body);
  plate.position.y = L.deckY + c.thickness / 2;
  B.mass(body, 'chassis', 0, plate.position.y, 0);
  B.explode(plate, [0, 30, 0]);

  // wheels and motors
  const wb = d.wheelbase / 2, tr = d.track / 2;
  const motor = DC_MOTORS[d.drive.motor];
  const wheels = [];
  const steerGroups = [];
  [[wb, tr], [wb, -tr], [-wb, tr], [-wb, -tr]].forEach(([x, z], i) => {
    const hub = new THREE.Group();
    hub.position.set(x, r, z);
    body.add(hub);
    let mount = hub;
    if (d.drive.layout === 'steer' && x > 0) { const s = new THREE.Group(); hub.add(s); steerGroups.push(s); mount = s; }
    const spin = new THREE.Group();
    mount.add(spin);
    const tire = B.mesh(new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.wheels.width, 32), plainMat('#1d1f23', { roughness: 0.9 })), 'wheel-' + i, 'Wheel', spin);
    tire.rotation.x = Math.PI / 2;
    const rim = B.mesh(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, d.wheels.width + 1, 6), plainMat('#f0a020')), 'wheel-' + i, 'Wheel hub', spin);
    rim.rotation.x = Math.PI / 2;
    wheels.push(spin);
    B.mass(hub, 'wheel-' + i, 0, 0, 0);
    B.explode(hub, [0, 0, Math.sign(z) * 40]);
  });
  const motorPos = d.drive.motors === 4 ? [[wb, tr], [wb, -tr], [-wb, tr], [-wb, -tr]] : [[-wb, tr], [-wb, -tr]];
  motorPos.forEach(([x, z], i) => {
    const m = B.mesh(B.box(motor.size[1], motor.size[2], motor.size[0], plainMat(d.drive.motor === 'tt' ? '#f2c230' : '#a7adb5', { metalness: 0.5 })), 'motor-' + i, motor.name, body);
    m.position.set(x, r, Math.sign(z) * (tr - d.wheels.width / 2 - motor.size[0] / 2 - 2));
    B.mass(body, 'motor-' + i, m.position.x, r, m.position.z);
    B.explode(m, [0, -25, Math.sign(z) * 15]);
  });
  if (d.drive.motors === 2) {
    const axle = B.mesh(new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, d.track, 10), plainMat('#9aa1a9', { metalness: 0.8 })), 'chassis', 'Front axle', body);
    axle.rotation.x = Math.PI / 2;
    axle.position.set(wb, r, 0);
  }

  // electronics on the deck
  const top = L.topY;
  const bat = BATTERIES[d.battery];
  const bm = B.mesh(B.box(Math.min(c.length * 0.45, 80), 22, Math.min(c.width * 0.5, 40), plainMat(bat.chem === 'LiPo' ? '#c8362e' : '#2c62c9')), 'battery', bat.name, body);
  bm.position.set(-c.length * 0.1, top + 11, 0);
  B.mass(body, 'battery', bm.position.x, bm.position.y, 0);
  B.explode(bm, [0, 40, 0]);
  const drv = MOTOR_DRIVERS[d.drive.driver];
  const dm = B.mesh(B.box(drv.mass > 20 ? 43 : 20, drv.mass > 20 ? 26 : 4, drv.mass > 20 ? 43 : 20, plainMat('#c0392b')), 'driver', drv.name, body);
  dm.position.set(c.length * 0.15, top + (drv.mass > 20 ? 13 : 2), 0);
  B.mass(body, 'driver', dm.position.x, dm.position.y, 0);
  B.explode(dm, [10, 45, 0]);
  const ctrl = CONTROLLERS[d.controller];
  const cb = B.mesh(B.box(ctrl.size[0], 4, ctrl.size[1], plainMat(d.controller === 'esp32' ? '#1f2a36' : '#13708a')), 'controller', ctrl.name, body);
  cb.position.set(-c.length * 0.32, top + 8, 0);
  B.mass(body, 'controller', cb.position.x, cb.position.y, 0);
  B.explode(cb, [-10, 50, 0]);
  if (d.ultrasonic) {
    const g = new THREE.Group();
    g.position.set(c.length / 2 - 6, top + 15, 0);
    body.add(g);
    B.mesh(B.box(4, 20, 45, plainMat('#1b4fd1')), 'sonar', 'HC-SR04 distance sensor', g);
    for (const z of [-13, 13]) {
      const eye = B.mesh(new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 10, 20), plainMat('#c9ced6', { metalness: 0.6 })), 'sonar', 'HC-SR04 distance sensor', g);
      eye.rotation.z = Math.PI / 2;
      eye.position.set(5, 0, z);
    }
    B.mass(g, 'sonar', 0, 0, 0);
    B.explode(g, [30, 20, 0]);
  }
  if (d.drive.layout === 'steer') {
    const sv = SERVOS[d.steering.servo];
    const s = B.mesh(B.box(sv.size[0], sv.size[2], sv.size[1], plainMat('#2f62c4')), 'steer-servo', 'Steering servo', body);
    s.position.set(wb - 10, L.deckY - sv.size[2] / 2, 0);
    B.mass(body, 'steer-servo', s.position.x, s.position.y, 0);
    const tie = B.mesh(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, d.track - d.wheels.width, 8), plainMat('#9aa1a9', { metalness: 0.8 })), 'steer-servo', 'Tie rod', body);
    tie.rotation.x = Math.PI / 2;
    tie.position.set(wb - 14, r, 0);
  }
  if (d.shell) {
    const sh = B.mesh(B.box(c.length * 1.02, 45, c.width * 0.98, matFor(d.shellMaterial, { transparent: true, opacity: 0.35 })), 'shell', 'Body shell', body);
    sh.position.set(0, top + 23, 0);
    B.mass(body, 'shell', 0, top + 35, 0);
    B.explode(sh, [0, 90, 0]);
  }
  B.mass(body, 'wires', 0, top + 5, 0);

  // payload resting on the deck, carried by physics
  let payload = null;
  if (d.payload > 0) {
    const sz = Math.min(Math.cbrt(d.payload) * 10, c.width * 0.6);
    const pm = B.mesh(B.box(sz, sz, sz, plainMat('#34c38f', { transparent: true, opacity: 0.85 })), 'payload', `Payload (${d.payload} g)`, B.root);
    pm.position.set(-c.length * 0.15 + c.length * 0.1, top + sz / 2 + 24, 0);
    B.mass(pm, 'payload', 0, 0, 0);
    payload = new Payload(pm, { halfHeight: sz / 2 });
    payload.grab(body);
  }

  function setPose(pose) {
    const a = ((pose.steer ?? 0) / 100) * d.steering.maxDeg * Math.PI / 180;
    for (const s of steerGroups) s.rotation.y = a;
  }

  // Demo: drive a figure-of-eight, wheels roll, front wheels steer
  let t = 0, running = false;
  const R8 = Math.max(400, d.wheelbase * 3);
  const speed = 300; // mm/s, calm demo speed
  const posAt = (tt) => { const w = speed / R8, a = w * tt; return new THREE.Vector3(R8 * Math.sin(a), 0, R8 * Math.sin(a) * Math.cos(a)); };
  const tmp = new THREE.Vector3();
  return {
    root: B.root, meshes: B.meshes, massPoints: B.massPoints, setPose, setExplode: B.setExplode,
    baseRadius: Math.min(d.track, d.wheelbase) / 2, envelope: null,
    startDemo() { running = true; t = 0; },
    stopDemo() { running = false; body.position.set(0, 0, 0); body.rotation.set(0, 0, 0); setPose({}); },
    tickDemo(dt) {
      if (!running) return null;
      t += dt;
      const p = posAt(t), q = posAt(t + 0.05);
      body.position.copy(p);
      tmp.subVectors(q, p);
      const heading = Math.atan2(-tmp.z, tmp.x);
      const prevHeading = body.rotation.y;
      body.rotation.y = heading;
      for (const w of wheels) w.rotation.z -= (speed * dt) / r;
      if (steerGroups.length) {
        let turn = heading - prevHeading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        setPose({ steer: Math.max(-100, Math.min(100, (turn / dt) * 120)) });
      }
      payload?.step(dt);
      return null;
    },
  };
}
