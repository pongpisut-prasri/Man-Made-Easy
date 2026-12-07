import { pool } from '../db/pool.js';
import * as categories from '../repositories/categories.repo.js';
import * as charts from '../repositories/charts.repo.js';
import * as extras from '../repositories/extraExpenses.repo.js';
import { claimSeed } from '../repositories/financeProfile.repo.js';
import { seal, type MoneyTable } from '../repositories/financeCrypto.js';
import * as fixed from '../repositories/fixedCosts.repo.js';
import { buildSet } from '../repositories/sql.js';
import { withTx } from '../repositories/tx.js';
import type {
  CategoryCreate, CategoryPatch, ExtraCreate, ExtraPatch, FixedCreate, FixedPatch,
} from '../schemas/finance.schemas.js';
import { AppError } from '../utils/AppError.js';
import {
  allocatePercent, currentMonth, dueDate, fromSatang, money, monthOf, monthRange, toSatang,
} from './finance.chart.js';

const MAX_CATEGORIES = 50;
const MAX_FIXED = 200;
const MAX_EXTRAS_PER_MONTH = 1000;
const UNCATEGORIZED = 'ไม่ระบุหมวด';
const OTHER = 'อื่นๆ';
const DEFAULTS = ['ที่อยู่อาศัย', 'อาหารและเครื่องดื่ม', 'ช้อปปิ้ง', 'เดินทาง', 'บันเทิง', 'สุขภาพ', 'Subscription', 'NMIXX'];

const notFound = () => new AppError(404, 'NOT_FOUND', 'Not found');
const limitReached = (what: string) => new AppError(422, 'LIMIT_REACHED', `Limit reached for ${what}`);
const fieldError = (field: string, message: string, code = 'VALIDATION_ERROR') =>
  new AppError(422, code, 'Invalid request', [{ field, message }]);

/** DB errors that mean "bad input / duplicate" become 4xx; anything else stays a 500 handled upstream. */
async function pgGuard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === '23505') throw new AppError(409, 'CATEGORY_NAME_TAKEN', 'Category name already exists');
    if (code === '23503' || code === '23514' || code === '22003') throw new AppError(422, 'VALIDATION_ERROR', 'Invalid request');
    throw err;
  }
}

// shortcut: seeded users are cached per process (one PK lookup saved per request); cache is lost on restart, which is harmless.
const seeded = new Set<string>();

/** Lazy, once-per-user default categories, guarded by the finance_profiles marker row. */
export async function ensureSeeded(userId: string): Promise<void> {
  if (seeded.has(userId)) return;
  await withTx(async (tx) => {
    if (!(await claimSeed(tx, userId))) return;
    const base = Date.now();
    for (const [i, name] of DEFAULTS.entries()) {
      await categories.insert(tx, userId, name, `c${i + 1}`, { createdAt: new Date(base + i), skipDuplicate: true });
    }
  });
  seeded.add(userId);
}

async function checkCategory(userId: string, categoryId: string | null | undefined): Promise<void> {
  if (categoryId && !(await categories.exists(pool, userId, categoryId))) {
    throw fieldError('categoryId', 'category not found');
  }
}

/** Columns for a partial update: ciphertext for the fields sent, and their legacy plaintext cleared. */
const sealed = (userId: string, table: MoneyTable, b: { name?: string; amount?: string }) => ({
  ...(b.name !== undefined && { name: null, name_enc: seal(userId, table, 'name', b.name) }),
  ...(b.amount !== undefined && { amount: null, amount_enc: seal(userId, table, 'amount', b.amount) }),
});

// ---------- categories ----------
const toCategory = (r: categories.CategoryRow) => ({
  id: r.id, name: r.name, colorKey: r.color_key, createdAt: r.created_at, updatedAt: r.updated_at,
});

export async function listCategories(userId: string) {
  await ensureSeeded(userId);
  const rows = await categories.list(pool, userId);
  return { items: rows.map((r) => ({ ...toCategory(r), usageCount: r.usage_count })) };
}

export async function createCategory(userId: string, b: CategoryCreate) {
  await ensureSeeded(userId);
  if ((await categories.count(pool, userId)) >= MAX_CATEGORIES) throw limitReached('categories');
  const row = await pgGuard(() => categories.insert(pool, userId, b.name, b.colorKey ?? null));
  return toCategory(row!);
}

export async function updateCategory(userId: string, id: string, b: CategoryPatch) {
  const row = await pgGuard(() => categories.update(pool, userId, id, buildSet({ name: b.name, color_key: b.colorKey }, 3)));
  if (!row) throw notFound();
  return toCategory(row);
}

export async function deleteCategory(userId: string, id: string) {
  if (!(await categories.remove(pool, userId, id))) throw notFound();
}

// ---------- fixed costs ----------
const toCategoryRef = (r: { category_id: string | null; category_name: string | null; category_color_key: string | null }) =>
  r.category_id ? { id: r.category_id, name: r.category_name, colorKey: r.category_color_key } : null;

const toFixed = (r: fixed.FixedCostRow, month: string) => ({
  id: r.id,
  name: r.name,
  dayOfMonth: r.day_of_month,
  amount: money(r.amount),
  categoryId: r.category_id,
  category: toCategoryRef(r),
  isActive: r.is_active,
  dueDate: dueDate(month, r.day_of_month),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function listFixedCosts(userId: string, month = currentMonth()) {
  const [rows, s] = await Promise.all([fixed.list(pool, userId), fixed.summary(pool, userId)]);
  return {
    month,
    items: rows.map((r) => toFixed(r, month)),
    summary: { monthlyTotal: money(s.monthly), yearlyEstimate: money(s.yearly), activeCount: s.active, pausedCount: s.paused },
  };
}

export async function createFixedCost(userId: string, b: FixedCreate) {
  if ((await fixed.count(pool, userId)) >= MAX_FIXED) throw limitReached('fixed costs');
  await checkCategory(userId, b.categoryId);
  const id = await pgGuard(() => fixed.insert(pool, userId, {
    name: b.name, dayOfMonth: b.dayOfMonth, amount: b.amount, categoryId: b.categoryId ?? null, isActive: b.isActive ?? true,
  }));
  return toFixed((await fixed.findById(pool, userId, id))!, currentMonth());
}

export async function updateFixedCost(userId: string, id: string, b: FixedPatch) {
  await checkCategory(userId, b.categoryId);
  const set = buildSet(
    { ...sealed(userId, 'fixed_costs', b), day_of_month: b.dayOfMonth, category_id: b.categoryId, is_active: b.isActive },
    3,
  );
  if (!(await pgGuard(() => fixed.update(pool, userId, id, set)))) throw notFound();
  return toFixed((await fixed.findById(pool, userId, id))!, currentMonth());
}

export async function deleteFixedCost(userId: string, id: string) {
  if (!(await fixed.remove(pool, userId, id))) throw notFound();
}

// ---------- extra expenses ----------
const toExtra = (r: extras.ExtraRow) => ({
  id: r.id,
  name: r.name,
  date: r.spent_on,
  amount: money(r.amount),
  categoryId: r.category_id,
  category: toCategoryRef(r),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function listExtras(userId: string, month = currentMonth()) {
  const { start, next } = monthRange(month);
  const [rows, t] = await Promise.all([
    extras.listByMonth(pool, userId, start, next, MAX_EXTRAS_PER_MONTH),
    extras.totalByMonth(pool, userId, start, next),
  ]);
  return { month, items: rows.map(toExtra), total: money(t.total), count: t.count };
}

async function checkMonthCap(userId: string, date: string, excludeId?: string) {
  const { start, next } = monthRange(monthOf(date));
  if ((await extras.countInMonth(pool, userId, start, next, excludeId)) >= MAX_EXTRAS_PER_MONTH) throw limitReached('extra expenses this month');
}

const guardMonth = (month: string | undefined, date: string) => {
  if (month && monthOf(date) !== month) throw fieldError('date', 'date is not inside month', 'DATE_NOT_IN_MONTH');
};

export async function createExtra(userId: string, b: ExtraCreate) {
  guardMonth(b.month, b.date);
  await checkMonthCap(userId, b.date);
  await checkCategory(userId, b.categoryId);
  const id = await pgGuard(() => extras.insert(pool, userId, {
    name: b.name, date: b.date, amount: b.amount, categoryId: b.categoryId ?? null,
  }));
  return toExtra((await extras.findById(pool, userId, id))!);
}

export async function updateExtra(userId: string, id: string, b: ExtraPatch) {
  const cur = await extras.findById(pool, userId, id);
  if (!cur) throw notFound();
  const date = b.date ?? cur.spent_on;
  guardMonth(b.month, date);
  if (monthOf(date) !== monthOf(cur.spent_on)) await checkMonthCap(userId, date, id);
  await checkCategory(userId, b.categoryId);
  const set = buildSet(
    { ...sealed(userId, 'extra_expenses', b), spent_on: b.date, category_id: b.categoryId },
    3, { spent_on: 'date' },
  );
  if (!(await pgGuard(() => extras.update(pool, userId, id, set)))) throw notFound();
  return toExtra((await extras.findById(pool, userId, id))!);
}

export async function deleteExtra(userId: string, id: string) {
  if (!(await extras.remove(pool, userId, id))) throw notFound();
}

// ---------- charts ----------
export async function spendingByCategory(userId: string, month = currentMonth()) {
  await ensureSeeded(userId);
  const { start, next } = monthRange(month);
  const rows = await charts.spendingByCategory(pool, userId, start, next);
  const sat = rows.map((r) => toSatang(r.total));
  const pct = allocatePercent(rows.map((r, i) => ({ satang: sat[i], label: r.name ?? UNCATEGORIZED })));
  const items = rows.map((r, i) => ({
    categoryId: r.id,
    category: r.id ? r.name : UNCATEGORIZED,
    colorKey: r.color_key,
    total: fromSatang(sat[i]),
    percent: pct[i],
    isUncategorized: r.id === null,
  }));
  const top = items[0] ? { categoryId: items[0].categoryId, category: items[0].category, total: items[0].total, percent: items[0].percent } : null;
  return { month, total: fromSatang(sat.reduce((a, b) => a + b, 0n)), items, top };
}

export async function extraChart(userId: string, month = currentMonth(), groupBy: 'name' | 'category' = 'name') {
  const { start, next } = monthRange(month);
  const rows = groupBy === 'name'
    ? await charts.extraByName(pool, userId, start, next)
    : await charts.extraByCategory(pool, userId, start, next);
  let groups = rows.map((r) => ({
    key: r.key as string | null,
    label: r.label ?? UNCATEGORIZED,
    satang: toSatang(r.total),
    count: r.count,
    isOther: false,
  }));
  if (groups.length > 6) {
    const rest = groups.slice(5);
    groups = [...groups.slice(0, 5), {
      key: null, label: OTHER, satang: rest.reduce((a, g) => a + g.satang, 0n), count: rest.reduce((a, g) => a + g.count, 0), isOther: true,
    }];
  }
  const pct = allocatePercent(groups);
  return {
    month,
    groupBy,
    total: fromSatang(groups.reduce((a, g) => a + g.satang, 0n)),
    items: groups.map((g, i) => ({ key: g.key, label: g.label, total: fromSatang(g.satang), percent: pct[i], count: g.count, isOther: g.isOther })),
  };
}
