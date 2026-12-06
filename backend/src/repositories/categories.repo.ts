import { randomUUID } from 'node:crypto';
import type { Db } from './tx.js';

export interface CategoryRow {
  id: string;
  name: string;
  color_key: string | null;
  created_at: Date;
  updated_at: Date;
}
export interface CategoryListRow extends CategoryRow { usage_count: number }

const COLS = 'id, name, color_key, created_at, updated_at';

export async function list(db: Db, userId: string): Promise<CategoryListRow[]> {
  const r = await db.query<CategoryListRow>(
    `SELECT c.id, c.name, c.color_key, c.created_at, c.updated_at,
            ((SELECT count(*) FROM fixed_costs f WHERE f.category_id = c.id AND f.user_id = c.user_id)
           + (SELECT count(*) FROM extra_expenses e WHERE e.category_id = c.id AND e.user_id = c.user_id))::int AS usage_count
       FROM expense_categories c WHERE c.user_id = $1 ORDER BY c.created_at, c.id`,
    [userId],
  );
  return r.rows;
}

export async function count(db: Db, userId: string): Promise<number> {
  const r = await db.query('SELECT count(*)::int AS c FROM expense_categories WHERE user_id = $1', [userId]);
  return r.rows[0].c;
}

export async function exists(db: Db, userId: string, id: string): Promise<boolean> {
  const r = await db.query('SELECT 1 FROM expense_categories WHERE id = $1 AND user_id = $2', [id, userId]);
  return r.rowCount === 1;
}

/** Throws pg 23505 on a duplicate (case-insensitive) name. `skipDuplicate` is for seeding only. */
export async function insert(
  db: Db, userId: string, name: string, colorKey: string | null, opts: { createdAt?: Date; skipDuplicate?: boolean } = {},
): Promise<CategoryRow | undefined> {
  const r = await db.query<CategoryRow>(
    `INSERT INTO expense_categories (id, user_id, name, color_key, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $5) ${opts.skipDuplicate ? 'ON CONFLICT DO NOTHING' : ''} RETURNING ${COLS}`,
    [randomUUID(), userId, name, colorKey, opts.createdAt ?? new Date()],
  );
  return r.rows[0];
}

export async function update(db: Db, userId: string, id: string, set: { sql: string; params: unknown[] }): Promise<CategoryRow | null> {
  const r = await db.query<CategoryRow>(
    `UPDATE expense_categories SET ${set.sql} WHERE id = $1 AND user_id = $2 RETURNING ${COLS}`,
    [id, userId, ...set.params],
  );
  return r.rows[0] ?? null;
}

export async function remove(db: Db, userId: string, id: string): Promise<boolean> {
  const r = await db.query('DELETE FROM expense_categories WHERE id = $1 AND user_id = $2', [id, userId]);
  return r.rowCount === 1;
}
