import type { Db } from './tx.js';

export interface ProjectRow { id: string; name: string; position: number; created_at: Date; updated_at: Date }
export interface SummaryRow { id: string; name: string; card_count: number; done_count: number; created_at: Date; updated_at: Date }
export interface ColumnRow { id: string; name: string; color: string | null; position: number }
export interface FieldRow { id: string; name: string; type: 'text' | 'number' | 'date' | 'link'; position: number }
export interface CardRow {
  id: string; column_id: string; title: string; description: string; priority: string | null;
  due_date: string | null; color: string | null; tags: string[]; field_values: Record<string, string>;
  position: number; created_at: Date; updated_at: Date;
}
export interface NewCard {
  id: string; columnId: string; title: string; description: string; priority: string | null;
  dueDate: string | null; color: string | null; tags: string[]; fieldValues: Record<string, string>; position: number;
}

const P = 'id, name, position, created_at, updated_at';
const CARD = `id, column_id, title, description, priority, to_char(due_date, 'YYYY-MM-DD') AS due_date, color,
  tags, field_values, position, created_at, updated_at`;

export async function listSummaries(db: Db, userId: string): Promise<SummaryRow[]> {
  return (await db.query<SummaryRow>(
    `SELECT p.id, p.name, p.created_at, p.updated_at,
            (SELECT count(*)::int FROM board_cards c WHERE c.project_id = p.id) AS card_count,
            (SELECT count(*)::int FROM board_cards c WHERE c.column_id =
               (SELECT id FROM board_columns WHERE project_id = p.id ORDER BY position DESC LIMIT 1)) AS done_count
       FROM board_projects p WHERE p.user_id = $1 ORDER BY p.position, p.id`, [userId],
  )).rows;
}
export async function countProjects(db: Db, userId: string): Promise<number> {
  return (await db.query('SELECT count(*)::int AS c FROM board_projects WHERE user_id = $1', [userId])).rows[0].c;
}
export async function getProject(db: Db, userId: string, id: string): Promise<ProjectRow | null> {
  return (await db.query<ProjectRow>(`SELECT ${P} FROM board_projects WHERE id = $1 AND user_id = $2`, [id, userId])).rows[0] ?? null;
}
/** Row-locks the project so order-touching writes on it serialize (B4). */
export async function lockProject(db: Db, userId: string, id: string): Promise<ProjectRow | null> {
  return (await db.query<ProjectRow>(`SELECT ${P} FROM board_projects WHERE id = $1 AND user_id = $2 FOR UPDATE`, [id, userId])).rows[0] ?? null;
}
export async function insertProject(db: Db, userId: string, id: string, name: string): Promise<void> {
  await db.query(
    `INSERT INTO board_projects (id, user_id, name, position)
     VALUES ($1, $2, $3, (SELECT coalesce(max(position), -1) + 1 FROM board_projects WHERE user_id = $2))`,
    [id, userId, name],
  );
}
export async function touchProject(db: Db, id: string, name?: string): Promise<void> {
  await db.query('UPDATE board_projects SET name = coalesce($2, name), updated_at = now() WHERE id = $1', [id, name ?? null]);
}
export async function deleteProject(db: Db, userId: string, id: string): Promise<boolean> {
  return (await db.query('DELETE FROM board_projects WHERE id = $1 AND user_id = $2', [id, userId])).rowCount === 1;
}

export async function columnsOf(db: Db, projectId: string): Promise<ColumnRow[]> {
  return (await db.query<ColumnRow>('SELECT id, name, color, position FROM board_columns WHERE project_id = $1 ORDER BY position, id', [projectId])).rows;
}
export async function fieldsOf(db: Db, projectId: string): Promise<FieldRow[]> {
  return (await db.query<FieldRow>('SELECT id, name, type, position FROM board_fields WHERE project_id = $1 ORDER BY position, id', [projectId])).rows;
}
/** Ordered by (column position, card position). */
export async function cardsOf(db: Db, projectId: string): Promise<CardRow[]> {
  return (await db.query<CardRow>(
    `SELECT c.id, c.column_id, c.title, c.description, c.priority, to_char(c.due_date, 'YYYY-MM-DD') AS due_date, c.color,
            c.tags, c.field_values, c.position, c.created_at, c.updated_at
       FROM board_cards c JOIN board_columns k ON k.id = c.column_id AND k.project_id = c.project_id
      WHERE c.project_id = $1 ORDER BY k.position, c.position, c.id`, [projectId],
  )).rows;
}
export async function getCard(db: Db, projectId: string, id: string): Promise<CardRow | null> {
  return (await db.query<CardRow>(`SELECT ${CARD} FROM board_cards WHERE id = $1 AND project_id = $2`, [id, projectId])).rows[0] ?? null;
}
export async function countCards(db: Db, projectId: string): Promise<number> {
  return (await db.query('SELECT count(*)::int AS c FROM board_cards WHERE project_id = $1', [projectId])).rows[0].c;
}
export async function cardIdsIn(db: Db, projectId: string, columnId: string): Promise<string[]> {
  return (await db.query<{ id: string }>(
    'SELECT id FROM board_cards WHERE project_id = $1 AND column_id = $2 ORDER BY position, id', [projectId, columnId],
  )).rows.map((r) => r.id);
}

export async function insertColumn(db: Db, projectId: string, c: { id: string; name: string; color: string | null; position: number }): Promise<void> {
  await db.query('INSERT INTO board_columns (id, project_id, name, color, position) VALUES ($1, $2, $3, $4, $5)',
    [c.id, projectId, c.name, c.color, c.position]);
}
export async function updateColumn(db: Db, projectId: string, c: { id: string; name: string; color: string | null; position: number }): Promise<void> {
  await db.query('UPDATE board_columns SET name = $3, color = $4, position = $5 WHERE id = $1 AND project_id = $2',
    [c.id, projectId, c.name, c.color, c.position]);
}
export async function deleteColumns(db: Db, projectId: string, ids: string[]): Promise<void> {
  if (ids.length) await db.query('DELETE FROM board_columns WHERE project_id = $1 AND id = ANY($2::uuid[])', [projectId, ids]);
}
export async function insertField(db: Db, projectId: string, f: { id: string; name: string; type: string; position: number }): Promise<void> {
  await db.query('INSERT INTO board_fields (id, project_id, name, type, position) VALUES ($1, $2, $3, $4, $5)',
    [f.id, projectId, f.name, f.type, f.position]);
}
export async function updateField(db: Db, projectId: string, f: { id: string; name: string; type: string; position: number }): Promise<void> {
  await db.query('UPDATE board_fields SET name = $3, type = $4, position = $5 WHERE id = $1 AND project_id = $2',
    [f.id, projectId, f.name, f.type, f.position]);
}
export async function deleteFields(db: Db, projectId: string, ids: string[]): Promise<void> {
  if (ids.length) await db.query('DELETE FROM board_fields WHERE project_id = $1 AND id = ANY($2::uuid[])', [projectId, ids]);
}

/** Batch insert (one statement, also used for a single card). */
export async function insertCards(db: Db, projectId: string, cards: NewCard[]): Promise<void> {
  if (!cards.length) return;
  await db.query(
    `INSERT INTO board_cards (id, project_id, column_id, title, description, priority, due_date, color, tags, field_values, position)
     SELECT id, $1, column_id, title, description, priority, due_date, color, tags::jsonb, field_values::jsonb, position
       FROM unnest($2::uuid[], $3::uuid[], $4::text[], $5::text[], $6::text[], $7::date[], $8::text[], $9::text[], $10::text[], $11::int[])
         AS t(id, column_id, title, description, priority, due_date, color, tags, field_values, position)`,
    [projectId, cards.map((c) => c.id), cards.map((c) => c.columnId), cards.map((c) => c.title), cards.map((c) => c.description),
      cards.map((c) => c.priority), cards.map((c) => c.dueDate), cards.map((c) => c.color),
      cards.map((c) => JSON.stringify(c.tags)), cards.map((c) => JSON.stringify(c.fieldValues)), cards.map((c) => c.position)],
  );
}
export async function updateCardContent(db: Db, id: string, c: Omit<NewCard, 'id' | 'columnId' | 'position'>): Promise<void> {
  await db.query(
    `UPDATE board_cards SET title = $2, description = $3, priority = $4, due_date = $5, color = $6,
            tags = $7::jsonb, field_values = $8::jsonb, updated_at = now() WHERE id = $1`,
    [id, c.title, c.description, c.priority, c.dueDate, c.color, JSON.stringify(c.tags), JSON.stringify(c.fieldValues)],
  );
}
/** Sets column + position of many cards in one statement. */
export async function placeCards(db: Db, items: { id: string; columnId: string; position: number }[]): Promise<void> {
  if (!items.length) return;
  await db.query(
    `UPDATE board_cards b SET column_id = v.column_id, position = v.position
       FROM unnest($1::uuid[], $2::uuid[], $3::int[]) AS v(id, column_id, position) WHERE b.id = v.id`,
    [items.map((i) => i.id), items.map((i) => i.columnId), items.map((i) => i.position)],
  );
}
export async function setFieldValues(db: Db, items: { id: string; values: Record<string, string> }[]): Promise<void> {
  if (!items.length) return;
  await db.query(
    `UPDATE board_cards b SET field_values = v.fv::jsonb, updated_at = now()
       FROM unnest($1::uuid[], $2::text[]) AS v(id, fv) WHERE b.id = v.id`,
    [items.map((i) => i.id), items.map((i) => JSON.stringify(i.values))],
  );
}
export async function deleteCard(db: Db, id: string): Promise<void> {
  await db.query('DELETE FROM board_cards WHERE id = $1', [id]);
}
