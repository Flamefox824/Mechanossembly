// Boat 3D model: the hull floats at its computed draft. The demo sails a loop,
// rolls more when stability is low, and drops the cargo overboard so you can
// watch the hull rise as it gets lighter.
import * as THREE from 'three';
import { SERVOS, BATTERIES, BOAT_DRIVES, CONTROLLERS } from '../../core/index.js';
import { hullGeom, stepOf } from './index.js';
import { Payload } from '../../scene/physics.js';
import { matFor, plainMat, Builder } from '../../scene/kit.js';

function hullShape(L, w) {
  const bow = Math.min(L * 0.3, w * 1.4);
  const s = new THREE.Shape();
  s.moveTo(-L / 2, -w / 2);
  s.lineTo(L / 2 - bow, -w / 2);
  s.quadraticCurveTo(L / 2 - bow * 0.25, -w / 2, L / 2, 0);
  s.quadraticCurveTo(L / 2 - bow * 0.25, w / 2, L / 2 - bow, w / 2);
  s.lineTo(-L / 2, w / 2);
  s.closePath();
  return s;
}

export function buildBoatModel(d, analysis) {
  const B = new Builder(analysis, (id) => stepOf(d, id));
  const g = hullGeom(d);
  const ph = analysis.physics;
  const boat = new THREE.Group();   // floats: y is set from the draft
  const rollG = new THREE.Group();  // rolls and pitches with the waves
  B.root.add(boat);
  boat.add(rollG);

  // water
  const water = new THREE.Mesh(new THREE.CircleGeometry(Math.max(1600, g.L * 4), 64),
    new THREE.MeshStandardMaterial({ color: '#2f8fd0', transparent: true, opacity: 0.38, roughness: 0.15, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 1;
  water.renderOrder = 5;
  B.root.add(water);
  const lake = new THREE.Mesh(new THREE.CircleGeometry(Math.max(1600, g.L * 4), 64), new THREE.MeshStandardMaterial({ color: '#1c4f73', roughness: 1 }));
  lake.rotation.x = -Math.PI / 2;
  lake.position.y = -g.H * 2.5;
  B.root.add(lake);

  // hulls
  const hm = matFor(d.hull.material);
  g.hulls.forEach((z, i) => {
    const geo = new THREE.ExtrudeGeometry(hullShape(g.L, g.w), { depth: g.H, bevelEnabled: false, curveSegments: 12 });
    const m = B.mesh(new THREE.Mesh(geo, hm.clone()), 'hull-' + i, g.cat ? 'Pontoon' : 'Hull', rollG);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0, z);
    B.mass(rollG, 'hull-' + i, 0, g.H * 0.4, z);
    B.explode(m, [0, -40, Math.sign(z) * 30]);
  });
  const deckW = g.cat ? g.width : g.w * 0.92;
  const deck = B.mesh(B.box(g.cat ? g.L * 0.8 : g.L * 0.7, d.deck.thickness, deckW, matFor(d.deck.material)), 'deck', 'Deck', rollG);
  deck.position.set(g.cat ? 0 : -g.L * 0.08, g.H + d.deck.thickness / 2, 0);
  B.mass(rollG, 'deck', 0, deck.position.y, 0);
  B.explode(deck, [0, 80, 0]);

  // drive
  const unit = BOAT_DRIVES[d.drive.unit];
  const props = [];
  const driveZ = d.drive.count === 2 ? (g.cat ? g.hulls : [g.w * 0.25, -g.w * 0.25]) : [0];
  driveZ.forEach((z, i) => {
    const grp = new THREE.Group();
    rollG.add(grp);
    if (unit.kind === 'air') {
      grp.position.set(-g.L * 0.38, g.H + d.deck.thickness, z);
      const mast = B.mesh(B.box(8, 80, 8, plainMat('#7d848c', { metalness: 0.6 })), 'drive-' + i, 'Motor mount', grp);
      mast.position.y = 40;
      const mot = B.mesh(B.cyl(14, 26, plainMat('#c0392b', { metalness: 0.4 })), 'drive-' + i, unit.name, grp);
      mot.rotation.z = Math.PI / 2;
      mot.position.set(0, 90, 0);
      const prop = new THREE.Group();
      prop.position.set(-18, 90, 0);
      grp.add(prop);
      B.mesh(B.box(3, 200, 16, plainMat('#26323f')), 'drive-' + i, 'Propeller', prop);
      const guard = B.mesh(new THREE.Mesh(new THREE.TorusGeometry(108, 2.5, 8, 48), plainMat('#9aa1a9')), 'drive-' + i, 'Prop guard', grp);
      guard.rotation.y = Math.PI / 2;
      guard.position.set(-20, 90, 0);
      props.push({ obj: prop, axis: 'x' });
    } else {
      grp.position.set(-g.L * 0.5, -6, z);
      const shaft = B.mesh(B.cyl(2, 70, plainMat('#c9ced6', { metalness: 0.8 })), 'drive-' + i, 'Prop shaft', grp);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = 25;
      const prop = new THREE.Group();
      prop.position.set(-8, 0, 0);
      grp.add(prop);
      for (const a of [0, Math.PI]) {
        const blade = B.mesh(B.box(4, 18, 8, plainMat('#d6a43a', { metalness: 0.7 })), 'drive-' + i, 'Water propeller', prop);
        blade.position.y = Math.cos(a) * 9;
        blade.rotation.x = 0.5;
      }
      const mot = B.mesh(B.cyl(14, 38, plainMat('#a7adb5', { metalness: 0.6 })), 'drive-' + i, unit.name, rollG);
      mot.rotation.z = Math.PI / 2;
      mot.position.set(-g.L * 0.3, g.H * 0.3, z);
      props.push({ obj: prop, axis: 'x' });
    }
    B.mass(rollG, 'drive-' + i, -g.L * 0.38, unit.kind === 'air' ? g.H + 90 : g.H * 0.3, z);
    B.explode(grp, [-40, 0, 0]);
  });
  let rudder = null;
  if (d.drive.count === 1) {
    rudder = new THREE.Group();
    rudder.position.set(-g.L * 0.5 - 18, g.H * 0.3, 0);
    rollG.add(rudder);
    const blade = B.mesh(B.box(30, g.H * 0.9, 3, plainMat('#e6e9ee')), 'rudder', 'Rudder', rudder);
    blade.position.set(-12, -g.H * 0.2, 0);
    const sv = SERVOS[d.rudderServo];
    const srv = B.mesh(B.box(sv.size[0], sv.size[2], sv.size[1], plainMat('#2f62c4')), 'rudder', 'Rudder servo', rollG);
    srv.position.set(-g.L * 0.42, g.H * 0.55, 0);
    B.mass(rollG, 'rudder', -g.L * 0.47, g.H * 0.6, 0);
    B.explode(rudder, [-30, 0, 0]);
  }

  // electronics
  const bat = BATTERIES[d.battery];
  const bm = B.mesh(B.box(Math.min(g.L * 0.25, 90), 24, Math.min(g.w * 0.5, 40), plainMat(bat.chem === 'LiPo' ? '#c8362e' : '#2c62c9')), 'battery', bat.name, rollG);
  const batY = g.cat ? g.H + d.deck.thickness + 12 : g.H * 0.35;
  bm.position.set(-g.L * 0.05, batY, 0);
  B.mass(rollG, 'battery', bm.position.x, batY, 0);
  B.explode(bm, [0, 110, 0]);
  const ctrl = CONTROLLERS[d.controller];
  const cbox = B.mesh(B.box(70, 30, 50, plainMat('#f2f2ee', { transparent: true, opacity: 0.85 })), 'controller', ctrl.name + ' in a sealed box', rollG);
  cbox.position.set(g.L * 0.1, g.H + d.deck.thickness + 15, 0);
  B.mass(rollG, 'controller', cbox.position.x, cbox.position.y, 0);
  B.explode(cbox, [0, 130, 0]);
  B.mass(rollG, 'wires', 0, g.H * 0.6, 0);

  // cargo
  let payload = null, cargoHome = null;
  if (d.payload > 0) {
    const sz = Math.min(Math.cbrt(d.payload / 1.5) * 10, deckW * 0.6);
    const pm = B.mesh(B.box(sz, sz, sz, plainMat('#34c38f')), 'payload', `Payload (${d.payload} g)`, rollG);
    cargoHome = new THREE.Vector3(g.L * 0.05 - 0, g.H + d.deck.thickness + d.payloadHeight, 0);
    pm.position.copy(cargoHome);
    B.mass(pm, 'payload', 0, 0, 0);
    payload = { mesh: pm, size: sz, body: null };
  }

  // float at the computed draft
  const sinks = ph.draft >= g.H;
  const keelY = -Math.min(ph.draft, g.H + 15);
  boat.position.y = keelY;
  const capsize = ph.GM <= 0;
  if (capsize) rollG.rotation.x = 1.25;

  function setPose(pose) { if (rudder) rudder.rotation.y = -((pose.rudder ?? 0) / 100) * 0.6; }

  // demo
  let t = 0, running = false, dropped = false, targetY = keelY;
  const rollAmp = capsize ? 0 : Math.min(0.35, 0.06 * Math.max(0.5, Math.min(4, (g.width * 0.08) / Math.max(1, ph.GM))));
  const lightDraft = d.payload > 0 ? (ph.mass - d.payload) * 1000 / (g.hulls.length * g.L * g.w * 0.8) : ph.draft;
  const R = Math.max(500, g.L * 2.2);
  const speed = Math.min(400, Math.max(150, ph.speed * 1000 * 0.4));
  const resetCargo = () => {
    if (!payload) return;
    rollG.add(payload.mesh);
    payload.mesh.position.copy(cargoHome);
    payload.mesh.rotation.set(0, 0, 0);
    payload.body = null;
    dropped = false;
  };
  return {
    root: B.root, meshes: B.meshes, massPoints: B.massPoints, setPose, setExplode: B.setExplode,
    baseRadius: g.width / 2, envelope: null, waterline: true,
    startDemo() { running = true; t = 0; resetCargo(); targetY = keelY; },
    stopDemo() { running = false; boat.position.set(0, keelY, 0); boat.rotation.set(0, 0, 0); rollG.rotation.set(capsize ? 1.25 : 0, 0, 0); resetCargo(); for (const p of props) p.obj.rotation.x = 0; setPose({}); },
    tickDemo(dt) {
      if (!running) return null;
      t += dt;
      if (!sinks && !capsize) {
        const a = (speed / R) * t;
        boat.position.x = R * Math.sin(a);
        boat.position.z = R * (Math.cos(a) - 1);
        boat.rotation.y = a;
        for (const p of props) p.obj.rotation.x += dt * 40;
        setPose({ rudder: 40 });
      }
      // waves: heave, roll and pitch; less stable boats roll more
      rollG.rotation.x = (capsize ? 1.25 : 0) + rollAmp * Math.sin(t * 2.1);
      rollG.rotation.z = rollAmp * 0.4 * Math.sin(t * 1.3 + 1);
      // drop the cargo over the side halfway round; the boat rises as it gets lighter
      if (payload && !dropped && t > 5 && !sinks && !capsize) {
        dropped = true;
        B.root.attach(payload.mesh);
        payload.body = new Payload(payload.mesh, { halfHeight: payload.size / 2, groundY: -g.H * 2.5, water: { level: 1, drag: 2.5 }, density: 1.5 });
        payload.body.release(new THREE.Vector3(0, 300, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), boat.rotation.y).add(new THREE.Vector3(0, 0, 0)));
        payload.body.vel.add(new THREE.Vector3(0, 0, 350).applyAxisAngle(new THREE.Vector3(0, 1, 0), boat.rotation.y));
        targetY = -Math.min(lightDraft, g.H);
      }
      const heave = Math.sin(t * 1.7) * 3;
      boat.position.y += (targetY + heave - boat.position.y) * Math.min(1, dt * 1.5);
      payload?.body?.step(dt);
      if (t > 14) { t = 0; resetCargo(); targetY = keelY; }
      return null;
    },
  };
}
