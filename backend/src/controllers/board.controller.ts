import type { RequestHandler } from 'express';
import * as svc from '../services/board.service.js';

type Req = Parameters<RequestHandler>[0];
const uid = (req: Req) => req.userId!;
const id = (req: Req) => String(req.params.id);
const cid = (req: Req) => String(req.params.cardId);

export function createBoardController() {
  return {
    list: (async (req, res) => { res.json({ data: await svc.listProjects(uid(req)) }); }) as RequestHandler,
    create: (async (req, res) => { res.status(201).json({ data: await svc.createProject(uid(req), req.body) }); }) as RequestHandler,
    get: (async (req, res) => { res.json({ data: await svc.getBoard(uid(req), id(req)) }); }) as RequestHandler,
    update: (async (req, res) => { res.json({ data: await svc.updateProject(uid(req), id(req), req.body) }); }) as RequestHandler,
    remove: (async (req, res) => { await svc.deleteProject(uid(req), id(req)); res.status(204).end(); }) as RequestHandler,
    createCard: (async (req, res) => { res.status(201).json({ data: await svc.createCard(uid(req), id(req), req.body) }); }) as RequestHandler,
    updateCard: (async (req, res) => { res.json({ data: await svc.updateCard(uid(req), id(req), cid(req), req.body) }); }) as RequestHandler,
    moveCard: (async (req, res) => { res.json({ data: await svc.moveCard(uid(req), id(req), cid(req), req.body) }); }) as RequestHandler,
    removeCard: (async (req, res) => { await svc.deleteCard(uid(req), id(req), cid(req)); res.status(204).end(); }) as RequestHandler,
    import: (async (req, res) => { res.status(201).json({ data: await svc.importBoards(uid(req), req.body) }); }) as RequestHandler,
  };
}
export type BoardController = ReturnType<typeof createBoardController>;
