import type { Freq } from '../schemas/goals.schemas.js';

const BKK_OFFSET_MS = 7 * 3600_000; // Asia/Bangkok is UTC+7, no DST

/** Period code in Thai time: daily YYYY-MM-DD, weekly = that week's Monday (YYYY-MM-DD), monthly YYYY-MM, none = constant (never resets). */
export function periodCode(freq: Freq, now: Date = new Date()): string {
  if (freq === 'none') return 'none';
  const d = new Date(now.getTime() + BKK_OFFSET_MS); // read with UTC getters = Bangkok wall clock
  if (freq === 'monthly') return d.toISOString().slice(0, 7);
  if (freq === 'weekly') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export interface StepLike { id: string; parentStepId: string | null; done: boolean }

export const percent = (done: number, total: number) => (total === 0 ? 0 : Math.round((done / total) * 100));

/** Progress counts main steps only; current step = first undone main step (input must be ordered). */
export function progress(steps: StepLike[]) {
  const main = steps.filter((s) => !s.parentStepId);
  const done = main.filter((s) => s.done).length;
  return {
    done, total: main.length, percent: percent(done, main.length),
    currentStepId: main.find((s) => !s.done)?.id ?? null,
  };
}
