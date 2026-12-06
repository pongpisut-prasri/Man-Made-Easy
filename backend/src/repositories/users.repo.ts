import { randomUUID } from 'node:crypto';
import type { Db } from './tx.js';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string | null;
  display_name: string | null;
  avatar_url: string | null;
  email_verified_at: Date | null;
  status: 'active' | 'disabled';
  created_at: Date;
}

const COLS = 'id, email, password_hash, display_name, avatar_url, email_verified_at, status, created_at';

export async function findByEmail(db: Db, email: string): Promise<UserRow | null> {
  const r = await db.query<UserRow>(`SELECT ${COLS} FROM users WHERE email = $1`, [email]);
  return r.rows[0] ?? null;
}

export async function findById(db: Db, id: string): Promise<UserRow | null> {
  const r = await db.query<UserRow>(`SELECT ${COLS} FROM users WHERE id = $1`, [id]);
  return r.rows[0] ?? null;
}

export interface NewUser {
  email: string;
  passwordHash?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  emailVerified?: boolean;
}

/** Throws a pg unique violation (23505) if the email exists. */
export async function create(db: Db, u: NewUser): Promise<UserRow> {
  const r = await db.query<UserRow>(
    `INSERT INTO users (id, email, password_hash, display_name, avatar_url, email_verified_at)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::boolean THEN now() ELSE NULL END)
     RETURNING ${COLS}`,
    [randomUUID(), u.email, u.passwordHash ?? null, u.displayName ?? null, u.avatarUrl ?? null, u.emailVerified ?? false],
  );
  return r.rows[0];
}

export async function getTheme(db: Db, id: string): Promise<string | null | undefined> {
  const r = await db.query<{ theme: string | null }>('SELECT theme FROM users WHERE id = $1', [id]);
  return r.rows[0] ? r.rows[0].theme : undefined;
}

export async function setTheme(db: Db, id: string, theme: string): Promise<boolean> {
  const r = await db.query('UPDATE users SET theme = $2, updated_at = now() WHERE id = $1', [id, theme]);
  return r.rowCount === 1;
}
