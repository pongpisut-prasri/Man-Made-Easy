import { randomUUID } from 'node:crypto';
import type { Section } from '../schemas/agents.schemas.js';
import type { Db } from './tx.js';

export interface AgentRow {
  id: string;
  name: string;
  description: string;
  sections: Section[];
  created_at: Date;
  updated_at: Date;
}
export interface AgentListRow {
  id: string;
  name: string;
  description: string;
  section_types: string[];
  created_at: Date;
  updated_at: Date;
}

const COLS = 'id, name, description, sections, created_at, updated_at';

export async function list(db: Db, userId: string, q?: string): Promise<AgentListRow[]> {
  const r = await db.query<AgentListRow>(
    `SELECT id, name, description, created_at, updated_at,
            (SELECT coalesce(jsonb_agg(e.t->'type' ORDER BY e.ord), '[]'::jsonb)
               FROM jsonb_array_elements(sections) WITH ORDINALITY AS e(t, ord)) AS section_types
       FROM agents a
      WHERE user_id = $1 AND ($2::text IS NULL OR name ILIKE '%' || $2 || '%')
      ORDER BY created_at DESC, id DESC`,
    [userId, q ? q.replace(/[\\%_]/g, '\\$&') : null], // escape LIKE wildcards (backslash is the default escape)
  );
  return r.rows;
}

export async function count(db: Db, userId: string): Promise<number> {
  const r = await db.query('SELECT count(*)::int AS c FROM agents WHERE user_id = $1', [userId]);
  return r.rows[0].c;
}

export async function get(db: Db, userId: string, id: string): Promise<AgentRow | null> {
  const r = await db.query<AgentRow>(`SELECT ${COLS} FROM agents WHERE id = $1 AND user_id = $2`, [id, userId]);
  return r.rows[0] ?? null;
}

type Input = { name: string; description: string; sections: Section[] };

/** Throws pg 23505 on a duplicate (user_id, name). */
export async function insert(db: Db, userId: string, a: Input): Promise<AgentRow> {
  const r = await db.query<AgentRow>(
    `INSERT INTO agents (id, user_id, name, description, sections, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, now(), now()) RETURNING ${COLS}`,
    [randomUUID(), userId, a.name, a.description, JSON.stringify(a.sections)],
  );
  return r.rows[0];
}

/** Full replace. Throws pg 23505 on a name clash; null when not found / not owned. */
export async function update(db: Db, userId: string, id: string, a: Input): Promise<AgentRow | null> {
  const r = await db.query<AgentRow>(
    `UPDATE agents SET name = $3, description = $4, sections = $5::jsonb, updated_at = now()
      WHERE id = $1 AND user_id = $2 RETURNING ${COLS}`,
    [id, userId, a.name, a.description, JSON.stringify(a.sections)],
  );
  return r.rows[0] ?? null;
}

export async function remove(db: Db, userId: string, id: string): Promise<boolean> {
  const r = await db.query('DELETE FROM agents WHERE id = $1 AND user_id = $2', [id, userId]);
  return r.rowCount === 1;
}
