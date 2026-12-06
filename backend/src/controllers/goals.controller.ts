import type { RequestHandler } from 'express';
import * as svc from '../services/goals.service.js';

type Req = Parameters<RequestHandler>[0];
const uid = (req: Req) => req.userId!;
const id = (req: Req) => String(req.params.id);
const sid = (req: Req) => String(req.params.stepId);

export function createGoalsController() {
  return {
    create: (async (req, res) => { res.status(201).json({ data: await svc.createGoal(uid(req), req.body) }); }) as RequestHandler,
    list: (async (req, res) => { res.json({ data: await svc.listGoals(uid(req)) }); }) as RequestHandler,
    get: (async (req, res) => { res.json({ data: await svc.getGoal(uid(req), id(req)) }); }) as RequestHandler,
    update: (async (req, res) => { res.json({ data: await svc.updateGoal(uid(req), id(req), req.body) }); }) as RequestHandler,
    remove: (async (req, res) => { await svc.deleteGoal(uid(req), id(req)); res.status(204).end(); }) as RequestHandler,
    addStep: (async (req, res) => { res.status(201).json({ data: await svc.addStep(uid(req), id(req), req.body) }); }) as RequestHandler,
    updateStep: (async (req, res) => { res.json({ data: await svc.updateStep(uid(req), id(req), sid(req), req.body) }); }) as RequestHandler,
    removeStep: (async (req, res) => { res.json({ data: await svc.deleteStep(uid(req), id(req), sid(req)) }); }) as RequestHandler,
    reorder: (async (req, res) => { res.json({ data: await svc.reorderSteps(uid(req), id(req), req.body.stepIds, req.body.parentStepId) }); }) as RequestHandler,
  };
}
export type GoalsController = ReturnType<typeof createGoalsController>;
