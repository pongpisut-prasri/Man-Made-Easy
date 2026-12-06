import { describe, expect, it } from 'vitest';
import { toHistory } from '../../src/services/lyfta.service.js';

const day = (sets: { weight: number | null; reps: number | null; completed: boolean }[]) =>
  toHistory([{ date: '2026-12-01', key: 'id:1', exerciseId: 1, name: 'Row', sets }])[0]!.days[0]!;

describe('toHistory completed flag', () => {
  it('counts all numeric sets when Lyfta flags none as completed', () => {
    const d = day([{ weight: 41, reps: 8, completed: false }, { weight: 73, reps: 9, completed: false }, { weight: null, reps: 5, completed: false }]);
    expect([d.topWeight, d.sets]).toEqual([73, 2]);
  });
  it('counts only completed sets when any is completed', () => {
    const d = day([{ weight: 41, reps: 8, completed: true }, { weight: 73, reps: 9, completed: false }]);
    expect([d.topWeight, d.sets]).toEqual([41, 1]);
  });
});
