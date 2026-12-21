// Lengths written like 30m, 12h, 3d, 2w, or combined: 1d12h. "0" means none.
export const UNITS = { w: 604_800_000, d: 86_400_000, h: 3_600_000, m: 60_000 };

const WHOLE = /^(\d+[wdhm])+$/;
const PART = /(\d+)([wdhm])/g;

export function parseDuration(text) {
  const clean = String(text ?? '').toLowerCase().replace(/\s+/g, '');
  if (clean === '0') return 0;
  if (!WHOLE.test(clean)) return null;
  let total = 0;
  for (const [, count, unit] of clean.matchAll(PART)) total += Number(count) * UNITS[unit];
  return total;
}

export function formatDuration(ms) {
  if (!ms) return '0';
  let left = ms;
  let text = '';
  for (const [unit, size] of Object.entries(UNITS)) {
    const count = Math.floor(left / size);
    if (count > 0) text += `${count}${unit}`;
    left -= count * size;
  }
  return text || '<1m';
}
