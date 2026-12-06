import type { Db } from './tx.js';

export interface CategoryTotalRow { id: string | null; name: string | null; color_key: string | null; total: string }

/** Active fixed costs (once each) + the month's extras, grouped by category. id NULL = uncategorized. */
export async function spendingByCategory(db: Db, userId: string, start: string, next: string): Promise<CategoryTotalRow[]> {
  const r = await db.query<CategoryTotalRow>(
    `SELECT c.id, c.name, c.color_key, SUM(t.amount)::text AS total
       FROM (SELECT category_id, amount FROM fixed_costs WHERE user_id = $1 AND is_active
             UNION ALL
             SELECT category_id, amount FROM extra_expenses WHERE user_id = $1 AND spent_on >= $2::date AND spent_on < $3::date) t
       LEFT JOIN expense_categories c ON c.id = t.category_id AND c.user_id = $1
      GROUP BY c.id, c.name, c.color_key
     HAVING SUM(t.amount) > 0
      ORDER BY SUM(t.amount) DESC, c.name ASC NULLS LAST`,
    [userId, start, next],
  );
  return r.rows;
}

export interface GroupRow { key: string | null; label: string | null; total: string; count: number }

/** Extras grouped by lower(btrim(name)); label = most recent spelling. */
export async function extraByName(db: Db, userId: string, start: string, next: string): Promise<GroupRow[]> {
  const r = await db.query<GroupRow>(
    `SELECT lower(btrim(name)) AS key,
            (array_agg(name ORDER BY spent_on DESC, created_at DESC, id DESC))[1] AS label,
            SUM(amount)::text AS total, count(*)::int AS count
       FROM extra_expenses WHERE user_id = $1 AND spent_on >= $2::date AND spent_on < $3::date
      GROUP BY lower(btrim(name))
     HAVING SUM(amount) > 0
      ORDER BY SUM(amount) DESC, 2 ASC`,
    [userId, start, next],
  );
  return r.rows;
}

export async function extraByCategory(db: Db, userId: string, start: string, next: string): Promise<GroupRow[]> {
  const r = await db.query<GroupRow>(
    `SELECT c.id::text AS key, c.name AS label, SUM(e.amount)::text AS total, count(*)::int AS count
       FROM extra_expenses e LEFT JOIN expense_categories c ON c.id = e.category_id AND c.user_id = $1
      WHERE e.user_id = $1 AND e.spent_on >= $2::date AND e.spent_on < $3::date
      GROUP BY c.id, c.name
     HAVING SUM(e.amount) > 0
      ORDER BY SUM(e.amount) DESC, c.name ASC NULLS LAST`,
    [userId, start, next],
  );
  return r.rows;
}
