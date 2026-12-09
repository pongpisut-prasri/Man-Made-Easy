import { z } from 'zod';
import {
  FIELD_TYPES, MAX_CARDS, MAX_COLUMNS, MAX_FIELDS, MAX_PROJECTS, MAX_TAGS,
  hasBadChars, isRealDate, normalizeTag,
} from '../services/board.logic.js';

const noBad = (s: string) => !hasBadChars(s);
const str = (min: number, max?: number) => {
  const s = z.string().trim().min(min);
  return (max === undefined ? s : s.max(max)).refine(noBad, { message: 'invalid characters' });
};

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((c) => c.toLowerCase()).nullable().default(null);
const type = z.enum(FIELD_TYPES);

const tag = z.string().transform(normalizeTag)
  .pipe(str(1, 120).refine((t) => !t.includes(','), { message: 'no comma in tags' }));
const tags = z.array(tag)
  .transform((a) => [...new Set(a)]) // case-sensitive dedupe, first wins
  .pipe(z.array(z.string()).max(MAX_TAGS))
  .default([]);

const dueDate = z.string().refine(isRealDate, { message: 'must be a real YYYY-MM-DD date' }).nullable().default(null);
const valueStr = z.string().max(500).refine(noBad, { message: 'invalid characters' });
const fieldValues = z.record(z.uuid(), valueStr).default({});

const cardBody = {
  title: str(1, 80),
  description: str(0, 500).default(''),
  priority: z.enum(['low', 'mid', 'high']).nullable().default(null),
  dueDate,
  color,
  tags,
  fieldValues,
};

const columnBody = { name: str(1), color }; // no max length (B10)
const fieldBody = { name: str(1, 30), type };
const projectName = str(1, 40);

// ---- project settings (POST forbids ids, PUT allows optional ids; strict => unknown keys are 422) ----
export const projectCreate = z.strictObject({
  name: projectName,
  columns: z.array(z.strictObject(columnBody)).min(1).max(MAX_COLUMNS),
  fields: z.array(z.strictObject(fieldBody)).max(MAX_FIELDS).default([]),
});

export const projectUpdate = z.strictObject({
  name: projectName,
  columns: z.array(z.strictObject({ id: z.uuid().optional(), ...columnBody })).min(1).max(MAX_COLUMNS),
  fields: z.array(z.strictObject({ id: z.uuid().optional(), ...fieldBody })).max(MAX_FIELDS).default([]),
});

// ---- cards: create and update share one body (PUT = full replace) ----
export const cardCreate = z.strictObject({ columnId: z.uuid(), ...cardBody });
export const cardUpdate = cardCreate;

export const cardMove = z.strictObject({ columnId: z.uuid(), index: z.number().int().min(0) });

// ---- import of the old localStorage data ----
const clientId = z.string().min(1).max(64);
const uniqueClientIds = (items: { clientId: string }[], ctx: z.RefinementCtx, key: string) => {
  const seen = new Set<string>();
  items.forEach((it, i) => {
    if (seen.has(it.clientId)) ctx.addIssue({ code: 'custom', path: [key, i, 'clientId'], message: 'duplicate clientId' });
    seen.add(it.clientId);
  });
};

// import: fieldValues keys are client ids (free strings), mapped to new uuids by the service
const importCardBody = { ...cardBody, fieldValues: z.record(clientId, valueStr).default({}) };

const importProject = z.strictObject({
  name: projectName,
  columns: z.array(z.strictObject({ clientId, ...columnBody })).min(1).max(MAX_COLUMNS),
  fields: z.array(z.strictObject({ clientId, ...fieldBody })).max(MAX_FIELDS).default([]),
  cards: z.array(z.strictObject({ columnClientId: clientId, ...importCardBody })).max(MAX_CARDS).default([]),
}).superRefine((p, ctx) => {
  uniqueClientIds(p.columns, ctx, 'columns');
  uniqueClientIds(p.fields, ctx, 'fields');
});

export const boardImport = z.strictObject({ projects: z.array(importProject).min(1).max(MAX_PROJECTS) });

export type ProjectCreate = z.infer<typeof projectCreate>;
export type ProjectUpdate = z.infer<typeof projectUpdate>;
export type CardCreate = z.infer<typeof cardCreate>;
export type CardUpdate = z.infer<typeof cardUpdate>;
export type CardMove = z.infer<typeof cardMove>;
export type BoardImport = z.infer<typeof boardImport>;
