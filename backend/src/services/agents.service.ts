import { pool } from '../db/pool.js';
import * as repo from '../repositories/agents.repo.js';
import { isUniqueViolation } from '../repositories/tx.js';
import type { AgentInput } from '../schemas/agents.schemas.js';
import { AppError } from '../utils/AppError.js';
import { renderSkillMd } from './agents.render.js';

const MAX_AGENTS = 100;

const notFound = () => new AppError(404, 'NOT_FOUND', 'Not found');
const nameTaken = () => new AppError(409, 'AGENT_NAME_TAKEN', 'Agent name already exists');

const withSkill = (r: repo.AgentRow) => ({
  id: r.id, name: r.name, description: r.description, sections: r.sections,
  createdAt: r.created_at, updatedAt: r.updated_at, skillMd: renderSkillMd(r),
});

export async function createAgent(userId: string, input: AgentInput) {
  if ((await repo.count(pool, userId)) >= MAX_AGENTS) {
    throw new AppError(422, 'LIMIT_REACHED', 'Limit reached for agents');
  }
  try {
    return withSkill(await repo.insert(pool, userId, input));
  } catch (err) {
    if (isUniqueViolation(err)) throw nameTaken();
    throw err;
  }
}

export async function updateAgent(userId: string, id: string, input: AgentInput) {
  try {
    const row = await repo.update(pool, userId, id, input);
    if (!row) throw notFound();
    return withSkill(row);
  } catch (err) {
    if (isUniqueViolation(err)) throw nameTaken();
    throw err;
  }
}

export async function listAgents(userId: string, q?: string) {
  return (await repo.list(pool, userId, q)).map((r) => ({
    id: r.id, name: r.name, description: r.description, sectionTypes: r.section_types,
    createdAt: r.created_at, updatedAt: r.updated_at,
  }));
}

async function load(userId: string, id: string) {
  const row = await repo.get(pool, userId, id);
  if (!row) throw notFound();
  return row;
}

export async function getAgent(userId: string, id: string) {
  return withSkill(await load(userId, id));
}

export async function getSkillMd(userId: string, id: string): Promise<string> {
  return renderSkillMd(await load(userId, id));
}

export async function deleteAgent(userId: string, id: string): Promise<void> {
  if (!(await repo.remove(pool, userId, id))) throw notFound();
}
