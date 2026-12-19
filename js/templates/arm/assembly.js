// Robotic arm: step-by-step assembly instructions, keyed to the 3D model's step numbers.
import { MATERIALS, SERVOS, CONTROLLERS, GRIPPERS } from '../../core/index.js';
import { assemblyStepIndex } from './design.js';

const makeVerb = (matId, infill) => {
  const m = MATERIALS[matId];
  if (m.printed) return `3D print in ${m.name.split(' ')[0]} at ${infill}% infill`;
  if (m.metal) return `Cut from ${m.name}, deburr the edges`;
  if (matId === 'acrylic') return 'Laser cut from acrylic';
  if (matId === 'plywood' || matId === 'mdf') return `Cut from ${m.name} (laser, scroll saw or CNC)`;
  if (matId === 'carbon') return 'Cut from carbon fiber plate or tube (wear a mask; the dust is harmful)';
  return `Make from ${m.name}`;
};

export function assemblySteps(d) {
  const s = assemblyStepIndex(d);
  const steps = [];
  const bsv = SERVOS[d.base.servo];

  steps.push({ n: s.base, title: 'Make the base plate',
    text: `${makeVerb(d.base.material, d.base.infill)}: a ${d.base.diameter} mm disc, ${d.base.thickness} mm thick. Mark the center and cut a pocket for the base servo's body.`,
    tip: d.base.clamped ? 'Drill two holes near the edge so you can clamp or screw it to the table.' : 'Add rubber feet so it doesn\'t slide.' });

  steps.push({ n: s.baseServo, title: 'Mount the base servo',
    text: `Screw the ${bsv.name} into the pocket with its shaft pointing up, in the center of the plate.${d.base.bearing ? ' Fit the lazy-susan bearing around it so the bearing, not the servo shaft, carries the arm.' : ''}`,
    tip: 'Before fitting any horn, power the servo once and send it to 90° so every joint starts centered.' });

  steps.push({ n: s.turntable, title: 'Fit the turntable and shoulder bracket',
    text: `Attach the turntable disc to the base servo's horn${d.base.bearing ? ' and the bearing\'s top ring' : ''}. Mount the two shoulder uprights on top, spaced to hold the shoulder servo.`,
    tip: 'Center the horn with the servo at 90° so the arm faces forward.' });

  const s0 = d.segments[0];
  steps.push({ n: s.servo0, title: `Install the ${s0.jointName.toLowerCase()} servo`,
    text: `Screw the ${SERVOS[s0.servo].name} between the uprights, shaft sideways. This servo lifts the whole arm, so use all four mounting screws.`,
    tip: 'Set it to 90° before attaching the next link: at 90° the upper arm points straight up.' });

  d.segments.forEach((seg, i) => {
    const nx = d.segments[i + 1];
    steps.push({ n: s.links[i], title: `Build the ${seg.name.toLowerCase()}`,
      text: `${makeVerb(seg.material, seg.infill)}: ${seg.length} mm between joint centers. Attach it to the ${seg.jointName.toLowerCase()} servo's horn.${nx ? ` Mount the ${SERVOS[nx.servo].name} for the ${nx.jointName.toLowerCase()} at the far end.` : ''}`,
      tip: i === 0 ? 'Print or cut links lying flat so the strong direction runs along the length.' : 'Center each new servo at 90° before fitting the next link, so the arm is straight at 90°.' });
  });

  if (d.wristRoll.enabled) {
    steps.push({ n: s.roll, title: 'Add the wrist roll',
      text: `Mount the ${SERVOS[d.wristRoll.servo].name} at the end of the last link, shaft pointing forward, so it can twist the gripper.`, tip: '' });
  }
  if (s.gripper) {
    const g = GRIPPERS[d.gripper.type];
    steps.push({ n: s.gripper, title: d.gripper.type !== 'none' ? `Assemble the ${g.name.toLowerCase()}` : 'Attach your tool',
      text: d.gripper.type !== 'none' ? `${makeVerb(d.gripper.material, d.gripper.infill)}. Fit the ${SERVOS[d.gripper.servo].name}, set it to the open angle (${d.gripper.min}°), then attach the fingers open.` : 'Attach your end tool to the last link.',
      tip: 'Stick rubber pads on the finger tips. They roughly double the grip.' });
  }
  steps.push({ n: s.electronics, title: 'Wire up the electronics',
    text: `Mount the ${CONTROLLERS[d.electronics.controller].name}${d.electronics.driver === 'pca9685' ? ' and the PCA9685 driver' : ''} ${s.electronics && d.base.diameter >= 130 ? 'at the back of the base plate' : 'next to the base'}. Follow the Wiring tab, then route servo leads along the links with cable ties, leaving slack at every joint.`,
    tip: 'Upload the code, then test with servo power on and nothing in the gripper.' });
  return steps;
}
