// Pure helpers for the task board (docs/board-design.md). No I/O.

export const MAX_PROJECTS = 50;
export const MAX_COLUMNS = 20;
export const MAX_FIELDS = 20;
export const MAX_CARDS = 2000;
export const MAX_TAGS = 8;

export const FIELD_TYPES = ['text', 'number', 'date', 'link'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

// NUL (JSONB rejects it) or an unpaired UTF-16 surrogate.
const BAD_CHARS = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
export const hasBadChars = (s: string) => BAD_CHARS.test(s);

/** True for a real calendar date written YYYY-MM-DD (rejects 2026-02-30). */
export function isRealDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

const NUMBER_RE = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

/** Does one (already non-empty) string satisfy a field type? Does not trim. */
export function validateFieldValue(type: FieldType, value: string): boolean {
  if (hasBadChars(value)) return false;
  switch (type) {
    case 'text': return true;
    case 'number': return NUMBER_RE.test(value) && Number.isFinite(Number(value));
    case 'date': return isRealDate(value);
    case 'link':
      try {
        const p = new URL(value).protocol;
        return p === 'http:' || p === 'https:';
      } catch { return false; }
  }
}

/** Alias used when a field's type changes: stored values that fail are dropped. */
export const valueSatisfiesType = validateFieldValue;

export interface FieldLike { id: string; type: FieldType }
export interface FieldValueError { field: string; message: string }

/**
 * Trim values, drop empty ones, validate the rest against the project's fields.
 * Errors use `field = "fieldValues.<id>"`. Unknown key -> error. Returns the cleaned map even when errors exist.
 */
export function normalizeFieldValues(fields: FieldLike[], values: Record<string, string>) {
  const byId = new Map(fields.map((f) => [f.id, f]));
  const out: Record<string, string> = {};
  const errors: FieldValueError[] = [];
  for (const [id, raw] of Object.entries(values)) {
    const field = byId.get(id);
    if (!field) { errors.push({ field: `fieldValues.${id}`, message: 'unknown field' }); continue; }
    const v = raw.trim();
    if (v === '') continue;
    if (!validateFieldValue(field.type, v)) { errors.push({ field: `fieldValues.${id}`, message: `invalid ${field.type} value` }); continue; }
    out[id] = v;
  }
  return { values: out, errors };
}

/** Keep only the values still valid for `type` (used when a field's type changes). */
export function pruneValuesForType(type: FieldType, values: Record<string, string>, fieldId: string): Record<string, string> {
  const v = values[fieldId];
  if (v === undefined || validateFieldValue(type, v)) return values;
  const { [fieldId]: _drop, ...rest } = values;
  return rest;
}

/** One tag: trim, strip leading '#', trim again. Validity (1-120 chars, no comma) is checked by the schema. */
export const normalizeTag = (t: string) => t.trim().replace(/^#+/, '').trim();

/** Normalise every tag, drop empties, remove case-sensitive duplicates keeping the first, preserve order. */
export const normalizeTags = (tags: string[]): string[] => [...new Set(tags.map(normalizeTag).filter((t) => t !== ''))];

export const normalizeColor = (c: string | null): string | null => (c === null ? null : c.toLowerCase());

export interface PositionUpdate { id: string; position: number }

/** Dense 0..n-1 positions for ids in the given order. */
export const renumber = (ids: string[]): PositionUpdate[] => ids.map((id, position) => ({ id, position }));

/**
 * Move maths. `targetIds` = ordered card ids currently in the target column (may include movedId).
 * `index` = final 0-based position of the card in the target column. Valid range 0..n, n = count excluding movedId.
 * Returns the new order of the target column, or null when index is out of range / not an integer.
 * `noop` = the card was already at that index of that column.
 */
export function computeMove(targetIds: string[], movedId: string, index: number): { order: string[]; noop: boolean } | null {
  const rest = targetIds.filter((id) => id !== movedId);
  if (!Number.isInteger(index) || index < 0 || index > rest.length) return null;
  const order = [...rest.slice(0, index), movedId, ...rest.slice(index)];
  return { order, noop: targetIds.length === order.length && targetIds.every((id, i) => id === order[i]) };
}

/** Order of the source column after a card leaves it (siblings keep order, then renumber). */
export const withoutCard = (ids: string[], cardId: string): string[] => ids.filter((id) => id !== cardId);

/** Append to the end of a column: the new order. */
export const appendTo = (ids: string[], cardId: string): string[] => [...withoutCard(ids, cardId), cardId];

export interface ColumnOrder { id: string; position: number }
export interface CardOrder { id: string; columnId: string; position: number }

/**
 * Cards of deleted columns, in relocation order: old column position, then old card position
 * (ties broken by id so the result is deterministic). They are appended to the new first column.
 */
export function orphanCardOrder(oldColumns: ColumnOrder[], cards: CardOrder[], removedColumnIds: Iterable<string>): string[] {
  const removed = new Set(removedColumnIds);
  const colPos = new Map(oldColumns.map((c) => [c.id, c.position]));
  return cards
    .filter((c) => removed.has(c.columnId))
    .sort((a, b) => (colPos.get(a.columnId)! - colPos.get(b.columnId)!) || (a.position - b.position) || a.id.localeCompare(b.id))
    .map((c) => c.id);
}
