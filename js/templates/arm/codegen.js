// Robotic arm: generates an Arduino sketch (.ino) for the chosen board, driver and controls.
import { buildServoSketch, SERVO_CONTROL_MODES } from '../../core/servo_sketch.js';
import { pinMap } from './wiring.js';

export const CONTROL_MODES = SERVO_CONTROL_MODES;

// Named poses, clamped to each joint's limits. Also used by the 3D demo animation.
export function namedPoses(d, pins) {
  const clamp = (j, a) => Math.round(Math.min(j.max, Math.max(j.min, a)));
  const make = (fn) => pins.map((j) => clamp(j, fn(j)));
  const reach = (j) => (j.kind === 'pitch' ? (j.segIndex === 0 ? 45 : 75) : j.kind === 'grip' ? j.min : j.home);
  return [
    { name: 'home', angles: make((j) => j.home) },
    { name: 'reach', angles: make(reach) },
    { name: 'grab', angles: make((j) => (j.kind === 'grip' ? j.max : reach(j))) },
    { name: 'fold', angles: make((j) => (j.kind === 'pitch' ? (j.segIndex === 0 ? 120 : j.segIndex === 1 ? 15 : 90) : j.kind === 'grip' ? j.max : j.home)) },
  ];
}

export function generateCode(d) {
  const pins = pinMap(d);
  return buildServoSketch({
    title: d.name, controller: d.electronics.controller, pca: d.electronics.driver === 'pca9685',
    mode: d.code.control, features: d.code, pins, poses: namedPoses(d, pins), device: 'RoboArm',
  });
}
