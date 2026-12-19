// Shared helpers for check results and number formatting.

export const STATUS_ORDER = { fail: 0, warn: 1, pass: 2, info: 3 };

export function check(id, title, status, value, detail, fix = '', parts = []) {
  return { id, title, status, value, detail, fix, parts };
}

// Grade a "lower is better" ratio (e.g. load / capacity)
export function gradeUtil(ratio, warnAt, failAt) {
  if (ratio > failAt) return 'fail';
  if (ratio > warnAt) return 'warn';
  return 'pass';
}

// Grade a "higher is better" value (e.g. safety factor)
export function gradeMargin(value, passAt, warnAt) {
  if (value >= passAt) return 'pass';
  if (value >= warnAt) return 'warn';
  return 'fail';
}

export function worstStatus(checks) {
  let worst = 'pass';
  for (const c of checks) if (c.status !== 'info' && STATUS_ORDER[c.status] < STATUS_ORDER[worst]) worst = c.status;
  return worst;
}

export const fmt = {
  g: (v) => v >= 1000 ? `${(v / 1000).toFixed(2)} kg` : `${Math.round(v)} g`,
  mm: (v) => `${Math.round(v)} mm`,
  kgcm: (v) => `${v.toFixed(v < 10 ? 2 : 1)} kg·cm`,
  pct: (v) => `${Math.round(v * 100)}%`,
  a: (v) => `${v.toFixed(1)} A`,
  n: (v, d = 1) => Number(v).toFixed(d),
};

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
