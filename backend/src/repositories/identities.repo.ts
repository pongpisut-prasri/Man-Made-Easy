import { randomUUID } from 'node:crypto';
import type { Db } from './tx.js';

export async function findUserIdByProvider(db: Db, provider: string, providerUserId: string): Promise<string | null> {
  const r = await db.query<{ user_id: string }>(
    'SELECT user_id FROM auth_identities WHERE provider = $1 AND provider_user_id = $2',
    [provider, providerUserId],
  );
  return r.rows[0]?.user_id ?? null;
}

export async function create(db: Db, userId: string, provider: string, providerUserId: string, email: string | null): Promise<void> {
  await db.query(
    'INSERT INTO auth_identities (id, user_id, provider, provider_user_id, email) VALUES ($1, $2, $3, $4, $5)',
    [randomUUID(), userId, provider, providerUserId, email],
  );
}
