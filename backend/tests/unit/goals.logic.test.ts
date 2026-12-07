import { describe, expect, it } from 'vitest';
import { percent, periodCode, progress } from '../../src/services/goals.logic.js';

describe('periodCode (Asia/Bangkok)', () => {
  it('rolls the day at 00:00 Bangkok = 17:00 UTC', () => {
    expect(periodCode('daily', new Date('2026-12-07T16:59:59Z'))).toBe('2026-12-07');
    expect(periodCode('daily', new Date('2026-12-07T17:00:00Z'))).toBe('2026-12-08');
  });
  it('none = same code forever, so nothing ever resets', () => {
    expect(periodCode('none', new Date('2026-01-01T00:00:00Z'))).toBe('none');
    expect(periodCode('none', new Date('2030-06-15T00:00:00Z'))).toBe('none');
  });
  it('weekly = Monday of the Bangkok week', () => {
    expect(periodCode('weekly', new Date('2026-12-07T00:00:00Z'))).toBe('2026-12-07'); // Mon
    expect(periodCode('weekly', new Date('2026-12-13T16:59:00Z'))).toBe('2026-12-07'); // Sun 23:59 BKK
    expect(periodCode('weekly', new Date('2026-12-13T17:00:00Z'))).toBe('2026-12-14'); // Mon 00:00 BKK
    expect(periodCode('weekly', new Date('2026-01-01T00:00:00Z'))).toBe('2025-12-29'); // crosses year
  });
  it('monthly = YYYY-MM, rolls at month end in Bangkok', () => {
    expect(periodCode('monthly', new Date('2026-12-31T16:59:00Z'))).toBe('2026-12');
    expect(periodCode('monthly', new Date('2026-12-31T17:00:00Z'))).toBe('2027-01');
  });
});

describe('progress', () => {
  it('counts main steps only and picks the first undone as current', () => {
    const p = progress([
      { id: 'a', parentStepId: null, done: true },
      { id: 'a1', parentStepId: 'a', done: false },
      { id: 'b', parentStepId: null, done: false },
      { id: 'c', parentStepId: null, done: false },
    ]);
    expect(p).toEqual({ done: 1, total: 3, percent: 33, currentStepId: 'b' });
  });
  it('0 when empty, rounds, null current when all done', () => {
    expect(progress([])).toMatchObject({ total: 0, percent: 0, currentStepId: null });
    expect(percent(2, 3)).toBe(67);
    expect(progress([{ id: 'a', parentStepId: null, done: true }]).currentStepId).toBeNull();
  });
});
