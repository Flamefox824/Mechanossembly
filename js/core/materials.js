// Material library. Values are typical figures for common grades, used as estimates.
// density: g/cm^3, strength: MPa (yield, or design strength for brittle/wood), E: GPa (Young's modulus)
// printed: can be 3D printed (enables infill settings)
// brittle: fails suddenly, so checks ask for a larger safety factor
// waterSafe: OK to use wet without sealing (used by the boat template)

export const MATERIALS = {
  pla:       { name: 'PLA (3D printed)',        density: 1.24, strength: 50,  E: 3.5,  printed: true,  brittle: true,  waterSafe: true,  color: '#e8833a' },
  petg:      { name: 'PETG (3D printed)',       density: 1.27, strength: 45,  E: 2.1,  printed: true,  brittle: false, waterSafe: true,  color: '#3a8fd6' },
  abs:       { name: 'ABS (3D printed)',        density: 1.04, strength: 40,  E: 2.2,  printed: true,  brittle: false, waterSafe: true,  color: '#d6453a' },
  nylon:     { name: 'Nylon PA (3D printed)',   density: 1.14, strength: 50,  E: 1.6,  printed: true,  brittle: false, waterSafe: false, color: '#ece6d6' },
  aluminum:  { name: 'Aluminum 6061-T6',        density: 2.70, strength: 276, E: 69,   printed: false, brittle: false, waterSafe: true,  color: '#c4c9d0', metal: true },
  steel:     { name: 'Steel (mild)',            density: 7.85, strength: 250, E: 200,  printed: false, brittle: false, waterSafe: false, color: '#7d848c', metal: true },
  acrylic:   { name: 'Acrylic (laser cut)',     density: 1.18, strength: 45,  E: 3.2,  printed: false, brittle: true,  waterSafe: true,  color: '#9fd8e8', clear: true },
  plywood:   { name: 'Plywood (birch)',         density: 0.68, strength: 35,  E: 9,    printed: false, brittle: false, waterSafe: false, color: '#c9a46a' },
  mdf:       { name: 'MDF',                     density: 0.75, strength: 18,  E: 3.5,  printed: false, brittle: true,  waterSafe: false, color: '#a8865a' },
  carbon:    { name: 'Carbon fiber',            density: 1.55, strength: 600, E: 70,   printed: false, brittle: true,  waterSafe: true,  color: '#2b2d31' },
  fiberglass:{ name: 'Fiberglass (G10)',        density: 1.85, strength: 300, E: 20,   printed: false, brittle: false, waterSafe: true,  color: '#d8d0a0' },
  hdpe:      { name: 'HDPE',                    density: 0.95, strength: 25,  E: 1.0,  printed: false, brittle: false, waterSafe: true,  color: '#f0f0ea' },
  foam:      { name: 'Foam (XPS)',              density: 0.035,strength: 0.3, E: 0.015,printed: false, brittle: true,  waterSafe: true,  color: '#f2a6c8' },
  custom:    { name: 'Custom material',         density: 1.2,  strength: 40,  E: 2.5,  printed: false, brittle: false, waterSafe: false, color: '#9a7fd1', custom: true },
};

export const MATERIAL_IDS = Object.keys(MATERIALS);

// Resolve a material choice into effective properties, accounting for 3D-print infill.
// part.material: id, part.infill: 0..100 (printed only), part.custom: {density, strength, E} for custom
export function effectiveMaterial(part, customOverrides) {
  const base = { ...MATERIALS[part.material] || MATERIALS.pla };
  if (base.custom && customOverrides) Object.assign(base, customOverrides);
  if (!base.printed) return { ...base, solidFraction: 1, strengthFactor: 1 };

  // Printed parts: outer walls + top/bottom shells make up roughly 35% of a small part,
  // the rest is infill. Layer bonding makes prints weaker across layers, so strength is
  // derated to 60% (worst-case orientation) as a conservative estimate.
  const infill = clamp((part.infill ?? 30) / 100, 0.05, 1);
  const solidFraction = 0.35 + 0.65 * infill;
  const strengthFactor = solidFraction * 0.6;
  return {
    ...base,
    density: base.density * solidFraction,
    strength: base.strength * strengthFactor,
    E: base.E * solidFraction,
    solidFraction,
    strengthFactor,
  };
}

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
