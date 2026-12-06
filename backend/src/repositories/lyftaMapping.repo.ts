import type { Db } from './tx.js';

export async function get(db: Db, userId: string): Promise<string | null> {
  const r = await db.query<{ api_key: string }>('SELECT api_key FROM lyfta_user_mapping WHERE user_id = $1', [userId]);
  return r.rows[0]?.api_key ?? null;
}

export async function upsert(db: Db, userId: string, encrypted: string): Promise<void> {
  await db.query(
    `INSERT INTO lyfta_user_mapping (user_id, api_key) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET api_key = EXCLUDED.api_key, updated_at = now()`,
    [userId, encrypted],
  );
}

export async function remove(db: Db, userId: string): Promise<void> {
  await db.query('DELETE FROM lyfta_user_mapping WHERE user_id = $1', [userId]);
}
