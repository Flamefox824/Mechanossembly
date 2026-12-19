// Robotic arm template: everything the page shell needs, behind one interface.
export { defaultDesign, normalizeDesign, jointList, homePose, defaultSegment, newId } from './design.js';
export { analyze } from './analyze.js';
// The 3D model loads separately, so the rest of the page works even if three.js or WebGL is unavailable.
export const loadModel = () => import('./model3d.js').then((m) => m.buildArmModel);
export { assemblySteps } from './assembly.js';
export { wiring } from './wiring.js';
export { generateCode, namedPoses, CONTROL_MODES } from './codegen.js';
export { renderForm, renderCodeOptions } from './form.js';
import { jointList as _jl } from './design.js';
export const views = ['demo', 'explode', 'stress', 'reach', 'com'];
export const controls = (d) => _jl(d).map((j) => ({ ...j, unit: '°' }));

import { namedPoses } from './codegen.js';
import { pinMap } from './wiring.js';

// Pick-and-place loop for the "How it works" animation: [pose object, seconds to get there]
export function demoPoses(d) {
  const pins = pinMap(d);
  const P = Object.fromEntries(namedPoses(d, pins).map((p) => [p.name, Object.fromEntries(pins.map((j, i) => [j.key, p.angles[i]]))]));
  const swing = (pose, base) => ({ ...pose, base: Math.min(d.base.max, Math.max(d.base.min, base)) });
  return [
    [P.home, 1.2],
    [swing(P.reach, 60), 1.4],
    [swing(P.grab, 60), 0.6],
    [swing({ ...P.grab, seg0: Math.min(d.segments[0].max, (P.grab.seg0 ?? 45) + 35) }, 60), 0.9],
    [swing({ ...P.grab, seg0: Math.min(d.segments[0].max, (P.grab.seg0 ?? 45) + 35) }, 125), 1.4],
    [swing(P.grab, 125), 0.9],
    [swing(P.reach, 125), 0.6],
    [P.home, 1.4],
  ];
}
