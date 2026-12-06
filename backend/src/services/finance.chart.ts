// Pure helpers: months, money-as-integer-satang, percent allocation. No float math on money.

const BKK = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }); // -> YYYY-MM-DD
const pad = (n: number) => String(n).padStart(2, '0');

export const currentMonth = (now = new Date()): string => BKK.format(now).slice(0, 7);

/** Half-open range [start, next) for a YYYY-MM month. */
export function monthRange(month: string): { start: string; next: string } {
  const [y, m] = month.split('-').map(Number);
  return { start: `${month}-01`, next: m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01` };
}

export const monthOf = (date: string): string => date.slice(0, 7);

/** Due date in `month`; days past the month's end clamp to its last day. */
export function dueDate(month: string, day: number): string {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${pad(Math.min(day, last))}`;
}

/** NUMERIC text ("12", "12.5", "12.50") -> integer satang. */
export function toSatang(s: string): bigint {
  const [i, f = ''] = s.split('.');
  return BigInt(i + f.padEnd(2, '0').slice(0, 2));
}
export const fromSatang = (v: bigint): string => `${v / 100n}.${(v % 100n).toString().padStart(2, '0')}`;
export const money = (s: string): string => fromSatang(toSatang(s));

/**
 * Largest-remainder percent in tenths-of-a-percent, so results sum to exactly 100.0.
 * Ties on remainder: larger total, then label asc. Returns percent numbers (e.g. 33.3) in input order.
 */
export function allocatePercent(items: { satang: bigint; label: string }[]): number[] {
  const sum = items.reduce((a, i) => a + i.satang, 0n);
  if (sum === 0n) return items.map(() => 0);
  const base = items.map((i) => (i.satang * 1000n) / sum);
  const rem = items.map((i) => (i.satang * 1000n) % sum);
  let left = 1000n - base.reduce((a, b) => a + b, 0n);
  const order = items.map((_, k) => k).sort((a, b) =>
    rem[a] !== rem[b] ? (rem[a] > rem[b] ? -1 : 1)
      : items[a].satang !== items[b].satang ? (items[a].satang > items[b].satang ? -1 : 1)
        : items[a].label < items[b].label ? -1 : items[a].label > items[b].label ? 1 : 0);
  for (const k of order) { if (left <= 0n) break; base[k] += 1n; left -= 1n; }
  return base.map((b) => Number(b) / 10);
}
