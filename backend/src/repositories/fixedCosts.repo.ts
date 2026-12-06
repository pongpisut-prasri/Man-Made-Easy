import { randomUUID } from 'node:crypto';
import { fromSatang, toSatang } from '../services/finance.chart.js';
import { open, seal, type Sealed } from './financeCrypto.js';
import type { Db } from './tx.js';

export interface FixedCostRow {
  id: string;
  name: string;
  day_of_month: number;
  amount: string; // decimal text; never parsed to float
  category_id: string | null;
  category_name: string | null;
  category_color_key: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

const SELECT = `SELECT f.id, f.name, f.day_of_month, f.amount, f.name_enc, f.amount_enc, f.category_id, f.is_active, f.created_at, f.updated_at,
  c.name AS category_name, c.color_key AS category_color_key
  FROM fixed_costs f LEFT JOIN expense_categories c ON c.id = f.category_id AND c.user_id = f.user_id`;

export async function list(db: Db, userId: string): Promise<FixedCostRow[]> {
  const r = await db.query<FixedCostRow>(`${SELECT} WHERE f.user_id = $1 ORDER BY f.created_at, f.id`, [userId]);
  return r.rows.map((row) => open(userId, 'fixed_costs', row as FixedCostRow & Sealed));
}

export async function findById(db: Db, userId: string, id: string): Promise<FixedCostRow | null> {
  const r = await db.query<FixedCostRow>(`${SELECT} WHERE f.user_id = $1 AND f.id = $2`, [userId, id]);
  return r.rows[0] ? open(userId, 'fixed_costs', r.rows[0] as FixedCostRow & Sealed) : null;
}

export async function count(db: Db, userId: string): Promise<number> {
  const r = await db.query('SELECT count(*)::int AS c FROM fixed_costs WHERE user_id = $1', [userId]);
  return r.rows[0].c;
}

export interface NewFixedCost { name: string; dayOfMonth: number; amount: string; categoryId: string | null; isActive: boolean }

export async function insert(db: Db, userId: string, f: NewFixedCost): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO fixed_costs (id, user_id, name_enc, day_of_month, amount_enc, category_id, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, userId, seal(userId, 'fixed_costs', 'name', f.name), f.dayOfMonth, seal(userId, 'fixed_costs', 'amount', f.amount), f.categoryId, f.isActive],
  );
  return id;
}

export async function update(db: Db, userId: string, id: string, set: { sql: string; params: unknown[] }): Promise<boolean> {
  const r = await db.query(`UPDATE fixed_costs SET ${set.sql} WHERE id = $1 AND user_id = $2`, [id, userId, ...set.params]);
  return r.rowCount === 1;
}

export async function remove(db: Db, userId: string, id: string): Promise<boolean> {
  const r = await db.query('DELETE FROM fixed_costs WHERE id = $1 AND user_id = $2', [id, userId]);
  return r.rowCount === 1;
}

export interface FixedSummary { monthly: string; yearly: string; active: number; paused: number }

/** Summed in the app (amounts are encrypted), in integer satang. */
export async function summary(db: Db, userId: string): Promise<FixedSummary> {
  const rows = await list(db, userId);
  const active = rows.filter((r) => r.is_active);
  const monthly = active.reduce((a, r) => a + toSatang(r.amount), 0n);
  return { monthly: fromSatang(monthly), yearly: fromSatang(monthly * 12n), active: active.length, paused: rows.length - active.length };
}
