import type { RequestHandler } from 'express';
import * as svc from '../services/agents.service.js';

const uid = (req: Parameters<RequestHandler>[0]) => req.userId!;
const id = (req: Parameters<RequestHandler>[0]) => String(req.params.id);

export function createAgentsController() {
  return {
    create: (async (req, res) => { res.status(201).json({ data: await svc.createAgent(uid(req), req.body) }); }) as RequestHandler,
    list: (async (req, res) => { res.json({ data: await svc.listAgents(uid(req), res.locals.query.q) }); }) as RequestHandler,
    update: (async (req, res) => { res.json({ data: await svc.updateAgent(uid(req), id(req), req.body) }); }) as RequestHandler,
    get: (async (req, res) => { res.json({ data: await svc.getAgent(uid(req), id(req)) }); }) as RequestHandler,
    skill: (async (req, res) => {
      const md = await svc.getSkillMd(uid(req), id(req));
      // Fixed filename: never derived from user input.
      res.type('text/markdown; charset=utf-8').set('Content-Disposition', 'attachment; filename="SKILL.md"').send(md);
    }) as RequestHandler,
    remove: (async (req, res) => { await svc.deleteAgent(uid(req), id(req)); res.status(204).end(); }) as RequestHandler,
  };
}
export type AgentsController = ReturnType<typeof createAgentsController>;
