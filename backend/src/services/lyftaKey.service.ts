import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { pool } from '../db/pool.js';
import { config } from '../config/env.js';
import * as repo from '../repositories/lyftaMapping.repo.js';
import { AppError } from '../utils/AppError.js';

/** Where a user's Lyfta key lives. Injected in route tests so no DB is needed. */
export interface KeyStore {
  get(userId: string): Promise<string | null>;
  set(userId: string, apiKey: string): Promise<void>;
  remove(userId: string): Promise<void>;
}

// shortcut: secret is hashed to a key, no rotation/versioned keys; add a key id to the "v1" prefix when rotating.
const keyOf = (secret: string) => createHash('sha256').update(secret).digest();

export function encrypt(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyOf(secret), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv, c.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

export function decrypt(blob: string, secret: string): string {
  const [v, iv, tag, data] = blob.split('.');
  if (v !== 'v1' || !iv || !tag || !data) throw new Error('bad format');
  const d = createDecipheriv('aes-256-gcm', keyOf(secret), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}

export const createDbKeyStore = (secret = config.LYFTA_KEY_ENCRYPTION_SECRET): KeyStore => {
  const need = () => {
    if (!secret) throw new AppError(500, 'LYFTA_STORAGE_NOT_CONFIGURED', 'Key storage is not configured');
    return secret;
  };
  return {
    async get(userId) {
      const blob = await repo.get(pool, userId);
      if (!blob) return null;
      try { return decrypt(blob, need()); } catch (e) {
        if (e instanceof AppError) throw e;
        throw new AppError(500, 'LYFTA_KEY_UNREADABLE', 'Stored key cannot be decrypted; save it again');
      }
    },
    set: (userId, apiKey) => repo.upsert(pool, userId, encrypt(apiKey, need())),
    remove: (userId) => repo.remove(pool, userId),
  };
};
