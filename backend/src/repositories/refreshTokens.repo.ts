import type { Db } from './tx.js';

export interface RefreshTokenRow {
  id: string;
  user_id: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

export interface NewRefreshToken {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent: string | null;
  ip: string | null;
}

export async function insert(db: Db, t: NewRefreshToken): Promise<void> {
  await db.query(
    `INSERT INTO refresh_tokens (id, user_id, family_id, token_hash, expires_at, user_agent, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [t.id, t.userId, t.familyId, t.tokenHash, t.expiresAt, t.userAgent, t.ip],
  );
}

/** Row lock serializes concurrent use of the same token (use inside a transaction). */
export async function findByHashForUpdate(db: Db, tokenHash: string): Promise<RefreshTokenRow | null> {
  const r = await db.query<RefreshTokenRow>(
    'SELECT id, user_id, family_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE',
    [tokenHash],
  );
  return r.rows[0] ?? null;
}

export async function revoke(db: Db, id: string, replacedById: string | null): Promise<void> {
  await db.query('UPDATE refresh_tokens SET revoked_at = now(), replaced_by_id = $2 WHERE id = $1', [id, replacedById]);
}

export async function revokeFamily(db: Db, familyId: string): Promise<void> {
  await db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [familyId]);
}
