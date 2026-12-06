import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { sha256Hex } from '../utils/hash.js';

const ISSUER = 'auth-api';
const ALG = 'HS256';

export function signAccessToken(userId: string): { token: string; expiresIn: number } {
  const token = jwt.sign({}, config.JWT_ACCESS_SECRET, {
    algorithm: ALG,
    subject: userId,
    issuer: ISSUER,
    expiresIn: config.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'],
  });
  const { iat, exp } = jwt.decode(token) as { iat: number; exp: number };
  return { token, expiresIn: exp - iat };
}

/** Returns the user id (sub). Throws on invalid/expired/forged token or any alg other than HS256. */
export function verifyAccessToken(token: string): string {
  const payload = jwt.verify(token, config.JWT_ACCESS_SECRET, { algorithms: [ALG], issuer: ISSUER });
  if (typeof payload === 'string' || !payload.sub) throw new Error('invalid token');
  return payload.sub;
}

export function generateRefreshToken(): { token: string; hash: string; expiresAt: Date } {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  return { token, hash: hashRefreshToken(token), expiresAt };
}

export const hashRefreshToken = (token: string): string => sha256Hex(token);
