// Robotic arm: pin assignment and wiring table. pinMap is shared with the code generator.
import { CONTROLLERS, POWER, SERVOS } from '../../core/index.js';
import { jointList } from './design.js';

export function pinMap(d) {
  const ctrl = CONTROLLERS[d.electronics.controller];
  const pca = d.electronics.driver === 'pca9685';
  const joints = jointList(d);
  const freeAnalog = ctrl.analogPins.filter((p) => !(pca && (p === ctrl.sda || p === ctrl.scl)));
  return joints.map((j, i) => ({
    ...j,
    out: pca ? i : ctrl.directPins[i],          // PCA9685 channel or controller pin
    outLabel: pca ? `PCA9685 channel ${i}` : (ctrl.directPins[i] !== undefined ? `${ctrl.board === 'avr' ? 'D' : 'GPIO '}${ctrl.directPins[i]}` : 'no free pin'),
    pot: d.code.control === 'pots' ? freeAnalog[i] : undefined,
  }));
}

export function wiring(d) {
  const ctrl = CONTROLLERS[d.electronics.controller];
  const pwr = POWER[d.electronics.power];
  const pca = d.electronics.driver === 'pca9685';
  const pins = pinMap(d);
  const rows = [];
  const pinName = (p) => (ctrl.board === 'avr' ? (String(p).startsWith('A') ? p : 'D' + p) : 'GPIO ' + p);
  const logicV = ctrl.logic === 3.3 ? '3V3' : '5V';

  rows.push({ from: `${pwr.name} +`, to: pca ? 'PCA9685 V+ terminal' : 'Servo power rail (+)', wire: 'Red, 20–22 AWG', note: `${pwr.volts} V for the servos only` });
  rows.push({ from: `${pwr.name} −`, to: pca ? 'PCA9685 GND terminal' : 'Servo power rail (−)', wire: 'Black, 20–22 AWG', note: '' });
  rows.push({ from: 'Servo power rail (−)', to: `${ctrl.name} GND`, wire: 'Black', note: 'Common ground: required, or the servos twitch randomly' });
  rows.push({ from: '1000 µF capacitor', to: 'Across servo + and −', wire: '', note: 'Long leg (+) to +. Absorbs current spikes' });
  if (pca) {
    rows.push({ from: `${ctrl.name} ${logicV}`, to: 'PCA9685 VCC', wire: 'Red (thin)', note: 'Logic power for the driver chip' });
    rows.push({ from: `${ctrl.name} ${pinName(ctrl.sda)}`, to: 'PCA9685 SDA', wire: 'Blue', note: 'I²C data' });
    rows.push({ from: `${ctrl.name} ${pinName(ctrl.scl)}`, to: 'PCA9685 SCL', wire: 'Yellow', note: 'I²C clock' });
  }
  for (const p of pins) {
    rows.push({
      from: `${p.name} servo (${SERVOS[p.servo].name.split(' ')[0]})`,
      to: pca ? `PCA9685 channel ${p.out} (signal, V+, GND pins)` : `Signal → ${pinName(p.out)}, red → rail +, brown → rail −`,
      wire: 'Servo lead: orange/yellow = signal',
      note: '',
    });
  }
  if (d.code.control === 'pots') {
    pins.forEach((p) => {
      if (p.pot === undefined) return;
      rows.push({ from: `${p.name} potentiometer (10 kΩ)`, to: `Outer legs: ${logicV} and GND, middle leg → ${pinName(p.pot)}`, wire: 'Jumpers', note: '' });
    });
  }
  if (d.code.control === 'bluetooth' && !ctrl.bt) {
    rows.push({ from: 'HC-05 VCC / GND', to: `${ctrl.name} 5V / GND`, wire: 'Red / black', note: '' });
    rows.push({ from: 'HC-05 TXD', to: `${ctrl.name} D0 (RX)`, wire: 'Green', note: 'Unplug D0/D1 while uploading code' });
    rows.push({ from: `${ctrl.name} D1 (TX)`, to: 'HC-05 RXD through a 1 kΩ / 2 kΩ divider', wire: 'White', note: 'HC-05 RX is 3.3 V: the divider protects it' });
  }
  rows.push({ from: 'USB cable', to: `${ctrl.name} USB port`, wire: '', note: pwr.battery ? 'For uploading. In use, power the controller from a 5 V regulator off the battery' : 'Powers the controller and uploads code' });

  const warnings = [
    'Never power servos from the controller\'s 5V or 3V3 pin. Use the separate supply.',
    'Connect all grounds together: supply, driver and controller.',
    'Unplug servo power before changing any wiring.',
  ];
  if (pwr.lipo) warnings.push('LiPo batteries can catch fire if punctured, over-discharged or charged wrong. Use a LiPo charger and a low-voltage alarm.');
  return { rows, warnings, pins };
}
