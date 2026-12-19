// Quadcopter 3D model. Demo: take off, hover, fly a loop (tilting into it),
// release the payload so it falls under gravity, then land.
import * as THREE from 'three';
import { DRONE_POWER, BATTERIES, FLIGHT_CONTROLLERS } from '../../core/index.js';
import { geometry, stepOf } from './index.js';
import { Payload } from '../../scene/physics.js';
import { matFor, plainMat, Builder } from '../../scene/kit.js';

export function buildDroneModel(d, analysis) {
  const B = new Builder(analysis, (id) => stepOf(d, id));
  const geo = geometry(d);
  const p = DRONE_POWER[d.power];
  const ph = analysis.physics;
  const legs = p.propIn >= 7 || d.payload > 0 || d.extras.release;
  const legH = legs ? Math.max(40, Math.cbrt(Math.max(d.payload, 1)) * 10 + 30) : 8;
  const craft = new THREE.Group();
  craft.position.y = legH;
  B.root.add(craft);
  const fm = matFor(d.frame.material);

  // plates and arms
  for (const [y, id] of [[0, 'plates'], [30, 'plates']]) {
    const pl = B.mesh(B.box(geo.plate, d.frame.plate, geo.plate * 0.8, fm.clone()), id, y ? 'Top plate' : 'Bottom plate', craft);
    pl.position.y = y;
    B.explode(pl, [0, y ? 70 : -20, 0]);
  }
  B.mass(craft, 'plates', 0, 15, 0);
  const props = [];
  [45, 135, 225, 315].forEach((deg, i) => {
    const a = deg * Math.PI / 180;
    const g = new THREE.Group();
    g.rotation.y = a;
    craft.add(g);
    const arm = B.mesh(B.box(geo.arm, d.frame.armThickness, d.frame.armWidth, fm.clone()), 'arm-' + i, 'Arm', g);
    arm.position.x = geo.arm / 2;
    B.mass(g, 'arm-' + i, geo.arm / 2, 0, 0);
    const motor = new THREE.Group();
    motor.position.set(geo.arm, d.frame.armThickness / 2, 0);
    g.add(motor);
    const mr = Math.max(6, p.motorMass ** 0.5 * 2.6);
    B.mesh(B.cyl(mr, mr * 1.2, plainMat('#26323f', { metalness: 0.6 })), 'motor-' + i, p.name.split(' +')[0] + ' motor', motor).position.y = mr * 0.6;
    B.mesh(B.cyl(mr * 0.85, 3, plainMat('#ff7a1a', { metalness: 0.4 })), 'motor-' + i, 'Motor bell', motor).position.y = mr * 1.25;
    const prop = new THREE.Group();
    prop.position.y = mr * 1.4 + 3;
    motor.add(prop);
    B.mesh(B.box(geo.propD, 1.5, geo.propD * 0.09, plainMat(i % 2 ? '#e5484d' : '#1f2a36')), 'prop-' + i, `${p.propIn}" propeller`, prop);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(geo.propD / 2, geo.propD / 2, 0.5, 48), new THREE.MeshBasicMaterial({ color: '#9fb6cc', transparent: true, opacity: 0, depthWrite: false }));
    prop.add(disc);
    props.push({ prop, disc, dir: i % 2 ? 1 : -1 });
    B.mass(motor, 'motor-' + i, 0, 10, 0);
    B.explode(motor, [0, 40, 0]);
  });

  // stack, battery, extras
  const esc = B.mesh(B.box(36, 6, 36, plainMat('#1b4fd1')), 'esc', 'ESC', craft);
  esc.position.y = 8;
  B.mass(craft, 'esc', 0, 8, 0);
  B.explode(esc, [0, 30, 0]);
  const fcb = B.mesh(B.box(36, 4, 36, plainMat('#111827')), 'fc', FLIGHT_CONTROLLERS[d.fc].name, craft);
  fcb.position.y = 18;
  B.mass(craft, 'fc', 0, 18, 0);
  B.explode(fcb, [0, 50, 0]);
  const bat = BATTERIES[d.battery];
  const bl = Math.max(50, Math.cbrt(bat.mass) * 15);
  const bm = B.mesh(B.box(bl, bl * 0.35, bl * 0.5, plainMat('#c8362e')), 'battery', bat.name, craft);
  bm.position.y = 32 + bl * 0.175;
  B.mass(craft, 'battery', 0, bm.position.y, 0);
  B.explode(bm, [0, 110, 0]);
  if (d.extras.camera) {
    const cam = B.mesh(B.box(20, 20, 20, plainMat('#30343b')), 'camera', 'FPV camera', craft);
    cam.position.set(geo.plate / 2 - 6, 15, 0);
    cam.rotation.z = -0.4;
    B.mass(craft, 'camera', cam.position.x, 15, 0);
  }
  if (d.extras.gps) {
    const mast = B.mesh(B.cyl(2, 60, plainMat('#9aa1a9')), 'gps', 'GPS mast', craft);
    mast.position.set(-geo.plate / 2 + 8, 60, 0);
    const gps = B.mesh(B.cyl(16, 6, plainMat('#e6e9ee')), 'gps', 'GPS module', craft);
    gps.position.set(-geo.plate / 2 + 8, 92, 0);
    B.mass(craft, 'gps', 0, 60, 0);
  }
  if (legs) {
    for (const z of [-1, 1]) {
      const leg = B.mesh(B.box(geo.plate * 0.9, 4, 4, plainMat('#26323f')), 'extras', 'Landing skid', craft);
      leg.position.set(0, -legH + 2, z * geo.plate * 0.35);
      for (const x of [-1, 1]) {
        const post = B.mesh(B.box(4, legH, 4, plainMat('#26323f')), 'extras', 'Landing leg', craft);
        post.position.set(x * geo.plate * 0.3, -legH / 2, z * geo.plate * 0.35);
      }
    }
  }
  B.mass(craft, 'extras', 0, 12, 0);
  let hook = null;
  if (d.extras.release) {
    hook = B.mesh(B.box(14, 10, 22, plainMat('#2f62c4')), 'release', 'Release servo + hook', craft);
    hook.position.y = -8;
    B.mass(craft, 'release', 0, -8, 0);
  }

  // payload hangs under the drone
  let pay = null;
  if (d.payload > 0) {
    const sz = Math.min(Math.cbrt(d.payload) * 10, legH * 1.6, geo.plate);
    const pm = B.mesh(B.box(sz, sz, sz, plainMat('#34c38f')), 'payload', `Payload (${d.payload} g)`, craft);
    pm.position.y = -sz / 2 - 6;
    B.mass(pm, 'payload', 0, 0, 0);
    pay = { mesh: pm, size: sz, home: pm.position.clone(), body: null };
  }

  const setPose = () => {};
  let t = 0, running = false, dropped = false;
  const canFly = ph.twr >= 1.05;
  const cruise = 700;
  const resetPayload = () => {
    if (!pay) return;
    craft.add(pay.mesh);
    pay.mesh.position.copy(pay.home);
    pay.mesh.rotation.set(0, 0, 0);
    pay.body = null;
    dropped = false;
  };
  const spin = (dt, thr) => {
    for (const pr of props) {
      pr.prop.rotation.y += pr.dir * dt * (8 + 70 * thr);
      pr.disc.material.opacity = thr > 0.05 ? 0.25 : 0;
    }
  };
  return {
    root: B.root, meshes: B.meshes, massPoints: B.massPoints, setPose, setExplode: B.setExplode,
    baseRadius: geo.plate * 0.4, envelope: null,
    startDemo() { running = true; t = 0; resetPayload(); },
    stopDemo() { running = false; craft.position.set(0, legH, 0); craft.rotation.set(0, 0, 0); resetPayload(); spin(0, 0); },
    tickDemo(dt) {
      if (!running) return null;
      t += dt;
      const T = 14;
      const k = t % T;
      if (k < dt) resetPayload();
      let y = legH, x = 0, z = 0, tiltX = 0, tiltZ = 0, thr = 0;
      if (!canFly) {
        // not enough thrust: spools up, wobbles, stays on the ground
        thr = Math.min(1, k / 1.5);
        tiltX = 0.03 * Math.sin(k * 20) * thr;
      } else if (k < 2) { thr = ph.hover * 1.3; y = legH + (cruise - legH) * (1 - Math.cos(Math.PI * k / 2)) / 2; }
      else if (k < 8) {
        thr = ph.hover * 1.1;
        const a = (k - 2) / 6 * Math.PI * 2, Rl = 450;
        x = Rl * Math.sin(a); z = Rl * (Math.cos(a) - 1);
        y = cruise + 40 * Math.sin(a * 2);
        tiltZ = -0.22 * Math.cos(a); tiltX = -0.22 * Math.sin(a);
      } else if (k < 10.5) {
        thr = ph.hover; y = cruise + 6 * Math.sin(k * 3);
        if (pay && !dropped && k > 8.6) {
          dropped = true;
          B.root.attach(pay.mesh);
          pay.body = new Payload(pay.mesh, { halfHeight: pay.size / 2 });
          pay.body.release(new THREE.Vector3(0, 0, 0));
        }
      } else if (k < 13) { thr = ph.hover * 0.85; y = legH + (cruise - legH) * (1 + Math.cos(Math.PI * (k - 10.5) / 2.5)) / 2; }
      else { thr = 0.1; }
      craft.position.set(x, y, z);
      craft.rotation.set(tiltX, 0, tiltZ);
      spin(dt, Math.min(1, thr));
      pay?.body?.step(dt);
      return null;
    },
  };
}
