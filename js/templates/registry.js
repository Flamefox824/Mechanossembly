// Template registry. Every template exports the same interface, so the workbench
// (viewer, panels, tabs) works for all of them:
//   defaultDesign, normalizeDesign, controls, homePose, analyze, loadModel, views,
//   assemblySteps, wiring, generateCode, renderForm, renderCodeOptions
import * as arm from './arm/index.js';
import * as car from './car/index.js';
import * as boat from './boat/index.js';
import * as drone from './drone/index.js';
import * as humanoid from './humanoid/index.js';

export const TEMPLATES = [
  { id: 'arm', name: 'Robotic arm', blurb: 'Servo arm that picks things up', module: arm },
  { id: 'car', name: 'RC car', blurb: 'Wheels, motors and steering', module: car },
  { id: 'boat', name: 'Boat', blurb: 'Hull that floats and steers', module: boat },
  { id: 'drone', name: 'Drone', blurb: 'Quadcopter that flies', module: drone },
  { id: 'humanoid', name: 'Humanoid', blurb: 'Small robot that walks', module: humanoid },
];

export const getTemplate = (id) => TEMPLATES.find((t) => t.id === id);
