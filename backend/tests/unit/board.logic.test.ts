import { describe, expect, it } from 'vitest';
import {
  appendTo, computeMove, isRealDate, normalizeFieldValues, normalizeTags, orphanCardOrder,
  pruneValuesForType, renumber, validateFieldValue, valueSatisfiesType, withoutCard,
} from '../../src/services/board.logic.js';
import { cardCreate, cardMove, projectCreate, projectUpdate, boardImport } from '../../src/schemas/board.schemas.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

describe('validateFieldValue', () => {
  it('number: digits with sign/decimals/exponent only', () => {
    for (const v of ['5', '-5', '+5.5', '.5', '5.', '1e3', '1.5E-3']) expect(validateFieldValue('number', v), v).toBe(true);
    for (const v of ['abc', '1,000', '1e', '0x10', 'NaN', 'Infinity', '1e999', '5 baht']) expect(validateFieldValue('number', v), v).toBe(false);
  });
  it('date: real calendar dates only', () => {
    expect(validateFieldValue('date', '2026-02-28')).toBe(true);
    expect(validateFieldValue('date', '2028-02-29')).toBe(true);
    expect(validateFieldValue('date', '2026-02-30')).toBe(false);
    expect(validateFieldValue('date', '2026-13-01')).toBe(false);
    expect(validateFieldValue('date', '2026-1-1')).toBe(false);
    expect(isRealDate('2026-12-01')).toBe(true);
  });
  it('link: http/https only', () => {
    expect(validateFieldValue('link', 'https://example.com/a?b=1')).toBe(true);
    expect(validateFieldValue('link', 'http://example.com')).toBe(true);
    for (const v of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x.com', 'example.com', 'file:///etc/passwd']) {
      expect(validateFieldValue('link', v), v).toBe(false);
    }
  });
  it('text: anything but NUL / lone surrogates', () => {
    expect(validateFieldValue('text', 'สวัสดี 😀')).toBe(true);
    expect(validateFieldValue('text', 'a\u0000b')).toBe(false);
    expect(validateFieldValue('text', 'a\uD800b')).toBe(false);
  });
  it('valueSatisfiesType is the same check (type-change pruning)', () => {
    expect(valueSatisfiesType('number', 'abc')).toBe(false);
    expect(pruneValuesForType('number', { f: 'abc', g: 'x' }, 'f')).toEqual({ g: 'x' });
    expect(pruneValuesForType('number', { f: '12' }, 'f')).toEqual({ f: '12' });
  });
});

describe('normalizeFieldValues', () => {
  const fields = [{ id: 'n', type: 'number' as const }, { id: 't', type: 'text' as const }];
  it('drops empty strings, trims, keeps valid', () => {
    expect(normalizeFieldValues(fields, { n: ' 5 ', t: '   ' })).toEqual({ values: { n: '5' }, errors: [] });
  });
  it('reports unknown keys and invalid values with dotted path', () => {
    const r = normalizeFieldValues(fields, { n: 'abc', zzz: 'x' });
    expect(r.errors.map((e) => e.field).sort()).toEqual(['fieldValues.n', 'fieldValues.zzz']);
    expect(r.values).toEqual({});
  });
});

describe('normalizeTags', () => {
  it('strips #, trims, dedupes case-sensitively keeping first, keeps order', () => {
    expect(normalizeTags(['#a', 'a', ' #b ', 'A', '##c', '#'])).toEqual(['a', 'b', 'A', 'c']);
  });
});

describe('computeMove', () => {
  const col = ['a', 'b', 'c'];
  it('moves inside the same column (index = final position)', () => {
    expect(computeMove(col, 'a', 2)?.order).toEqual(['b', 'c', 'a']);
    expect(computeMove(col, 'c', 0)?.order).toEqual(['c', 'a', 'b']);
    expect(computeMove(col, 'b', 0)?.order).toEqual(['b', 'a', 'c']);
  });
  it('same place is a no-op', () => {
    expect(computeMove(col, 'b', 1)).toEqual({ order: col, noop: true });
    expect(computeMove(col, 'b', 0)?.noop).toBe(false);
  });
  it('moves into another column (moved id not present)', () => {
    expect(computeMove(['x', 'y'], 'a', 0)?.order).toEqual(['a', 'x', 'y']);
    expect(computeMove(['x', 'y'], 'a', 2)?.order).toEqual(['x', 'y', 'a']);
    expect(computeMove([], 'a', 0)).toEqual({ order: ['a'], noop: false });
  });
  it('rejects out of range / non-integer index', () => {
    expect(computeMove(col, 'a', 3)).toBeNull(); // n = 2 without the moved card
    expect(computeMove(['x'], 'a', 2)).toBeNull();
    expect(computeMove(col, 'a', -1)).toBeNull();
    expect(computeMove(col, 'a', 0.5)).toBeNull();
  });
});

describe('renumber / append / withoutCard', () => {
  it('gives dense 0..n-1 positions', () => {
    expect(renumber(['x', 'y', 'z'])).toEqual([{ id: 'x', position: 0 }, { id: 'y', position: 1 }, { id: 'z', position: 2 }]);
    expect(renumber([])).toEqual([]);
  });
  it('removes and appends', () => {
    expect(withoutCard(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
    expect(appendTo(['a', 'b'], 'x')).toEqual(['a', 'b', 'x']);
    expect(appendTo(['a', 'b'], 'a')).toEqual(['b', 'a']);
  });
});

describe('orphanCardOrder', () => {
  it('orders by old column position, then card position', () => {
    const cols = [{ id: 'c1', position: 0 }, { id: 'c2', position: 1 }, { id: 'c3', position: 2 }];
    const cards = [
      { id: 'k1', columnId: 'c3', position: 0 }, { id: 'k2', columnId: 'c2', position: 1 },
      { id: 'k3', columnId: 'c2', position: 0 }, { id: 'k4', columnId: 'c1', position: 0 },
    ];
    expect(orphanCardOrder(cols, cards, ['c2', 'c3'])).toEqual(['k3', 'k2', 'k1']);
    expect(orphanCardOrder(cols, cards, [])).toEqual([]);
  });
});

describe('schemas', () => {
  const col = { name: 'x'.repeat(5000) };
  it('column name has no max; project name capped at 40', () => {
    expect(projectCreate.safeParse({ name: 'p', columns: [col] }).success).toBe(true);
    expect(projectCreate.safeParse({ name: 'p'.repeat(41), columns: [col] }).success).toBe(false);
  });
  it('POST forbids ids, PUT allows them; 0 columns rejected; colour lower-cased', () => {
    expect(projectCreate.safeParse({ name: 'p', columns: [{ id: U1, name: 'a' }] }).success).toBe(false);
    expect(projectUpdate.safeParse({ name: 'p', columns: [{ id: U1, name: 'a' }] }).success).toBe(true);
    expect(projectCreate.safeParse({ name: 'p', columns: [] }).success).toBe(false);
    expect(projectCreate.parse({ name: 'p', columns: [{ name: 'a', color: '#AABBCC' }] }).columns[0]?.color).toBe('#aabbcc');
    expect(projectCreate.safeParse({ name: 'p', columns: [{ name: 'a', color: 'red' }] }).success).toBe(false);
    expect(projectCreate.safeParse({ name: 'p', columns: [{ name: 'a' }], userId: U1 }).success).toBe(false);
  });
  it('card defaults, tag normalisation, caps, dates', () => {
    const base = { columnId: U1, title: ' t ' };
    expect(cardCreate.parse(base)).toMatchObject({ title: 't', description: '', priority: null, dueDate: null, color: null, tags: [], fieldValues: {} });
    expect(cardCreate.parse({ ...base, tags: ['#a', 'a', 'b'] }).tags).toEqual(['a', 'b']);
    expect(cardCreate.safeParse({ ...base, tags: 'abcdefghi'.split('').map((t) => t) }).success).toBe(false); // 9 distinct
    expect(cardCreate.safeParse({ ...base, tags: ['a,b'] }).success).toBe(false);
    expect(cardCreate.safeParse({ ...base, dueDate: '2026-02-30' }).success).toBe(false);
    expect(cardCreate.safeParse({ ...base, dueDate: '2026-02-28' }).success).toBe(true);
    expect(cardCreate.safeParse({ ...base, title: 'a'.repeat(81) }).success).toBe(false);
    expect(cardCreate.safeParse({ ...base, description: 'a'.repeat(501) }).success).toBe(false);
    expect(cardCreate.safeParse({ ...base, title: 'a\u0000' }).success).toBe(false);
    expect(cardCreate.safeParse({ ...base, fieldValues: { notauuid: 'x' } }).success).toBe(false);
    expect(cardCreate.safeParse({ ...base, fieldValues: { [U2]: 'x'.repeat(501) } }).success).toBe(false);
    expect(cardCreate.safeParse({ ...base, id: U1 }).success).toBe(false);
  });
  it('move and import', () => {
    expect(cardMove.safeParse({ columnId: U1, index: 0 }).success).toBe(true);
    expect(cardMove.safeParse({ columnId: U1, index: -1 }).success).toBe(false);
    expect(cardMove.safeParse({ columnId: U1, index: 1.5 }).success).toBe(false);
    expect(cardMove.safeParse({ columnId: U1, index: 0, position: 1 }).success).toBe(false);
    const p = { name: 'p', columns: [{ clientId: 'a', name: 'x' }], cards: [{ columnClientId: 'a', title: 't' }] };
    expect(boardImport.safeParse({ projects: [p] }).success).toBe(true);
    expect(boardImport.safeParse({ projects: [{ ...p, columns: [{ clientId: 'a', name: 'x' }, { clientId: 'a', name: 'y' }] }] }).success).toBe(false);
  });
});
