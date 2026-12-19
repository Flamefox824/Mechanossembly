// Cross-section math for beam-like structural parts (links, rails, arms, legs).
// All dimensions in mm. Load is assumed vertical (gravity), so bending is about the
// horizontal axis; "h" is the vertical height of the section.

export const SECTIONS = {
  solid:  { name: 'Solid bar',          fields: ['w', 'h'] },
  rtube:  { name: 'Rectangular tube',   fields: ['w', 'h', 't'] },
  ctube:  { name: 'Round tube',         fields: ['d', 't'] },
  plates: { name: 'Twin side plates',   fields: ['w', 'h', 't'] }, // two plates t thick, h tall, w apart (outer)
};

export const FIELD_LABELS = { w: 'Width', h: 'Height', t: 'Wall / plate thickness', d: 'Outer diameter' };

// Returns { A: mm^2, I: mm^4, c: mm (distance to outer fibre), outerW, outerH }
export function sectionProps(sec) {
  const { type } = sec;
  if (type === 'solid') {
    const { w, h } = sec;
    return { A: w * h, I: w * h ** 3 / 12, c: h / 2, outerW: w, outerH: h };
  }
  if (type === 'rtube') {
    const { w, h } = sec;
    const t = Math.min(sec.t, w / 2 - 0.01, h / 2 - 0.01);
    const wi = w - 2 * t, hi = h - 2 * t;
    return { A: w * h - wi * hi, I: (w * h ** 3 - wi * hi ** 3) / 12, c: h / 2, outerW: w, outerH: h };
  }
  if (type === 'ctube') {
    const D = sec.d;
    const t = Math.min(sec.t, D / 2 - 0.01);
    const di = D - 2 * t;
    return { A: Math.PI / 4 * (D ** 2 - di ** 2), I: Math.PI / 64 * (D ** 4 - di ** 4), c: D / 2, outerW: D, outerH: D };
  }
  if (type === 'plates') {
    const { w, h } = sec;
    const t = Math.min(sec.t, w / 2);
    return { A: 2 * t * h, I: 2 * t * h ** 3 / 12, c: h / 2, outerW: w, outerH: h };
  }
  throw new Error('Unknown section ' + type);
}

// Mass in grams of a straight member: A (mm^2) * L (mm) = mm^3; density g/cm^3 = g / 1000 mm^3
export function memberMass(sec, lengthMm, density) {
  return sectionProps(sec).A * lengthMm * density / 1000;
}

// Plate/disc mass in grams
export function discMass(diameterMm, thicknessMm, density) {
  return Math.PI / 4 * diameterMm ** 2 * thicknessMm * density / 1000;
}
