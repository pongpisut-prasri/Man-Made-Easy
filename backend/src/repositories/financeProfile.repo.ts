import type { Db } from './tx.js';

/** Inserts the seed marker; true only for the one caller that created it (acts as the concurrency lock). */
export async function claimSeed(db: Db, userId: string): Promise<boolean> {
  const r = await db.query(
    'INSERT INTO finance_profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING user_id',
    [userId],
  );
  return r.rowCount === 1;
}
