// Keyword matcher: turns a typed idea into a starter template plus a few design tweaks.
// It isn't AI, just keyword rules, so it's instant, free and predictable.
// To change how ideas are matched, edit the keyword lists below.

const TEMPLATE_WORDS = {
  arm: ['arm', 'gripper', 'claw', 'pick', 'place', 'manipulator', 'robotic arm', 'crane', 'grab', 'scara', 'sorter'],
  car: ['car', 'rover', 'buggy', 'truck', 'wheel', 'wheels', 'tank', 'vehicle', 'race', 'racer', 'line follower', 'offroad', 'off road'],
  drone: ['drone', 'quad', 'quadcopter', 'fly', 'flying', 'propeller', 'multirotor', 'aerial', 'fpv'],
  boat: ['boat', 'ship', 'water', 'float', 'hull', 'sail', 'pond', 'lake', 'catamaran', 'raft', 'pool'],
  humanoid: ['humanoid', 'biped', 'walk', 'walking', 'legs', 'person', 'android', 'bipedal', 'human', 'dance', 'dancing'],
};

export function matchIdea(text) {
  const t = ' ' + text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  const has = (w) => t.includes(' ' + w + ' ') || t.includes(' ' + w + 's ');
  let best = null, bestScore = 0;
  for (const [id, words] of Object.entries(TEMPLATE_WORDS)) {
    const score = words.reduce((a, w) => a + (has(w) ? 1 : 0), 0);
    if (score > bestScore) { best = id; bestScore = score; }
  }
  const id = best || 'arm';
  const tweaks = [];
  const notes = [];
  const tw = (note, fn) => { notes.push(note); tweaks.push(fn); };
  const wifi = has('wifi') || has('wi fi') || has('phone') || has('browser') || has('web') || has('remote') || has('remote controlled') || has('rc');
  const bt = has('bluetooth') || has('bt');

  if (id === 'arm') {
    if (bt) tw('Bluetooth control', (d) => { d.code.control = 'bluetooth'; });
    else if (has('joystick') || has('knob') || has('potentiometer') || has('manual')) tw('knob control', (d) => { d.code.control = 'pots'; });
    else if (wifi) tw('a Wi-Fi remote on an ESP32', (d) => { d.code.control = 'wifi'; d.electronics.controller = 'esp32'; });
    if (has('heavy') || has('strong') || has('lift') || has('industrial') || has('big')) {
      tw('stronger servos and aluminum links', (d) => { d.payload = 200; d.segments.forEach((s, i) => { s.servo = i < 2 ? 'ds3235' : 'ds3218'; s.material = 'aluminum'; s.section = { type: 'rtube', w: 25, h: 25, t: 1.5, d: 20 }; }); d.base.servo = 'ds3218'; d.base.clamped = true; d.electronics.power = 'a6v10'; });
    } else if (has('small') || has('mini') || has('desk') || has('tiny') || has('cheap') || has('beginner') || has('desktop')) {
      tw('a small, light build (micro servos, one standard servo at the shoulder)', (d) => { d.payload = 20; d.segments.forEach((s, i) => { s.servo = i === 0 ? 'mg996r' : 'mg90s'; s.length = [65, 60, 28][i] ?? 50; s.infill = 20; s.section = { type: 'plates', w: 22, h: 16, t: 2.5, d: 14 }; }); d.base.servo = 'mg90s'; d.base.diameter = 150; d.gripper.servo = 'sg90'; d.electronics.power = 'a6v5'; d.electronics.driver = 'pca9685'; });
    }
    if (has('6 axis') || has('6dof') || has('6 dof') || has('roll') || has('twist')) tw('a wrist roll joint', (d) => { d.wristRoll.enabled = true; });
    if (has('battery') || has('portable') || has('wireless')) tw('battery power', (d) => { d.electronics.power = 'lipo2s'; });
  }
  if (id === 'car') {
    if (bt) tw('Bluetooth control', (d) => { d.code.control = 'bluetooth'; });
    else if (wifi) tw('a Wi-Fi joystick on an ESP32', (d) => { d.code.control = 'wifi'; d.controller = 'esp32'; });
    if (has('fast') || has('race') || has('racer') || has('speed')) tw('bigger wheels and faster motors', (d) => { d.wheels.diameter = 85; d.drive.motor = 'ga25'; d.battery = 'li3s'; d.drive.driver = 'l298n'; });
    if (has('offroad') || has('off road') || has('climb') || has('rough') || has('outdoor')) tw('off-road wheels and strong motors', (d) => { d.wheels.diameter = 100; d.wheels.width = 40; d.drive.motor = 'jgb37'; d.battery = 'li3s'; d.drive.driver = 'bts7960'; d.chassis.thickness = 5; d.chassis.material = 'aluminum'; d.chassis.thickness = 3; d.slope = 20; d.track = 200; d.wheelbase = 200; d.chassis.length = 280; d.chassis.width = 160; });
    if (has('steer') || has('steering') || has('realistic')) tw('servo steering', (d) => { d.drive.layout = 'steer'; d.drive.motors = 2; });
    if (has('obstacle') || has('avoid') || has('autonomous') || has('self driving')) tw('obstacle avoiding', (d) => { d.ultrasonic = true; d.code.obstacle = true; });
  }
  if (id === 'boat') {
    if (bt) tw('Bluetooth control', (d) => { d.code.control = 'bluetooth'; });
    if (has('catamaran') || has('stable') || has('cargo') || has('carry')) tw('a stable catamaran hull', (d) => { d.hull.type = 'cat'; });
    if (has('fast') || has('speed') || has('race')) tw('a brushless drive', (d) => { d.drive.unit = 'bl2840'; d.battery = 'li3s'; d.hull.length = 600; });
    if (has('air') || has('airboat') || has('swamp')) tw('an air propeller', (d) => { d.drive.unit = 'air2212'; d.battery = 'li3s'; });
  }
  if (id === 'drone') {
    if (has('small') || has('tiny') || has('indoor') || has('whoop')) tw('a tiny indoor whoop', (d) => { d.power = 'w1103'; d.frame.wheelbase = 75; d.battery = 'li1s'; d.esc = 'e12'; d.fc = 'f411aio'; d.frame.armWidth = 5; d.frame.armThickness = 3; d.frame.material = 'abs'; d.extras.camera = false; });
    if (has('delivery') || has('drop') || has('carry') || has('payload')) tw('a payload release', (d) => { d.extras.release = true; d.payload = 200; });
    if (has('long') || has('endurance') || has('gps') || has('mapping') || has('survey')) tw('a 10-inch long-flight setup with GPS', (d) => { d.power = 'm2216'; d.frame.wheelbase = 450; d.battery = 'li4s3000'; d.esc = 'e35'; d.fc = 'pixhawk'; d.extras.gps = true; d.frame.armWidth = 16; d.frame.armThickness = 6; });
  }
  if (id === 'humanoid') {
    if (bt) tw('Bluetooth control', (d) => { d.code.control = 'bluetooth'; });
    if (has('small') || has('cheap') || has('mini')) tw('a smaller, lighter body', (d) => { Object.assign(d.size, { thigh: 45, shin: 45, footL: 70, footW: 40, hipWidth: 55, torsoH: 75, torsoW: 70, upperArm: 40, forearm: 45 }); d.frame.material = 'pla'; });
    if (has('head')) tw('a turning head', (d) => { d.head = true; d.armDOF = 2; });
  }
  return { template: id, confident: bestScore > 0, tweaks, notes };
}
