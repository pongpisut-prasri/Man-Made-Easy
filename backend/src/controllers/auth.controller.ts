import type { Request, RequestHandler } from 'express';
import type { AuthService, ClientMeta } from '../services/auth.service.js';

const meta = (req: Request): ClientMeta => ({
  userAgent: req.get('user-agent')?.slice(0, 255) ?? null,
  ip: req.ip?.slice(0, 45) ?? null,
});

export function createAuthController(service: AuthService) {
  const register: RequestHandler = async (req, res) => {
    res.status(201).json({ data: await service.register(req.body, meta(req)) });
  };
  const login: RequestHandler = async (req, res) => {
    res.json({ data: await service.login(req.body, meta(req)) });
  };
  const google: RequestHandler = async (req, res) => {
    const { tokens, created } = await service.google(req.body.idToken, meta(req));
    res.status(created ? 201 : 200).json({ data: tokens });
  };
  const refresh: RequestHandler = async (req, res) => {
    res.json({ data: await service.refresh(req.body.refreshToken, meta(req)) });
  };
  const logout: RequestHandler = async (req, res) => {
    await service.logout(req.body.refreshToken);
    res.status(204).end();
  };
  const me: RequestHandler = async (req, res) => {
    res.json({ data: { user: await service.me(req.userId!) } });
  };
  const getTheme: RequestHandler = async (req, res) => {
    res.json({ data: { theme: await service.getTheme(req.userId!) } });
  };
  const setTheme: RequestHandler = async (req, res) => {
    res.json({ data: { theme: await service.setTheme(req.userId!, req.body.theme) } });
  };
  return { register, login, google, refresh, logout, me, getTheme, setTheme };
}

export type AuthController = ReturnType<typeof createAuthController>;
