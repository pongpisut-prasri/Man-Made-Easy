import { randomUUID } from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { hashPassword, verifyPassword } from './password.service.js';
import { generateRefreshToken, hashRefreshToken, signAccessToken } from './token.service.js';
import type { GoogleProfile, GoogleVerifier } from './google.service.js';
import * as users from '../repositories/users.repo.js';
import * as identities from '../repositories/identities.repo.js';
import * as refreshTokens from '../repositories/refreshTokens.repo.js';
import { isUniqueViolation, withTx, type Db } from '../repositories/tx.js';
import { pool } from '../db/pool.js';

export interface ClientMeta { userAgent: string | null; ip: string | null }

export interface UserDto {
  id: string; email: string; displayName: string | null; avatarUrl: string | null; emailVerified: boolean; createdAt: string;
}
export interface AuthResult { user: UserDto; accessToken: string; expiresIn: number; refreshToken: string }

const toDto = (u: users.UserRow): UserDto => ({
  id: u.id,
  email: u.email,
  displayName: u.display_name,
  avatarUrl: u.avatar_url,
  emailVerified: u.email_verified_at !== null,
  createdAt: u.created_at.toISOString(),
});

const disabled = () => new AppError(423, 'ACCOUNT_DISABLED', 'Account is disabled');
const invalidRefresh = () => new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token');

async function issueTokens(db: Db, user: users.UserRow, familyId: string, meta: ClientMeta, tokenId = randomUUID()): Promise<AuthResult> {
  const access = signAccessToken(user.id);
  const refresh = generateRefreshToken();
  await refreshTokens.insert(db, {
    id: tokenId, userId: user.id, familyId, tokenHash: refresh.hash, expiresAt: refresh.expiresAt,
    userAgent: meta.userAgent, ip: meta.ip,
  });
  return { user: toDto(user), accessToken: access.token, expiresIn: access.expiresIn, refreshToken: refresh.token };
}

export function createAuthService(deps: { googleVerifier: GoogleVerifier }) {
  async function register(input: { email: string; password: string; displayName?: string }, meta: ClientMeta) {
    const passwordHash = await hashPassword(input.password);
    let user: users.UserRow;
    try {
      user = await users.create(pool, { email: input.email, passwordHash, displayName: input.displayName });
    } catch (err) {
      if (isUniqueViolation(err)) throw new AppError(409, 'EMAIL_TAKEN', 'Email is already registered');
      throw err;
    }
    return issueTokens(pool, user, randomUUID(), meta);
  }

  async function login(input: { email: string; password: string }, meta: ClientMeta) {
    const user = await users.findByEmail(pool, input.email);
    const ok = await verifyPassword(input.password, user?.password_hash); // dummy compare when missing
    if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    if (user.status !== 'active') throw disabled();
    return issueTokens(pool, user, randomUUID(), meta);
  }

  async function refresh(rawToken: string, meta: ClientMeta): Promise<AuthResult> {
    type Outcome = { result: AuthResult } | { error: AppError };
    // Errors are returned (not thrown) so a reuse-detection revoke is committed, not rolled back.
    const outcome = await withTx<Outcome>(async (tx) => {
      const row = await refreshTokens.findByHashForUpdate(tx, hashRefreshToken(rawToken));
      if (!row) return { error: invalidRefresh() };
      if (row.revoked_at) {
        await refreshTokens.revokeFamily(tx, row.family_id);
        console.warn('auth: refresh token reuse detected, family revoked');
        return { error: new AppError(401, 'REFRESH_TOKEN_REUSED', 'Refresh token reused; please sign in again') };
      }
      if (row.expires_at.getTime() <= Date.now()) return { error: invalidRefresh() };
      const user = await users.findById(tx, row.user_id);
      if (!user) return { error: invalidRefresh() };
      if (user.status !== 'active') return { error: disabled() };
      const newId = randomUUID();
      const result = await issueTokens(tx, user, row.family_id, meta, newId);
      await refreshTokens.revoke(tx, row.id, newId);
      return { result };
    });
    if ('error' in outcome) throw outcome.error;
    return outcome.result;
  }

  async function logout(rawToken: string): Promise<void> {
    await withTx(async (tx) => {
      const row = await refreshTokens.findByHashForUpdate(tx, hashRefreshToken(rawToken));
      if (row) await refreshTokens.revokeFamily(tx, row.family_id);
    });
  }

  async function me(userId: string): Promise<UserDto> {
    const user = await users.findById(pool, userId);
    if (!user) throw new AppError(401, 'UNAUTHORIZED', 'Unauthorized');
    return toDto(user);
  }

  async function getTheme(userId: string): Promise<string | null> {
    const theme = await users.getTheme(pool, userId);
    if (theme === undefined) throw new AppError(401, 'UNAUTHORIZED', 'Unauthorized');
    return theme;
  }

  async function setTheme(userId: string, theme: string): Promise<string> {
    if (!(await users.setTheme(pool, userId, theme))) throw new AppError(401, 'UNAUTHORIZED', 'Unauthorized');
    return theme;
  }

  /** One attempt of the design's decision order; runs in one transaction. */
  async function googleAttempt(p: GoogleProfile & { email: string }) {
    return withTx(async (tx) => {
      const existingId = await identities.findUserIdByProvider(tx, 'google', p.sub);
      if (existingId) {
        const user = await users.findById(tx, existingId);
        if (!user) throw new Error('identity without user');
        if (user.status !== 'active') throw disabled();
        return { user, created: false };
      }
      if (!p.emailVerified) throw new AppError(403, 'GOOGLE_EMAIL_NOT_VERIFIED', 'Google email is not verified');
      const local = await users.findByEmail(tx, p.email);
      if (local) {
        if (!local.email_verified_at) {
          throw new AppError(409, 'ACCOUNT_LINK_CONFLICT', 'An account with this email exists; sign in with email and password');
        }
        if (local.status !== 'active') throw disabled();
        await identities.create(tx, local.id, 'google', p.sub, p.email);
        return { user: local, created: false };
      }
      const user = await users.create(tx, {
        email: p.email, displayName: p.name ?? null, avatarUrl: p.picture ?? null, emailVerified: true,
      });
      await identities.create(tx, user.id, 'google', p.sub, p.email);
      return { user, created: true };
    });
  }

  async function google(idToken: string, meta: ClientMeta) {
    let profile: GoogleProfile;
    try {
      profile = await deps.googleVerifier.verify(idToken);
    } catch {
      throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Invalid Google token');
    }
    if (!profile.sub || !profile.email) throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Invalid Google token');
    const p = { ...profile, email: profile.email.trim().toLowerCase() };

    let out;
    try {
      out = await googleAttempt(p);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      out = await googleAttempt(p); // lost a race on first login: the winner's rows now exist
    }
    const tokens = await issueTokens(pool, out.user, randomUUID(), meta);
    return { tokens, created: out.created };
  }

  return { register, login, refresh, logout, me, google, getTheme, setTheme };
}

export type AuthService = ReturnType<typeof createAuthService>;
