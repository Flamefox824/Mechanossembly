// Small shared helpers for templates.
export const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

// Merge saved data over defaults: unknown keys are dropped, arrays and values replaced.
export function deepMerge(def, val) {
  if (!isObj(def)) return val === undefined || val === null || typeof val !== typeof def ? def : val;
  const out = {};
  for (const k of Object.keys(def)) out[k] = isObj(def[k]) ? deepMerge(def[k], isObj(val?.[k]) ? val[k] : {}) : deepMerge(def[k], val?.[k]);
  return out;
}

// Keep a choice valid against a catalog object
export const pick = (id, table, fallback) => (table[id] ? id : fallback);

export const clampNum = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));

// Sum masses and moments of { mass, x, y, z } items
export function centerOfMass(items) {
  let m = 0, x = 0, y = 0, z = 0;
  for (const it of items) { m += it.mass; x += it.mass * (it.x || 0); y += it.mass * (it.y || 0); z += it.mass * (it.z || 0); }
  return m ? { mass: m, x: x / m, y: y / m, z: z / m } : { mass: 0, x: 0, y: 0, z: 0 };
}

export const runtimeMin = (mAh, amps) => (amps > 0 ? (mAh / 1000) / amps * 60 * 0.8 : 0);
