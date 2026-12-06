import { randomUUID } from 'node:crypto';
import type { Db } from './tx.js';

export interface ExtraRow {
  id: string;
  name: string;
  spent_on: string; // 'YYYY-MM-DD' text, avoids JS Date timezone shifts
  amount: string;
  category_id: string | null;
  category_name: string | null;
  category_color_key: string | null;
  created_at: Date;
  updated_at: Date;
}

const SELECT = `SELECT e.id, e.name, to_char(e.spent_on, 'YYYY-MM-DD') AS spent_on, e.amount, e.category_id, e.created_at, e.updated_at,
  c.name AS category_name, c.color_key AS category_color_key
  FROM extra_expenses e LEFT JOIN expense_categories c ON c.id = e.category_id AND c.user_id = e.user_id`;

/** Half-open month range [start, next). */
export async function listByMonth(db: Db, userId: string, start: string, next: string, limit: number): Promise<ExtraRow[]> {
  const r = await db.query<ExtraRow>(
    `${SELECT} WHERE e.user_id = $1 AND e.spent_on >= $2::date AND e.spent_on < $3::date
     ORDER BY e.spent_on, e.created_at, e.id LIMIT $4`,
    [userId, start, next, limit],
  );
  return r.rows;
}

export async function totalByMonth(db: Db, userId: string, start: string, next: string): Promise<{ total: string; count: number }> {
  const r = await db.query(
    `SELECT COALESCE(SUM(amount), 0)::text AS total, count(*)::int AS count FROM extra_expenses
      WHERE user_id = $1 AND spent_on >= $2::date AND spent_on < $3::date`,
    [userId, start, next],
  );
  return r.rows[0];
}

export async function countInMonth(db: Db, userId: string, start: string, next: string, excludeId?: string): Promise<number> {
  const r = await db.query(
    `SELECT count(*)::int AS c FROM extra_expenses
      WHERE user_id = $1 AND spent_on >= $2::date AND spent_on < $3::date AND ($4::uuid IS NULL OR id <> $4::uuid)`,
    [userId, start, next, excludeId ?? null],
  );
  return r.rows[0].c;
}

export async function findById(db: Db, userId: string, id: string): Promise<ExtraRow | null> {
  const r = await db.query<ExtraRow>(`${SELECT} WHERE e.user_id = $1 AND e.id = $2`, [userId, id]);
  return r.rows[0] ?? null;
}

export interface NewExtra { name: string; date: string; amount: string; categoryId: string | null }

export async function insert(db: Db, userId: string, x: NewExtra): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO extra_expenses (id, user_id, name, spent_on, amount, category_id)
     VALUES ($1, $2, $3, $4::date, $5::numeric, $6)`,
    [id, userId, x.name, x.date, x.amount, x.categoryId],
  );
  return id;
}

export async function update(db: Db, userId: string, id: string, set: { sql: string; params: unknown[] }): Promise<boolean> {
  const r = await db.query(`UPDATE extra_expenses SET ${set.sql} WHERE id = $1 AND user_id = $2`, [id, userId, ...set.params]);
  return r.rowCount === 1;
}

export async function remove(db: Db, userId: string, id: string): Promise<boolean> {
  const r = await db.query('DELETE FROM extra_expenses WHERE id = $1 AND user_id = $2', [id, userId]);
  return r.rowCount === 1;
}
