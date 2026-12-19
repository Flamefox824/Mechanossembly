// Catalog of off-the-shelf parts. These are generic, representative specs for common
// hobby parts. Real parts vary by manufacturer, so the site labels every result as an estimate.

// Servos: torque in kg·cm at given supply voltages (interpolated), stall current in amps,
// body size in mm (length x width x height, without mounting tabs), mass in grams.
export const SERVOS = {
  sg90:   { name: 'SG90 micro servo',        torque: [[4.8, 1.8], [6.0, 2.2]],  stallA: 0.65, vmin: 4.8, vmax: 6.0, mass: 9,  size: [23, 12.5, 22.5], cls: 'micro' },
  mg90s:  { name: 'MG90S micro (metal gear)', torque: [[4.8, 2.0], [6.0, 2.2]],  stallA: 0.70, vmin: 4.8, vmax: 6.0, mass: 14, size: [23, 12.5, 22.5], cls: 'micro' },
  mg996r: { name: 'MG996R standard',          torque: [[4.8, 9.4], [6.0, 11.0]], stallA: 2.50, vmin: 4.8, vmax: 7.2, mass: 55, size: [40.5, 20, 38],   cls: 'standard' },
  ds3218: { name: 'DS3218 20 kg digital',     torque: [[5.0, 18], [6.8, 21.5]],  stallA: 2.20, vmin: 4.8, vmax: 6.8, mass: 60, size: [40, 20, 40.5],   cls: 'standard' },
  ds3235: { name: 'DS3235 35 kg digital',     torque: [[5.0, 30], [6.8, 35]],    stallA: 3.00, vmin: 4.8, vmax: 6.8, mass: 68, size: [40, 20, 40.5],   cls: 'standard' },
};

export function servoTorque(servoId, volts) {
  const s = SERVOS[servoId];
  const pts = s.torque;
  if (volts <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (volts <= pts[i][0]) {
      const [v0, t0] = pts[i - 1], [v1, t1] = pts[i];
      return t0 + (t1 - t0) * (volts - v0) / (v1 - v0);
    }
  }
  return pts[pts.length - 1][1];
}

export const CONTROLLERS = {
  uno:   { name: 'Arduino Uno',       mass: 25, wifi: false, bt: false, logic: 5,   board: 'avr',   directPins: [3, 5, 6, 9, 10, 11], analogPins: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'], sda: 'A4', scl: 'A5', size: [68.6, 53.4, 12] },
  nano:  { name: 'Arduino Nano',      mass: 7,  wifi: false, bt: false, logic: 5,   board: 'avr',   directPins: [3, 5, 6, 9, 10, 11], analogPins: ['A0', 'A1', 'A2', 'A3', 'A6', 'A7'], sda: 'A4', scl: 'A5', size: [45, 18, 8] },
  esp32: { name: 'ESP32 DevKit V1',   mass: 10, wifi: true,  bt: true,  logic: 3.3, board: 'esp32', directPins: [13, 14, 27, 26, 25, 23, 19, 18], analogPins: ['34', '35', '32', '33', '36', '39'], sda: '21', scl: '22', size: [55, 28, 10] },
};

export const DRIVERS = {
  direct: { name: 'Direct to controller pins', mass: 0 },
  pca9685: { name: 'PCA9685 16-channel servo driver', mass: 9, channels: 16 },
};

// Power: volts, continuous amps, carried = sits on the robot and adds mass
export const POWER = {
  usb:    { name: 'Arduino 5V pin (USB power)', volts: 5.0, amps: 0.5, mass: 0,   carried: false },
  a5v3:   { name: '5V 3A wall adapter',        volts: 5.0, amps: 3,   mass: 0,   carried: false },
  a6v5:   { name: '6V 5A wall adapter',        volts: 6.0, amps: 5,   mass: 0,   carried: false },
  a6v10:  { name: '6V 10A bench supply',       volts: 6.0, amps: 10,  mass: 0,   carried: false },
  aa4:    { name: '4x AA battery pack (6V)',   volts: 6.0, amps: 2,   mass: 110, carried: true, battery: true },
  lipo2s: { name: '2S LiPo + 6V 5A UBEC',      volts: 6.0, amps: 5,   mass: 120, carried: true, battery: true, lipo: true },
};

export const GRIPPERS = {
  none: { name: 'No gripper', mass: 0, length: 0 },
  claw: { name: 'Two-finger claw', volumeCm3: 14, length: 70, opening: 50 },
  parallel: { name: 'Parallel gripper', volumeCm3: 20, length: 75, opening: 40 },
};

export const BT_MODULE = { name: 'HC-05 Bluetooth module', mass: 3 };
export const JOINT_HARDWARE_G = 6; // horn, screws, bearing/bracket bits per joint
export const G = 9.80665;
export const KGCM_PER_NM = 1 / 0.0980665;

// ---------------- Vehicles: brushed gear motors, drivers, batteries ----------------
// rpm and stall torque are at vNom and scale roughly linearly with voltage.
export const DC_MOTORS = {
  n20:    { name: 'N20 micro gear motor 1:100',  vNom: 6,  vMax: 9,  rpm: 300, stallKgcm: 1.5, stallA: 0.75, freeA: 0.06, mass: 10,  size: [24, 12, 10] },
  tt:     { name: 'TT yellow gear motor 1:48',    vNom: 6,  vMax: 7.5, rpm: 200, stallKgcm: 0.8, stallA: 1.2,  freeA: 0.15, mass: 30,  size: [64, 22, 19] },
  ga25:   { name: '25GA-370 gear motor 1:34',     vNom: 12, vMax: 13, rpm: 280, stallKgcm: 4.5, stallA: 2.5,  freeA: 0.12, mass: 95,  size: [62, 25, 25] },
  jgb37:  { name: 'JGB37-520 gear motor 1:30',    vNom: 12, vMax: 13, rpm: 333, stallKgcm: 10,  stallA: 3.5,  freeA: 0.15, mass: 165, size: [70, 37, 37] },
};
export function dcMotorAt(id, volts) {
  const m = DC_MOTORS[id], k = Math.max(0, volts) / m.vNom;
  return { rpm: m.rpm * k, stallKgcm: m.stallKgcm * k, stallA: m.stallA * k, freeA: m.freeA };
}

// drop: volts lost inside the driver (old L298N loses about 2 V)
export const MOTOR_DRIVERS = {
  drv8833: { name: 'DRV8833 dual driver',   vmin: 2.7, vmax: 10.8, ampsPerChannel: 1.5, channels: 2, drop: 0.3, mass: 2,  pins: 'drv' },
  tb6612:  { name: 'TB6612FNG dual driver', vmin: 4.5, vmax: 13.5, ampsPerChannel: 1.2, channels: 2, drop: 0.5, mass: 3,  pins: 'tb' },
  l298n:   { name: 'L298N dual driver',     vmin: 5,   vmax: 35,   ampsPerChannel: 2,   channels: 2, drop: 2.0, mass: 30, pins: 'l298' },
  bts7960: { name: 'BTS7960 43 A driver (×2)', vmin: 6, vmax: 27,  ampsPerChannel: 30,  channels: 2, drop: 0.2, mass: 132, pins: 'bts' },
};

// maxA: safe continuous discharge
export const BATTERIES = {
  aa4:     { name: '4× AA NiMH (4.8 V, 2000 mAh)',      volts: 4.8,  mAh: 2000, maxA: 4,   mass: 110, chem: 'NiMH' },
  li18650: { name: '2S 18650 Li-ion (7.4 V, 3000 mAh)', volts: 7.4,  mAh: 3000, maxA: 10,  mass: 100, chem: 'Li-ion' },
  li18650_3s: { name: '3S 18650 Li-ion (11.1 V, 3000 mAh)', volts: 11.1, mAh: 3000, maxA: 10, mass: 145, chem: 'Li-ion' },
  li2s:    { name: '2S LiPo (7.4 V, 2200 mAh, 25C)',    volts: 7.4,  mAh: 2200, maxA: 55,  mass: 120, chem: 'LiPo' },
  li3s:    { name: '3S LiPo (11.1 V, 2200 mAh, 25C)',   volts: 11.1, mAh: 2200, maxA: 55,  mass: 180, chem: 'LiPo' },
  li3s5k:  { name: '3S LiPo (11.1 V, 5000 mAh, 30C)',   volts: 11.1, mAh: 5000, maxA: 150, mass: 390, chem: 'LiPo' },
  li1s:    { name: '1S LiPo (3.7 V, 650 mAh, 45C)',     volts: 3.7,  mAh: 650,  maxA: 29,  mass: 18,  chem: 'LiPo' },
  li4s1300:{ name: '4S LiPo (14.8 V, 1300 mAh, 100C)',  volts: 14.8, mAh: 1300, maxA: 130, mass: 160, chem: 'LiPo' },
  li4s1500:{ name: '4S LiPo (14.8 V, 1500 mAh, 100C)',  volts: 14.8, mAh: 1500, maxA: 150, mass: 185, chem: 'LiPo' },
  li4s3000:{ name: '4S LiPo (14.8 V, 3000 mAh, 50C)',   volts: 14.8, mAh: 3000, maxA: 150, mass: 330, chem: 'LiPo' },
  li6s1300:{ name: '6S LiPo (22.2 V, 1300 mAh, 100C)',  volts: 22.2, mAh: 1300, maxA: 130, mass: 230, chem: 'LiPo' },
};

// ---------------- Drones: brushless motor + prop combos ----------------
// thrust (g) and current (A) per motor at full throttle on the rated cell count
export const DRONE_POWER = {
  w1103:  { name: '1103 10000KV + 40 mm props (1S whoop)', cells: 1, propIn: 1.6, thrust: 55,   amps: 4,  motorMass: 4,  wheelbaseHint: 75 },
  t1404:  { name: '1404 3800KV + 3" props (4S)',           cells: 4, propIn: 3,   thrust: 330,  amps: 11, motorMass: 9,  wheelbaseHint: 140 },
  f2306:  { name: '2306 2400KV + 5" props (4S)',           cells: 4, propIn: 5,   thrust: 1150, amps: 35, motorMass: 31, wheelbaseHint: 220 },
  f2207:  { name: '2207 1950KV + 5" props (6S)',           cells: 6, propIn: 5,   thrust: 1400, amps: 38, motorMass: 33, wheelbaseHint: 220 },
  l2806:  { name: '2806.5 1300KV + 7" props (4S)',         cells: 4, propIn: 7,   thrust: 1500, amps: 30, motorMass: 50, wheelbaseHint: 300 },
  m2212:  { name: '2212 920KV + 10" props (3S)',           cells: 3, propIn: 10,  thrust: 850,  amps: 15, motorMass: 56, wheelbaseHint: 450 },
  m2216:  { name: '2216 880KV + 10" props (4S)',           cells: 4, propIn: 10,  thrust: 1100, amps: 18, motorMass: 70, wheelbaseHint: 450 },
};
export const ESCS = {
  e12: { name: '12 A ESCs', amps: 12, mass: 6 },
  e20: { name: '20 A ESCs', amps: 20, mass: 8 },
  e35: { name: '35 A ESCs', amps: 35, mass: 10 },
  e45: { name: '45 A ESCs', amps: 45, mass: 12 },
  e60: { name: '60 A ESCs', amps: 60, mass: 15 },
};
export const FLIGHT_CONTROLLERS = {
  f411aio: { name: 'F411 AIO board (Betaflight)', mass: 6,  firmware: 'Betaflight' },
  f405:    { name: 'F405 flight controller (Betaflight)', mass: 10, firmware: 'Betaflight' },
  pixhawk: { name: 'Pixhawk 2.4.8 + GPS (ArduPilot)', mass: 75, firmware: 'ArduPilot' },
};

// ---------------- Boats: propulsion units ----------------
export const BOAT_DRIVES = {
  b280:  { name: 'Brushed 280 + 30 mm water prop', vNom: 7.4, thrust: 250,  amps: 4,  mass: 45,  kind: 'water', esc: 'Brushed ESC 10 A' },
  b380:  { name: 'Brushed 380 + 35 mm water prop', vNom: 7.4, thrust: 450,  amps: 7,  mass: 70,  kind: 'water', esc: 'Brushed ESC 20 A' },
  b540:  { name: 'Brushed 540 + 40 mm water prop', vNom: 7.4, thrust: 800,  amps: 15, mass: 160, kind: 'water', esc: 'Brushed ESC 30 A' },
  bl2840:{ name: 'Brushless 2840 + 40 mm water prop', vNom: 11.1, thrust: 1500, amps: 35, mass: 120, kind: 'water', esc: 'Water-cooled brushless ESC 50 A' },
  air2212:{ name: 'Air prop: 2212 + 8" prop (airboat)', vNom: 11.1, thrust: 600, amps: 12, mass: 65, kind: 'air', esc: 'Brushless ESC 20 A' },
};
