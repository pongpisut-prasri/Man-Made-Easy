import { fromSatang, toSatang } from '../services/finance.chart.js';
import { open, type MoneyTable } from './financeCrypto.js';
import type { Db } from './tx.js';

export interface CategoryTotalRow { id: string | null; name: string | null; color_key: string | null; total: string }
export interface GroupRow { key: string | null; label: string | null; total: string; count: number }

// Amounts and names are encrypted, so grouping and summing happen here instead of in SQL.
interface Entry { name: string; amount: string; category_id: string | null; category_name: string | null; color_key: string | null }

const monthExtras = '(e.user_id = $1 AND e.spent_on >= $2::date AND e.spent_on < $3::date)';

async function entries(db: Db, userId: string, table: MoneyTable, where: string, params: unknown[]): Promise<Entry[]> {
  const r = await db.query(
    `SELECT e.name, e.amount, e.name_enc, e.amount_enc, c.id AS category_id, c.name AS category_name, c.color_key
       FROM ${table} e LEFT JOIN expense_categories c ON c.id = e.category_id AND c.user_id = e.user_id
      WHERE ${where} ${table === 'extra_expenses' ? 'ORDER BY e.spent_on DESC, e.created_at DESC, e.id DESC' : ''}`,
    params,
  );
  return r.rows.map((row) => open(userId, table, row) as Entry);
}

/** Groups, drops zero totals, sorts by total desc then label asc (null label last). First entry of a group names it. */
function group(rows: Entry[], keyOf: (e: Entry) => string | null, labelOf: (e: Entry) => string | null) {
  const m = new Map<string | null, { first: Entry; label: string | null; satang: bigint; count: number }>();
  for (const e of rows) {
    const k = keyOf(e);
    const g = m.get(k) ?? { first: e, label: labelOf(e), satang: 0n, count: 0 };
    g.satang += toSatang(e.amount);
    g.count += 1;
    m.set(k, g);
  }
  return [...m].map(([key, g]) => ({ key, ...g })).filter((g) => g.satang > 0n).sort((a, b) =>
    a.satang !== b.satang ? (a.satang > b.satang ? -1 : 1)
      : a.label === null ? 1 : b.label === null ? -1 : a.label.localeCompare(b.label));
}

/** Active fixed costs (once each) + the month's extras, grouped by category. id NULL = uncategorized. */
export async function spendingByCategory(db: Db, userId: string, start: string, next: string): Promise<CategoryTotalRow[]> {
  const [fixed, extra] = await Promise.all([
    entries(db, userId, 'fixed_costs', 'e.user_id = $1 AND e.is_active', [userId]),
    entries(db, userId, 'extra_expenses', monthExtras, [userId, start, next]),
  ]);
  return group([...fixed, ...extra], (e) => e.category_id, (e) => e.category_name)
    .map((g) => ({ id: g.key, name: g.label, color_key: g.first.color_key, total: fromSatang(g.satang) }));
}

const toGroupRow = (g: ReturnType<typeof group>[number]): GroupRow =>
  ({ key: g.key, label: g.label, total: fromSatang(g.satang), count: g.count });

/** Extras grouped by trimmed lower-case name; label = most recent spelling. */
export async function extraByName(db: Db, userId: string, start: string, next: string): Promise<GroupRow[]> {
  const rows = await entries(db, userId, 'extra_expenses', monthExtras, [userId, start, next]);
  return group(rows, (e) => e.name.trim().toLowerCase(), (e) => e.name).map(toGroupRow);
}

export async function extraByCategory(db: Db, userId: string, start: string, next: string): Promise<GroupRow[]> {
  const rows = await entries(db, userId, 'extra_expenses', monthExtras, [userId, start, next]);
  return group(rows, (e) => e.category_id, (e) => e.category_name).map(toGroupRow);
}
