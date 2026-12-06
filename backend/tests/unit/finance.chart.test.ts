import { describe, expect, it } from 'vitest';
import { allocatePercent, currentMonth, dueDate, fromSatang, money, monthRange, toSatang } from '../../src/services/finance.chart.js';

describe('finance.chart', () => {
  it('currentMonth uses Asia/Bangkok', () => {
    expect(currentMonth(new Date('2026-11-30T20:00:00Z'))).toBe('2026-12');
    expect(currentMonth(new Date('2026-11-30T16:00:00Z'))).toBe('2026-11');
  });
  it('monthRange is half-open and rolls the year', () => {
    expect(monthRange('2026-12')).toEqual({ start: '2026-12-01', next: '2027-01-01' });
    expect(monthRange('2026-02')).toEqual({ start: '2026-02-01', next: '2026-03-01' });
  });
  it('dueDate clamps to the last day of the month', () => {
    expect(dueDate('2026-02', 31)).toBe('2026-02-28');
    expect(dueDate('2028-02', 31)).toBe('2028-02-29');
    expect(dueDate('2026-04', 31)).toBe('2026-04-30');
    expect(dueDate('2026-04', 15)).toBe('2026-04-15');
  });
  it('money round-trips as exact strings', () => {
    expect(toSatang('12.5')).toBe(1250n);
    expect(money('0')).toBe('0.00');
    expect(money('999999999999.99')).toBe('999999999999.99');
    expect(fromSatang(5n)).toBe('0.05');
  });
  it('percent sums to exactly 100.0 (largest remainder)', () => {
    const p = allocatePercent([{ satang: 100n, label: 'a' }, { satang: 100n, label: 'b' }, { satang: 100n, label: 'c' }]);
    expect(p).toEqual([33.4, 33.3, 33.3]);
    const q = allocatePercent([{ satang: 1n, label: 'a' }, { satang: 2n, label: 'b' }, { satang: 7n, label: 'c' }, { satang: 13n, label: 'd' }]);
    expect(Math.round(q.reduce((a, b) => a + b, 0) * 10)).toBe(1000);
  });
});
