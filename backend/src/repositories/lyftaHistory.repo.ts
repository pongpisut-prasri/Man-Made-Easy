import { pool } from '../db/pool.js';
import type { ExerciseDay } from '../services/lyfta.service.js';

export interface HistoryQuery { from?: string; to?: string; exerciseId?: number; name?: string }

/** Injected in route tests so no DB is needed. */
export interface HistoryStore {
  save(userId: string, days: ExerciseDay[]): Promise<void>;
  find(userId: string, q: HistoryQuery): Promise<ExerciseDay[]>;
}

export const dbHistoryStore: HistoryStore = {
  // Upsert only, never delete: an empty or partial Lyfta answer must not erase saved history.
  async save(userId, days) {
    if (!days.length) return;
    await pool.query(
      `INSERT INTO lyfta_exercise_days (user_id, performed_on, exercise_key, exercise_id, name, sets)
       SELECT $1, d.date, d.key, d."exerciseId", d.name, d.sets
         FROM jsonb_to_recordset($2::jsonb) AS d(date date, key text, "exerciseId" bigint, name text, sets jsonb)
       ON CONFLICT (user_id, performed_on, exercise_key)
       DO UPDATE SET name = EXCLUDED.name, sets = EXCLUDED.sets, updated_at = now()`,
      [userId, JSON.stringify(days)],
    );
  },
  async find(userId, q) {
    const r = await pool.query(
      `SELECT to_char(performed_on, 'YYYY-MM-DD') AS date, exercise_key AS key, exercise_id, name, sets
         FROM lyfta_exercise_days
        WHERE user_id = $1
          AND ($2::date IS NULL OR performed_on >= $2::date) AND ($3::date IS NULL OR performed_on <= $3::date)
          AND ($4::bigint IS NULL OR exercise_id = $4::bigint) AND ($5::text IS NULL OR lower(btrim(name)) = lower($5))
        ORDER BY performed_on, exercise_key`,
      [userId, q.from ?? null, q.to ?? null, q.exerciseId ?? null, q.name ?? null],
    );
    return r.rows.map((x) => ({ date: x.date, key: x.key, exerciseId: x.exercise_id === null ? null : Number(x.exercise_id), name: x.name, sets: x.sets }));
  },
};
