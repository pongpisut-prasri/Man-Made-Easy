import type { RequestHandler } from 'express';
import * as svc from '../services/finance.service.js';

const uid = (req: Parameters<RequestHandler>[0]) => req.userId!;
const id = (req: Parameters<RequestHandler>[0]) => String(req.params.id);

export function createFinanceController() {
  const noContent = (fn: (u: string, i: string) => Promise<void>): RequestHandler => async (req, res) => {
    await fn(uid(req), id(req));
    res.status(204).end();
  };
  return {
    listCategories: (async (req, res) => { res.json({ data: await svc.listCategories(uid(req)) }); }) as RequestHandler,
    createCategory: (async (req, res) => { res.status(201).json({ data: await svc.createCategory(uid(req), req.body) }); }) as RequestHandler,
    updateCategory: (async (req, res) => { res.json({ data: await svc.updateCategory(uid(req), id(req), req.body) }); }) as RequestHandler,
    deleteCategory: noContent(svc.deleteCategory),

    listFixed: (async (req, res) => { res.json({ data: await svc.listFixedCosts(uid(req), res.locals.query.month) }); }) as RequestHandler,
    createFixed: (async (req, res) => { res.status(201).json({ data: await svc.createFixedCost(uid(req), req.body) }); }) as RequestHandler,
    updateFixed: (async (req, res) => { res.json({ data: await svc.updateFixedCost(uid(req), id(req), req.body) }); }) as RequestHandler,
    deleteFixed: noContent(svc.deleteFixedCost),

    listExtras: (async (req, res) => { res.json({ data: await svc.listExtras(uid(req), res.locals.query.month) }); }) as RequestHandler,
    createExtra: (async (req, res) => { res.status(201).json({ data: await svc.createExtra(uid(req), req.body) }); }) as RequestHandler,
    updateExtra: (async (req, res) => { res.json({ data: await svc.updateExtra(uid(req), id(req), req.body) }); }) as RequestHandler,
    deleteExtra: noContent(svc.deleteExtra),

    spendingChart: (async (req, res) => { res.json({ data: await svc.spendingByCategory(uid(req), res.locals.query.month) }); }) as RequestHandler,
    extraChart: (async (req, res) => {
      const q = res.locals.query;
      res.json({ data: await svc.extraChart(uid(req), q.month, q.groupBy) });
    }) as RequestHandler,
  };
}
export type FinanceController = ReturnType<typeof createFinanceController>;
