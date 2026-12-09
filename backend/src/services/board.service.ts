import { randomUUID } from 'node:crypto';
import { pool } from '../db/pool.js';
import * as repo from '../repositories/board.repo.js';
import { withTx, type Db } from '../repositories/tx.js';
import type { BoardImport, CardCreate, CardMove, CardUpdate, ProjectCreate, ProjectUpdate } from '../schemas/board.schemas.js';
import { AppError, type ErrorDetail } from '../utils/AppError.js';
import {
  MAX_CARDS, MAX_PROJECTS, appendTo, computeMove, normalizeFieldValues, orphanCardOrder,
  pruneValuesForType, renumber, withoutCard,
} from './board.logic.js';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Not found');
const invalid = (field: string, message: string) => new AppError(422, 'VALIDATION_ERROR', 'Invalid request', [{ field, message }]);
const limit = (what: string) => new AppError(422, 'LIMIT_REACHED', `Limit reached for ${what}`);

// ---------- views ----------
const cardView = (r: repo.CardRow) => ({
  id: r.id, columnId: r.column_id, position: r.position, title: r.title, description: r.description,
  priority: r.priority, dueDate: r.due_date, color: r.color, tags: r.tags, fieldValues: r.field_values,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

async function loadBoard(db: Db, p: repo.ProjectRow) {
  const [columns, fields, cards] = await Promise.all([repo.columnsOf(db, p.id), repo.fieldsOf(db, p.id), repo.cardsOf(db, p.id)]);
  const last = columns[columns.length - 1]; // B5: the last column means "done"
  return {
    id: p.id, name: p.name, createdAt: p.created_at, updatedAt: p.updated_at,
    columns, fields, cards: cards.map(cardView),
    progress: { done: cards.filter((c) => c.column_id === last?.id).length, total: cards.length },
  };
}

// ---------- projects ----------
export async function listProjects(userId: string) {
  return (await repo.listSummaries(pool, userId)).map((s) => ({
    id: s.id, name: s.name, cardCount: s.card_count, doneCount: s.done_count, createdAt: s.created_at, updatedAt: s.updated_at,
  }));
}

/** Inserts project + columns + fields. Returns the new column/field ids in request order. */
async function insertProjectTree(
  db: Db, userId: string, input: { name: string; columns: { name: string; color: string | null }[]; fields: { name: string; type: string }[] },
) {
  const id = randomUUID();
  await repo.insertProject(db, userId, id, input.name);
  const columnIds: string[] = [];
  for (const [position, c] of input.columns.entries()) {
    const cid = randomUUID(); columnIds.push(cid);
    await repo.insertColumn(db, id, { id: cid, name: c.name, color: c.color, position });
  }
  const fieldIds: string[] = [];
  for (const [position, f] of input.fields.entries()) {
    const fid = randomUUID(); fieldIds.push(fid);
    await repo.insertField(db, id, { id: fid, name: f.name, type: f.type, position });
  }
  return { id, columnIds, fieldIds };
}

export async function createProject(userId: string, input: ProjectCreate) {
  return withTx(async (db) => {
    if ((await repo.countProjects(db, userId)) >= MAX_PROJECTS) throw limit('projects');
    const { id } = await insertProjectTree(db, userId, input);
    return loadBoard(db, (await repo.getProject(db, userId, id))!);
  });
}

export async function getBoard(userId: string, id: string) {
  const p = await repo.getProject(pool, userId, id);
  if (!p) throw notFound();
  return loadBoard(pool, p);
}

export async function deleteProject(userId: string, id: string) {
  if (!(await repo.deleteProject(pool, userId, id))) throw notFound();
}

/** Every given id must exist in `existing` and appear once, else 422 `<key>.<i>.id`. */
function resolveIds(items: { id?: string }[], existing: Set<string>, key: string): string[] {
  const seen = new Set<string>();
  return items.map((it, i) => {
    if (it.id === undefined) return randomUUID();
    if (!existing.has(it.id) || seen.has(it.id)) throw invalid(`${key}.${i}.id`, 'unknown or duplicate id');
    seen.add(it.id);
    return it.id;
  });
}

export async function updateProject(userId: string, id: string, input: ProjectUpdate) {
  return withTx(async (db) => {
    const p = await repo.lockProject(db, userId, id);
    if (!p) throw notFound();
    const [oldCols, oldFields, cards] = await Promise.all([repo.columnsOf(db, id), repo.fieldsOf(db, id), repo.cardsOf(db, id)]);

    const colIds = resolveIds(input.columns, new Set(oldCols.map((c) => c.id)), 'columns');
    const fieldIds = resolveIds(input.fields, new Set(oldFields.map((f) => f.id)), 'fields');
    const oldColIds = new Set(oldCols.map((c) => c.id));

    // columns: upsert, then move orphan cards to the new first column, then delete
    for (const [position, c] of input.columns.entries()) {
      const row = { id: colIds[position], name: c.name, color: c.color, position };
      await (oldColIds.has(row.id) ? repo.updateColumn(db, id, row) : repo.insertColumn(db, id, row));
    }
    const removedCols = oldCols.filter((c) => !colIds.includes(c.id)).map((c) => c.id);
    if (removedCols.length) {
      const orphans = orphanCardOrder(oldCols, cards.map((c) => ({ id: c.id, columnId: c.column_id, position: c.position })), removedCols);
      const first = colIds[0];
      const keep = cards.filter((c) => c.column_id === first).map((c) => c.id);
      await repo.placeCards(db, renumber([...keep, ...orphans]).map((u) => ({ ...u, columnId: first })));
      await repo.deleteColumns(db, id, removedCols);
    }

    // fields: upsert/delete, then strip deleted keys and prune values invalid for a changed type
    const oldType = new Map(oldFields.map((f) => [f.id, f.type]));
    const changed = input.fields.flatMap((f, i) => (oldType.has(fieldIds[i]) && oldType.get(fieldIds[i]) !== f.type ? [{ id: fieldIds[i], type: f.type }] : []));
    const removedFields = oldFields.filter((f) => !fieldIds.includes(f.id)).map((f) => f.id);
    for (const [position, f] of input.fields.entries()) {
      const row = { id: fieldIds[position], name: f.name, type: f.type, position };
      await (oldType.has(row.id) ? repo.updateField(db, id, row) : repo.insertField(db, id, row));
    }
    await repo.deleteFields(db, id, removedFields);
    if (removedFields.length || changed.length) {
      const edits: { id: string; values: Record<string, string> }[] = [];
      for (const c of cards) {
        let v = c.field_values;
        for (const fid of removedFields) { const { [fid]: _d, ...rest } = v; v = rest; }
        for (const f of changed) v = pruneValuesForType(f.type, v, f.id);
        if (Object.keys(v).length !== Object.keys(c.field_values).length) edits.push({ id: c.id, values: v });
      }
      await repo.setFieldValues(db, edits);
    }

    await repo.touchProject(db, id, input.name);
    return loadBoard(db, (await repo.getProject(db, userId, id))!);
  });
}

// ---------- cards ----------
type CardBody = Omit<CardCreate, 'columnId'>;

/** Validates columnId + fieldValues against the project; returns the cleaned card content. */
async function prepareCard(db: Db, projectId: string, input: CardCreate | CardUpdate) {
  const [columns, fields] = await Promise.all([repo.columnsOf(db, projectId), repo.fieldsOf(db, projectId)]);
  if (!columns.some((c) => c.id === input.columnId)) throw invalid('columnId', 'column not in this project');
  const { values, errors } = normalizeFieldValues(fields, input.fieldValues);
  if (errors.length) throw new AppError(422, 'VALIDATION_ERROR', 'Invalid request', errors);
  const { columnId: _c, ...rest } = input;
  return { ...(rest as CardBody), fieldValues: values };
}

async function lockedProject(db: Db, userId: string, id: string) {
  const p = await repo.lockProject(db, userId, id);
  if (!p) throw notFound();
  return p;
}
const fresh = async (db: Db, projectId: string, id: string) => cardView((await repo.getCard(db, projectId, id))!);

export async function createCard(userId: string, projectId: string, input: CardCreate) {
  return withTx(async (db) => {
    await lockedProject(db, userId, projectId);
    const body = await prepareCard(db, projectId, input);
    if ((await repo.countCards(db, projectId)) >= MAX_CARDS) throw limit('cards');
    const position = (await repo.cardIdsIn(db, projectId, input.columnId)).length;
    const id = randomUUID();
    await repo.insertCards(db, projectId, [{ id, columnId: input.columnId, position, ...body }]);
    return fresh(db, projectId, id);
  });
}

export async function updateCard(userId: string, projectId: string, cardId: string, input: CardUpdate) {
  return withTx(async (db) => {
    await lockedProject(db, userId, projectId);
    const card = await repo.getCard(db, projectId, cardId);
    if (!card) throw notFound();
    const body = await prepareCard(db, projectId, input);
    await repo.updateCardContent(db, cardId, body);
    if (card.column_id !== input.columnId) {
      const [from, to] = await Promise.all([repo.cardIdsIn(db, projectId, card.column_id), repo.cardIdsIn(db, projectId, input.columnId)]);
      await repo.placeCards(db, [
        ...renumber(withoutCard(from, cardId)).map((u) => ({ ...u, columnId: card.column_id })),
        ...renumber(appendTo(to, cardId)).map((u) => ({ ...u, columnId: input.columnId })),
      ]);
    }
    return fresh(db, projectId, cardId);
  });
}

export async function moveCard(userId: string, projectId: string, cardId: string, input: CardMove) {
  return withTx(async (db) => {
    await lockedProject(db, userId, projectId);
    const card = await repo.getCard(db, projectId, cardId);
    if (!card) throw notFound();
    if (!(await repo.columnsOf(db, projectId)).some((c) => c.id === input.columnId)) throw invalid('columnId', 'column not in this project');
    const target = await repo.cardIdsIn(db, projectId, input.columnId);
    const move = computeMove(target, cardId, input.index);
    if (!move) throw invalid('index', 'index out of range');
    if (!move.noop || card.column_id !== input.columnId) {
      const sourceRest = card.column_id === input.columnId ? []
        : renumber(withoutCard(await repo.cardIdsIn(db, projectId, card.column_id), cardId)).map((u) => ({ ...u, columnId: card.column_id }));
      await repo.placeCards(db, [...sourceRest, ...renumber(move.order).map((u) => ({ ...u, columnId: input.columnId }))]);
    }
    return fresh(db, projectId, cardId);
  });
}

export async function deleteCard(userId: string, projectId: string, cardId: string) {
  await withTx(async (db) => {
    await lockedProject(db, userId, projectId);
    const card = await repo.getCard(db, projectId, cardId);
    if (!card) throw notFound();
    await repo.deleteCard(db, cardId);
    const rest = withoutCard(await repo.cardIdsIn(db, projectId, card.column_id), cardId);
    await repo.placeCards(db, renumber(rest).map((u) => ({ ...u, columnId: card.column_id })));
  });
}

// ---------- import (P2) ----------
export async function importBoards(userId: string, input: BoardImport) {
  return withTx(async (db) => {
    if ((await repo.countProjects(db, userId)) + input.projects.length > MAX_PROJECTS) throw limit('projects');
    const ids: string[] = [];
    for (const [pi, proj] of input.projects.entries()) {
      const { id, columnIds, fieldIds } = await insertProjectTree(db, userId, proj);
      const colMap = new Map(proj.columns.map((c, i) => [c.clientId, columnIds[i]]));
      const fieldMap = new Map(proj.fields.map((f, i) => [f.clientId, fieldIds[i]]));
      const fieldLike = proj.fields.map((f, i) => ({ id: fieldIds[i], type: f.type }));
      const counters = new Map<string, number>();
      const cards: repo.NewCard[] = proj.cards.map((c, ci) => {
        const at = `projects.${pi}.cards.${ci}`;
        const columnId = colMap.get(c.columnClientId);
        if (!columnId) throw invalid(`${at}.columnClientId`, 'unknown columnClientId');
        const mapped: Record<string, string> = {};
        const errs: ErrorDetail[] = [];
        for (const [k, v] of Object.entries(c.fieldValues)) {
          const fid = fieldMap.get(k);
          if (fid) mapped[fid] = v; else errs.push({ field: `${at}.fieldValues.${k}`, message: 'unknown field clientId' });
        }
        const { values, errors } = normalizeFieldValues(fieldLike, mapped);
        errs.push(...errors.map((e) => ({ field: `${at}.fieldValues`, message: e.message })));
        if (errs.length) throw new AppError(422, 'VALIDATION_ERROR', 'Invalid request', errs);
        const position = counters.get(columnId) ?? 0;
        counters.set(columnId, position + 1);
        return { id: randomUUID(), columnId, position, title: c.title, description: c.description, priority: c.priority,
          dueDate: c.dueDate, color: c.color, tags: c.tags, fieldValues: values };
      });
      await repo.insertCards(db, id, cards);
      ids.push(id);
    }
    const projects = [];
    for (const id of ids) projects.push(await loadBoard(db, (await repo.getProject(db, userId, id))!));
    return { projects };
  });
}
