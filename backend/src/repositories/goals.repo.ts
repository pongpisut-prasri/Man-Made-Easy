import { randomUUID } from 'node:crypto';
import type { Db } from './tx.js';

export interface GoalRow {
  id: string; name: string; type: 'todo' | 'steps'; freq: string | null; period: string | null;
  position: number; created_at: Date; updated_at: Date;
}
export interface StepRow {
  id: string; goal_id: string; parent_step_id: string | null; title: string; done: boolean;
  position: number; created_at: Date; updated_at: Date;
}

const G = 'id, name, type, freq, period, position, created_at, updated_at';
const S = 'id, goal_id, parent_step_id, title, done, position, created_at, updated_at';

export async function listGoals(db: Db, userId: string): Promise<GoalRow[]> {
  return (await db.query<GoalRow>(`SELECT ${G} FROM goals WHERE user_id = $1 ORDER BY position, id`, [userId])).rows;
}
export async function countGoals(db: Db, userId: string): Promise<number> {
  return (await db.query('SELECT count(*)::int AS c FROM goals WHERE user_id = $1', [userId])).rows[0].c;
}
/** Row-locks the goal so concurrent writes/resets on it serialize. */
export async function lockGoal(db: Db, userId: string, id: string): Promise<GoalRow | null> {
  return (await db.query<GoalRow>(`SELECT ${G} FROM goals WHERE id = $1 AND user_id = $2 FOR UPDATE`, [id, userId])).rows[0] ?? null;
}
export async function insertGoal(db: Db, userId: string, g: { name: string; type: string; freq: string | null; period: string | null }): Promise<GoalRow> {
  return (await db.query<GoalRow>(
    `INSERT INTO goals (id, user_id, name, type, freq, period, position)
     VALUES ($1, $2, $3, $4, $5, $6, (SELECT coalesce(max(position), 0) + 1 FROM goals WHERE user_id = $2))
     RETURNING ${G}`,
    [randomUUID(), userId, g.name, g.type, g.freq, g.period],
  )).rows[0];
}
export async function updateGoal(db: Db, id: string, name: string, freq: string | null, period: string | null): Promise<void> {
  await db.query('UPDATE goals SET name = $2, freq = $3, period = $4, updated_at = now() WHERE id = $1', [id, name, freq, period]);
}
export async function deleteGoal(db: Db, userId: string, id: string): Promise<boolean> {
  return (await db.query('DELETE FROM goals WHERE id = $1 AND user_id = $2', [id, userId])).rowCount === 1;
}
/** Lazy recurring reset: uncheck everything and move to the new period. */
export async function resetPeriod(db: Db, goalId: string, period: string): Promise<void> {
  await db.query('UPDATE goal_steps SET done = false, updated_at = now() WHERE goal_id = $1 AND done', [goalId]);
  await db.query('UPDATE goals SET period = $2, updated_at = now() WHERE id = $1', [goalId, period]);
}

export async function stepsOf(db: Db, goalIds: string[]): Promise<StepRow[]> {
  return (await db.query<StepRow>(
    `SELECT ${S} FROM goal_steps WHERE goal_id = ANY($1::uuid[]) ORDER BY position, created_at, id`, [goalIds],
  )).rows;
}
export async function getStep(db: Db, goalId: string, id: string): Promise<StepRow | null> {
  return (await db.query<StepRow>(`SELECT ${S} FROM goal_steps WHERE id = $1 AND goal_id = $2`, [id, goalId])).rows[0] ?? null;
}
export async function insertStep(db: Db, goalId: string, parentId: string | null, title: string): Promise<StepRow> {
  return (await db.query<StepRow>(
    `INSERT INTO goal_steps (id, goal_id, parent_step_id, title, position)
     VALUES ($1, $2, $3, $4, (SELECT coalesce(max(position), 0) + 1 FROM goal_steps
                               WHERE goal_id = $2 AND parent_step_id IS NOT DISTINCT FROM $3::uuid))
     RETURNING ${S}`,
    [randomUUID(), goalId, parentId, title],
  )).rows[0];
}
export async function updateStep(db: Db, id: string, title: string | undefined, done: boolean | undefined): Promise<void> {
  await db.query(
    'UPDATE goal_steps SET title = coalesce($2, title), done = coalesce($3, done), updated_at = now() WHERE id = $1',
    [id, title ?? null, done ?? null],
  );
}
export async function deleteStep(db: Db, id: string): Promise<void> {
  await db.query('DELETE FROM goal_steps WHERE id = $1', [id]);
}
export async function setChildrenDone(db: Db, parentId: string, done: boolean): Promise<void> {
  await db.query('UPDATE goal_steps SET done = $2, updated_at = now() WHERE parent_step_id = $1', [parentId, done]);
}
/** parent.done = all children done; a parent with no children is left untouched. */
export async function recomputeParent(db: Db, parentId: string): Promise<void> {
  await db.query(
    `UPDATE goal_steps p SET done = NOT EXISTS (SELECT 1 FROM goal_steps c WHERE c.parent_step_id = p.id AND NOT c.done), updated_at = now()
      WHERE p.id = $1 AND EXISTS (SELECT 1 FROM goal_steps c WHERE c.parent_step_id = p.id)`,
    [parentId],
  );
}
/** Ids of the main steps (parentId null) or of one main step's sub-steps. */
export async function siblingStepIds(db: Db, goalId: string, parentId: string | null): Promise<string[]> {
  return (await db.query<{ id: string }>(
    'SELECT id FROM goal_steps WHERE goal_id = $1 AND parent_step_id IS NOT DISTINCT FROM $2::uuid', [goalId, parentId],
  )).rows.map((r) => r.id);
}
export async function setPositions(db: Db, goalId: string, ids: string[]): Promise<void> {
  await db.query(
    `UPDATE goal_steps s SET position = v.pos, updated_at = now()
       FROM unnest($2::uuid[]) WITH ORDINALITY AS v(id, pos) WHERE s.id = v.id AND s.goal_id = $1`,
    [goalId, ids],
  );
}
