// Boat template: hull buoyancy, draft, stability, thrust, power, code.
import {
  MATERIALS, SERVOS, CONTROLLERS, BATTERIES, BOAT_DRIVES, effectiveMaterial,
  check, gradeUtil, fmt, deepMerge, pick, runtimeMin,
} from '../../core/index.js';
import { buildVehicleSketch, vehiclePins, VEHICLE_CONTROL_MODES } from '../../core/vehicle_sketch.js';

export { renderForm, renderCodeOptions } from './form.js';
export const loadModel = () => import('./model3d.js').then((m) => m.buildBoatModel);
export const views = ['demo', 'explode', 'stress', 'com'];
export const CONTROL_MODES = VEHICLE_CONTROL_MODES;
const CB = 0.8;    // block coefficient: how much of the hull's bounding box is filled (pointed bow)
const CWP = 0.85;  // waterplane coefficient

export function defaultDesign() {
  return {
    template: 'boat', version: 1, name: 'My RC boat',
    hull: { type: 'mono', length: 450, beam: 160, height: 90, wall: 2, spacing: 220, material: 'petg', infill: 30 },
    deck: { material: 'abs', thickness: 2, infill: 30 },
    drive: { unit: 'b380', count: 1, reversible: true },
    rudderServo: 'mg90s',
    battery: 'li2s', controller: 'esp32',
    payload: 300, payloadHeight: 40,
    code: { control: 'wifi', failsafe: true, ramp: true },
    custom: { density: 1.2, strength: 40, E: 2.5 },
  };
}

export function normalizeDesign(d) {
  const o = deepMerge(defaultDesign(), d?.template === 'boat' ? d : {});
  if (!['mono', 'cat'].includes(o.hull.type)) o.hull.type = 'mono';
  o.hull.material = pick(o.hull.material, MATERIALS, 'petg');
  o.deck.material = pick(o.deck.material, MATERIALS, 'plywood');
  o.drive.unit = pick(o.drive.unit, BOAT_DRIVES, 'b380');
  o.drive.count = o.drive.count === 2 ? 2 : 1;
  o.rudderServo = pick(o.rudderServo, SERVOS, 'mg90s');
  o.battery = pick(o.battery, BATTERIES, 'li2s');
  o.controller = pick(o.controller, CONTROLLERS, 'esp32');
  if (!VEHICLE_CONTROL_MODES[o.code.control]) o.code.control = 'serial';
  return o;
}

export const controls = (d) => (d.drive.count === 1 ? [{ key: 'rudder', name: 'Rudder', min: -100, max: 100, home: 0, unit: '%' }] : []);
export const homePose = (d) => Object.fromEntries(controls(d).map((c) => [c.key, c.home]));

// Geometry used by both physics and 3D. y = 0 is the keel (hull bottom).
export function hullGeom(d) {
  const h = d.hull;
  const cat = h.type === 'cat';
  const w = cat ? Math.min(h.beam, h.spacing * 0.8) * 0.5 : h.beam; // pontoon width for a catamaran
  const width = cat ? h.spacing + w : h.beam;                        // overall width
  const hulls = cat ? [h.spacing / 2, -h.spacing / 2] : [0];
  return { cat, w, width, hulls, L: h.length, H: h.height };
}

export function analyze(d) {
  const mat = (p) => effectiveMaterial(p, d.custom);
  const g = hullGeom(d);
  const h = d.hull;
  const hm = mat(h), dm = mat(d.deck);
  const solid = MATERIALS[h.material].density < 0.2; // foam: carve a solid block
  const unit = BOAT_DRIVES[d.drive.unit];
  const bat = BATTERIES[d.battery];
  const ctrl = CONTROLLERS[d.controller];
  const checks = [];
  const partStatus = {};
  const mark = (id, s) => { const o = { fail: 0, warn: 1, pass: 2 }; if (!partStatus[id] || o[s] < o[partStatus[id]]) partStatus[id] = s; };

  // ---- masses (y up from keel) ----
  const items = [];
  const add = (id, name, mass, y, x = 0) => items.push({ id, name, mass, y, x });
  const shellArea = g.L * g.w * CB + 2 * g.L * g.H * 0.95 + g.w * g.H;  // bottom, sides, transom
  const oneHull = solid ? g.L * g.w * g.H * CB * hm.density / 1000 : shellArea * h.wall * hm.density / 1000;
  g.hulls.forEach((_, i) => add('hull-' + i, g.cat ? 'Pontoon' : 'Hull', oneHull, solid ? g.H / 2 : g.H * 0.4));
  const deckArea = g.cat ? g.L * 0.8 * g.width : g.L * g.w * CB;
  add('deck', 'Deck', deckArea * d.deck.thickness * dm.density / 1000, g.H + d.deck.thickness / 2);
  const airDrive = unit.kind === 'air';
  for (let i = 0; i < d.drive.count; i++) add('drive-' + i, unit.name, unit.mass + 25, airDrive ? g.H + 90 : g.H * 0.3, -g.L * 0.38);
  if (d.drive.count === 1) add('rudder', 'Rudder + servo', SERVOS[d.rudderServo].mass + 12, g.H * 0.6, -g.L * 0.47);
  add('battery', bat.name, bat.mass, solid || g.cat ? g.H + 15 : g.H * 0.35, -g.L * 0.05);
  add('controller', ctrl.name + ' + ESC', ctrl.mass + 30, g.H + 15, g.L * 0.1);
  add('wires', 'Wires, seals, screws', 30, g.H * 0.6);
  if (d.payload > 0) add('payload', 'Payload', d.payload, g.H + d.deck.thickness + d.payloadHeight, g.L * 0.05);
  const mass = items.reduce((a, i) => a + i.mass, 0);

  // ---- buoyancy ----
  const wpArea = g.hulls.length * g.L * g.w * CB;                      // mm² (as block)
  const draft = mass * 1000 / wpArea;                                   // mm (fresh water, 1 g/cm³)
  const freeboard = g.H - draft;
  const fr = freeboard / g.H;
  const floatSt = draft >= g.H ? 'fail' : fr >= 0.4 ? 'pass' : fr >= 0.2 ? 'warn' : 'fail';
  g.hulls.forEach((_, i) => mark('hull-' + i, floatSt));
  const maxPayload = Math.max(0, (0.6 * g.H) * wpArea / 1000 - (mass - d.payload));
  checks.push(check('float', 'Floats with enough freeboard', floatSt, draft >= g.H ? 'Sinks' : `${Math.round(fr * 100)}% dry`,
    draft >= g.H ? `It weighs ${fmt.g(mass)} but the hull can only displace ${fmt.g(g.H * wpArea / 1000)} of water before going under.` :
      `It sits ${Math.round(draft)} mm deep in a ${g.H} mm hull, leaving ${Math.round(freeboard)} mm above the waterline. Keep at least 40% dry so waves don't come over the side.`,
    floatSt === 'pass' ? `Payload limit before freeboard drops under 40%: about ${fmt.g(maxPayload)}.` : `Make the hull deeper, wider or longer, use lighter parts, or carry less (max about ${fmt.g(maxPayload)} payload).`,
    g.hulls.map((_, i) => 'hull-' + i)));

  // ---- stability (metacentric height) ----
  const dEff = Math.min(draft, g.H);
  const V = wpArea * dEff;                                              // displaced volume, mm³
  const I = g.cat ? g.hulls.length * CWP * (g.L * g.w ** 3 / 12 + g.L * g.w * (h.spacing / 2) ** 2) : CWP * g.L * g.w ** 3 / 12;
  const KB = dEff / 2, BM = V > 0 ? I / V : 0;
  const KG = items.reduce((a, i) => a + i.mass * i.y, 0) / mass;
  const GM = KB + BM - KG;
  const gmRatio = GM / g.width;
  const sSt = GM <= 0 ? 'fail' : gmRatio >= 0.08 ? 'pass' : gmRatio >= 0.03 ? 'warn' : 'fail';
  checks.push(check('stability', 'Stability (won\'t capsize)', sSt, `GM ${Math.round(GM)} mm`,
    GM <= 0 ? `The center of mass (${Math.round(KG)} mm up) is above the point the hull rights itself around, so it will roll over.` :
      `Metacentric height ${Math.round(GM)} mm (${Math.round(gmRatio * 100)}% of the width). Higher means it rights itself more firmly. The payload ${d.payloadHeight} mm above the deck raises the center of mass.`,
    sSt === 'pass' ? '' : 'Widen the hull (or switch to a catamaran), lower the battery and payload, or lighten anything up high.'));

  // ---- thrust and speed ----
  const vf = Math.min(1.3, Math.max(0.4, bat.volts / unit.vNom));
  const thrust = d.drive.count * unit.thrust * vf ** 1.5;             // g
  const tw = thrust / mass;
  const tSt = tw >= 0.25 ? 'pass' : tw >= 0.1 ? 'warn' : 'fail';
  for (let i = 0; i < d.drive.count; i++) mark('drive-' + i, tSt);
  const frontal = g.hulls.length * g.w * dEff * 1e-6;                   // m²
  const vDrag = Math.sqrt(2 * thrust * 9.81e-3 / (1000 * 0.6 * Math.max(frontal, 1e-5)));
  const vHull = 1.25 * Math.sqrt(g.L / 1000) * (g.cat ? 1.6 : 1.1);
  const speed = Math.min(vDrag, vHull);
  checks.push(check('thrust', 'Thrust for its weight', tSt, `${fmt.pct(tw)} of weight`,
    `${fmt.g(thrust)} of thrust pushing ${fmt.g(mass)}. Around 25% feels lively; under 10% it struggles against wind and current.`,
    tSt === 'pass' ? '' : 'Use a stronger drive, two motors, or a lighter boat.', [...Array(d.drive.count)].map((_, i) => 'drive-' + i)));
  checks.push(check('speed', 'Top speed', 'info', `~${(speed * 3.6).toFixed(1)} km/h`,
    `Limited by ${vDrag < vHull ? 'water drag' : 'the bow wave a displacement hull makes (hull speed)'}. A longer, slimmer hull goes faster.`));

  // ---- power ----
  const vSt = vf > 1.25 ? 'fail' : vf < 0.75 || vf > 1.1 ? 'warn' : 'pass';
  checks.push(check('voltage', 'Battery voltage', vSt, `${bat.volts} V`,
    `The ${unit.name} is rated for about ${unit.vNom} V.${vf > 1.25 ? ' This battery will overheat it.' : vf < 0.75 ? ' It will be weak at this voltage.' : ''}`,
    vSt === 'pass' ? '' : `Use a battery near ${unit.vNom} V.`));
  const maxA = d.drive.count * unit.amps * vf + 0.4;
  const bSt = maxA <= bat.maxA * 0.8 ? 'pass' : maxA <= bat.maxA ? 'warn' : 'fail';
  mark('battery', bSt);
  checks.push(check('battery-current', 'Battery current', bSt, `${fmt.a(maxA)} / ${fmt.a(bat.maxA)}`,
    `Full throttle draws about ${fmt.a(maxA)}; the battery can safely give ${fmt.a(bat.maxA)}. Each motor needs a ${unit.esc}.`, bSt === 'pass' ? '' : 'Use a battery with a higher discharge rating.', ['battery']));
  const typical = d.drive.count * unit.amps * vf * 0.45 + 0.2;
  checks.push(check('runtime', 'Runtime', 'info', `~${Math.round(runtimeMin(bat.mAh, typical))} min`, `At mixed throttle, about ${fmt.a(typical)}.`));

  // ---- water safety ----
  const wet = [['Hull', h.material], ['Deck', d.deck.material]].filter(([, m]) => !MATERIALS[m].waterSafe);
  const mdf = wet.some(([, m]) => m === 'mdf');
  const wSt = !wet.length ? 'pass' : mdf ? 'fail' : 'warn';
  checks.push(check('water', 'Materials in water', wSt, wet.length ? 'Seal it' : 'OK',
    wet.length ? `${wet.map(([p, m]) => `${p} (${MATERIALS[m].name})`).join(', ')} soaks up water.${mdf ? ' MDF swells and falls apart even when painted.' : ''}` : 'The hull and deck materials handle water.',
    wet.length ? 'Coat wood in epoxy or marine varnish inside and out, or choose PETG, ABS, fiberglass, HDPE or foam.' : 'Seal every hole where shafts and wires pass through.'));
  if (!g.cat && MATERIALS[h.material].printed) checks.push(check('printed-hull', 'Printed hull', 'info', 'Seal seams', '3D prints can leak between layers. Print with 3+ walls and coat the inside with epoxy or spray sealant.'));

  // ---- controller ----
  const cIssues = [];
  let cSt = 'pass';
  if (d.code.control === 'wifi' && !ctrl.wifi) { cSt = 'fail'; cIssues.push(`${ctrl.name} has no Wi-Fi. Choose the ESP32.`); }
  if (d.code.control === 'wifi') cIssues.push('Wi-Fi range over water is roughly 30–60 m. Stay close and use the failsafe.');
  cIssues.push('Keep electronics in a sealed box with a lid gasket, high in the hull.');
  checks.push(check('controller', 'Controller and range', cSt, cSt === 'pass' ? 'OK' : 'Problem', cIssues.join(' ')));
  checks.push(check('estimates', 'About these numbers', 'info', 'Estimates', 'Hull shapes are simplified to boxes with a pointed bow; real hulls vary. Test float it in a bathtub before the lake.'));

  const parts = [
    ...g.hulls.map((_, i) => ({ id: 'hull-' + i, group: 'Hull', name: g.cat ? `Pontoon ${i + 1}` : 'Hull', spec: `${g.L} × ${Math.round(g.w)} × ${g.H} mm${solid ? ', solid' : `, ${h.wall} mm wall`}`, material: h.material, infill: h.infill, qty: 1, mass: oneHull })),
    { id: 'deck', group: 'Hull', name: 'Deck', spec: `${d.deck.thickness} mm`, material: d.deck.material, infill: d.deck.infill, qty: 1, mass: items.find((i) => i.id === 'deck').mass },
    { id: 'drive', group: 'Drive', name: unit.name, spec: `${unit.vNom} V, ~${unit.thrust} g thrust`, qty: d.drive.count, mass: unit.mass },
    { id: 'esc', group: 'Drive', name: unit.esc + (d.drive.reversible && unit.kind !== 'air' ? ' (reversible)' : ''), spec: '', qty: d.drive.count, mass: 25 },
    ...(unit.kind === 'water' ? [{ id: 'shaft', group: 'Drive', name: 'Prop shaft, stuffing tube, coupling', spec: 'grease-filled tube keeps water out', qty: d.drive.count, mass: 0, note: 'in drive mass' }] : []),
    ...(d.drive.count === 1 ? [{ id: 'rudder', group: 'Drive', name: SERVOS[d.rudderServo].name + ' + rudder', spec: '', qty: 1, mass: SERVOS[d.rudderServo].mass + 12 }] : []),
    { id: 'battery', group: 'Electronics', name: bat.name, spec: bat.chem, qty: 1, mass: bat.mass },
    { id: 'controller', group: 'Electronics', name: ctrl.name, spec: 'in a sealed box', qty: 1, mass: ctrl.mass },
    { id: 'box', group: 'Electronics', name: 'Waterproof electronics box', spec: 'with gasket lid', qty: 1, mass: 0, note: 'in controller mass' },
    { id: 'wires', group: 'Electronics', name: 'Wires, seals, screws', spec: '', qty: 1, mass: 30 },
  ];
  const massById = Object.fromEntries(items.map((i) => [i.id, i.mass]));
  const worst = checks.some((x) => x.status === 'fail') ? 'fail' : checks.some((x) => x.status === 'warn') ? 'warn' : 'pass';
  return {
    checks, partStatus, parts, massById, worst, live: {},
    physics: { draft, GM, KG, speed, thrust, mass, width: g.width },
    summary: { totalMass: mass - d.payload, tiles: [
      ['Total mass', fmt.g(mass), d.payload ? `incl. ${fmt.g(d.payload)} payload` : 'no payload'],
      ['Draft', draft >= g.H ? 'Sinks' : `${Math.round(draft)} mm`, `of ${g.H} mm hull`],
      ['Top speed', `~${(speed * 3.6).toFixed(1)} km/h`, `${fmt.g(thrust)} thrust`],
      ['Max payload', fmt.g(maxPayload), 'keeping 40% freeboard'],
    ] },
  };
}

export function assemblySteps(d) {
  const g = hullGeom(d);
  const hmat = MATERIALS[d.hull.material];
  const unit = BOAT_DRIVES[d.drive.unit];
  let n = 1;
  const s = [
    { n: n++, title: g.cat ? 'Make the two pontoons' : 'Make the hull', text: `${hmat.printed ? `3D print in ${hmat.name.split(' ')[0]} (3+ walls)` : hmat.density < 0.2 ? 'Carve from foam blocks and glue' : `Build from ${hmat.name}`}: ${g.L} mm long, ${Math.round(g.w)} mm wide, ${g.H} mm deep, with a pointed bow.`, tip: 'Seal it, then float it empty in a bathtub to check for leaks before adding anything.' },
    { n: n++, title: unit.kind === 'air' ? 'Mount the air propeller' : 'Fit the motor and prop shaft', text: unit.kind === 'air' ? `Mount the ${unit.name} on a stand at the stern, prop facing backwards, with a guard around it.` : `Install the stuffing tube through the bottom near the stern, seal it with epoxy, then mount the motor inside and couple it to the shaft.`, tip: unit.kind === 'air' ? 'Never run the prop without the guard.' : 'Fill the stuffing tube with marine grease so water can\'t creep in.' },
  ];
  if (d.drive.count === 1) s.push({ n: n++, title: 'Add the rudder', text: `Fit the rudder behind the prop and link it to the ${SERVOS[d.rudderServo].name}. Center both at 90° first.`, tip: '' });
  s.push({ n: n++, title: 'Install the battery and electronics', text: `Put the battery low in the middle for stability. Mount the ${CONTROLLERS[d.controller].name} and ESC in a sealed box with a gasket lid, high up.`, tip: 'Use Velcro and a strap: if the battery slides, the boat lists.' });
  s.push({ n: n++, title: 'Fit the deck', text: g.cat ? 'Bolt the deck across both pontoons so they stay parallel.' : 'Seal the deck on with a removable hatch over the battery.', tip: '' });
  s.push({ n: n++, title: 'Wire, seal and test', text: 'Follow the Wiring tab, then test the motor and rudder on land, with the prop out of reach.', tip: 'First run: shallow water, calm day, and a way to retrieve it (a fishing line or a friend with waders).' });
  return s;
}

export function stepOf(d, id) {
  const one = d.drive.count === 1;
  const key = id.replace(/-\d+$/, '');
  if (key === 'hull') return 1;
  if (key === 'drive') return 2;
  if (key === 'rudder') return 3;
  if (['battery', 'controller', 'wires'].includes(key)) return one ? 4 : 3;
  if (key === 'deck') return one ? 5 : 4;
  return one ? 6 : 5;
}

export function sketchOpts(d) {
  const unit = BOAT_DRIVES[d.drive.unit];
  return {
    title: d.name, controller: d.controller, mode: d.code.control, device: 'RoboBoat',
    drive: { kind: 'esc', layout: d.drive.count === 2 ? 'twin' : 'rudder', reversible: d.drive.reversible && unit.kind !== 'air' },
    steerServo: d.drive.count === 1, maxSteerDeg: 35,
    features: { failsafe: d.code.failsafe, ramp: d.code.ramp, obstacle: false },
    safety: ['    - Test on land with the prop clear of hands, then in shallow water.', '    - Remove the propeller when testing on the bench.'],
  };
}
export const generateCode = (d) => buildVehicleSketch(sketchOpts(d));

export function wiring(d) {
  const ctrl = CONTROLLERS[d.controller];
  const unit = BOAT_DRIVES[d.drive.unit];
  const bat = BATTERIES[d.battery];
  const P = vehiclePins(sketchOpts(d));
  const nm = (p) => (ctrl.board === 'avr' ? 'D' + p : 'GPIO ' + p);
  const rows = [
    { from: `${bat.name}`, to: `${unit.esc} battery leads${d.drive.count === 2 ? ' (both ESCs in parallel)' : ''}`, wire: 'Thick silicone wire, 16–18 AWG', note: 'Add a switch or a removable link' },
    { from: 'ESC motor wires', to: unit.name, wire: '', note: 'If it spins the wrong way, swap two wires (brushless) or both (brushed)' },
    { from: 'ESC BEC 5V / GND (red / brown)', to: `${ctrl.name} 5V (VIN) / GND`, wire: 'Servo lead', note: 'Most ESCs have a built-in 5 V supply (BEC). If not, add a 5 V regulator' },
    { from: nm(P.ESC_A), to: 'ESC 1 signal (white/yellow)', wire: 'Servo lead', note: '' },
  ];
  if (P.ESC_B != null) rows.push({ from: nm(P.ESC_B), to: 'ESC 2 signal', wire: 'Servo lead', note: 'Left ESC on 1, right ESC on 2' });
  if (P.STEER != null) rows.push({ from: nm(P.STEER), to: 'Rudder servo signal (power from the BEC)', wire: 'Servo lead', note: '' });
  return { rows, warnings: ['Never run the motor out of water with a water prop for more than a few seconds: it overheats without the load.', 'Keep the battery and electronics in sealed boxes.', ...(bat.chem === 'LiPo' ? ['A wet LiPo is dangerous: if the boat swamps, remove and isolate the battery outdoors.'] : [])] };
}
