import { pool } from '../db/pool.js';

export interface ExerciseImage { name: string; image?: string | null }

/** Injected in route tests so no DB is needed. */
export interface LibraryStore {
  get(userId: string): Promise<{ programs: unknown[]; images: Record<string, string> }>;
  saveExercises(userId: string, list: ExerciseImage[]): Promise<void>;
  savePrograms(userId: string, programs: unknown[]): Promise<void>;
}

export const dbLibraryStore: LibraryStore = {
  async get(userId) {
    const [p, e] = await Promise.all([
      pool.query('SELECT programs FROM workout_programs WHERE user_id = $1', [userId]),
      pool.query('SELECT name, image FROM lyfta_exercises WHERE user_id = $1 AND image IS NOT NULL', [userId]),
    ]);
    return { programs: p.rows[0]?.programs ?? [], images: Object.fromEntries(e.rows.map((x) => [x.name, x.image])) };
  },
  // A sync without an image keeps the saved one. DISTINCT: ON CONFLICT cannot touch one row twice.
  async saveExercises(userId, list) {
    if (!list.length) return;
    await pool.query(
      `INSERT INTO lyfta_exercises (user_id, name, image)
       SELECT DISTINCT ON (left(d.name, 200)) $1::uuid, left(d.name, 200),
              CASE WHEN d.image LIKE 'https://%' AND length(d.image) <= 2000 THEN d.image END
         FROM jsonb_to_recordset($2::jsonb) AS d(name text, image text)
        WHERE d.name <> ''
        ORDER BY left(d.name, 200), d.image NULLS LAST
       ON CONFLICT (user_id, name)
       DO UPDATE SET image = COALESCE(EXCLUDED.image, lyfta_exercises.image), updated_at = now()`,
      [userId, JSON.stringify(list)],
    );
  },
  async savePrograms(userId, programs) {
    await pool.query(
      `INSERT INTO workout_programs (user_id, programs) VALUES ($1, $2::jsonb)
       ON CONFLICT (user_id) DO UPDATE SET programs = EXCLUDED.programs, updated_at = now()`,
      [userId, JSON.stringify(programs)],
    );
  },
};
