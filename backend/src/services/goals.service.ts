import type { PoolClient } from 'pg';
import { pool } from '../db/pool.js';
import * as repo from '../repositories/goals.repo.js';
import { withTx } from '../repositories/tx.js';
import type { Freq, GoalCreate, GoalUpdate, StepCreate, StepUpdate } from '../schemas/goals.schemas.js';
import { AppError } from '../utils/AppError.js';
import { periodCode, progress } from './goals.logic.js';

const MAX_GOALS = 100;
const notFound = () => new AppError(404, 'NOT_FOUND', 'Not found');
const invalid = (field: string, message: string) => new AppError(422, 'VALIDATION_ERROR', 'Invalid request', [{ field, message }]);

function view(g: repo.GoalRow, rows: repo.StepRow[]) {
  const flat = rows.map((r) => ({ id: r.id, parentStepId: r.parent_step_id, done: r.done }));
  const steps = rows.filter((r) => !r.parent_step_id).map((r) => {
    const subs = rows.filter((c) => c.parent_step_id === r.id);
    return {
      id: r.id, title: r.title, done: r.done, position: r.position,
      subProgress: { done: subs.filter((c) => c.done).length, total: subs.length },
      subSteps: subs.map((c) => ({ id: c.id, title: c.title, done: c.done, position: c.position })),
    };
  });
  const { currentStepId, ...prog } = progress(flat);
  return {
    id: g.id, name: g.name, type: g.type, freq: g.freq, period: g.period, position: g.position,
    createdAt: g.created_at, updatedAt: g.updated_at, progress: prog,
    ...(g.type === 'steps' ? { currentStepId } : { done: prog.total > 0 && prog.done === prog.total }), steps,
  };
}

/** Lazy reset: a todo goal whose stored period is not the current one is unchecked and moved forward. */
async function refresh(db: PoolClient, g: repo.GoalRow): Promise<repo.GoalRow> {
  if (g.type !== 'todo') return g;
  const cur = periodCode(g.freq as Freq);
  if (g.period === cur) return g;
  await repo.resetPeriod(db, g.id, cur);
  return { ...g, period: cur };
}

async function render(db: PoolClient, g: repo.GoalRow) {
  return view(g, await repo.stepsOf(db, [g.id]));
}

/** Runs fn in a tx on a locked, period-refreshed goal; returns the fresh goal view. */
async function mutate(userId: string, id: string, fn: (db: PoolClient, g: repo.GoalRow) => Promise<repo.GoalRow | void>) {
  return withTx(async (db) => {
    const locked = await repo.lockGoal(db, userId, id);
    if (!locked) throw notFound();
    let g = await refresh(db, locked);
    g = (await fn(db, g)) ?? g;
    return render(db, g);
  });
}

export async function listGoals(userId: string) {
  return withTx(async (db) => {
    const goals = await Promise.all((await repo.listGoals(db, userId)).map((g) => refresh(db, g)));
    const steps = await repo.stepsOf(db, goals.map((g) => g.id));
    return goals.map((g) => view(g, steps.filter((s) => s.goal_id === g.id)));
  });
}

export const getGoal = (userId: string, id: string) => mutate(userId, id, async () => undefined);

export async function createGoal(userId: string, input: GoalCreate) {
  if ((await repo.countGoals(pool, userId)) >= MAX_GOALS) throw new AppError(422, 'LIMIT_REACHED', 'Limit reached for goals');
  const freq = input.type === 'todo' ? (input.freq ?? 'daily') : null;
  const g = await repo.insertGoal(pool, userId, { name: input.name, type: input.type, freq, period: freq && periodCode(freq) });
  return view(g, []);
}

export const updateGoal = (userId: string, id: string, input: GoalUpdate) => mutate(userId, id, async (db, g) => {
  if (input.freq !== undefined && g.type !== 'todo') throw invalid('freq', 'freq is only for todo goals');
  // Changing freq re-bases the period but keeps done marks.
  const freq = input.freq ?? g.freq;
  const period = freq && freq !== g.freq ? periodCode(freq as Freq) : g.period;
  await repo.updateGoal(db, id, input.name, freq, period);
  return { ...g, name: input.name, freq, period };
});

export async function deleteGoal(userId: string, id: string) {
  if (!(await repo.deleteGoal(pool, userId, id))) throw notFound();
}

async function assertMainStep(db: PoolClient, goalId: string, parentStepId: string) {
  const parent = await repo.getStep(db, goalId, parentStepId);
  if (!parent) throw invalid('parentStepId', 'parent step not found');
  if (parent.parent_step_id) throw invalid('parentStepId', 'sub-steps nest one level only');
}

export const addStep = (userId: string, id: string, input: StepCreate) => mutate(userId, id, async (db) => {
  if (input.parentStepId) await assertMainStep(db, id, input.parentStepId);
  await repo.insertStep(db, id, input.parentStepId ?? null, input.title);
  if (input.parentStepId) await repo.recomputeParent(db, input.parentStepId);
});

export const updateStep = (userId: string, id: string, stepId: string, input: StepUpdate) => mutate(userId, id, async (db) => {
  const s = await repo.getStep(db, id, stepId);
  if (!s) throw notFound();
  await repo.updateStep(db, stepId, input.title, input.done);
  if (input.done === undefined) return;
  if (s.parent_step_id) await repo.recomputeParent(db, s.parent_step_id);
  else await repo.setChildrenDone(db, stepId, input.done);
});

export const deleteStep = (userId: string, id: string, stepId: string) => mutate(userId, id, async (db) => {
  const s = await repo.getStep(db, id, stepId);
  if (!s) throw notFound();
  await repo.deleteStep(db, stepId);
  if (s.parent_step_id) await repo.recomputeParent(db, s.parent_step_id);
});

/** Body must list every sibling exactly once. Main-step order is only for steps goals; sub-step order is for both types. */
export const reorderSteps = (userId: string, id: string, stepIds: string[], parentStepId?: string) => mutate(userId, id, async (db, g) => {
  if (parentStepId) await assertMainStep(db, id, parentStepId);
  else if (g.type !== 'steps') throw invalid('stepIds', 'reorder is only for steps goals');
  const have = new Set(await repo.siblingStepIds(db, id, parentStepId ?? null));
  if (new Set(stepIds).size !== stepIds.length || stepIds.length !== have.size || !stepIds.every((s) => have.has(s))) {
    throw invalid('stepIds', `must list every ${parentStepId ? 'sub-step' : 'main step'} exactly once`);
  }
  await repo.setPositions(db, id, stepIds);
});
