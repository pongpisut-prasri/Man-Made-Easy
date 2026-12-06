import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { config } from '../config/env.js';

// AES-256-GCM. Stored as "v1:" + base64(iv | tag | ciphertext). `aad` (owner + column) stops a value
// being copied to another user or column and still decrypting.
// shortcut: one static key, no rotation; add a v2 prefix + old-key fallback when rotation is needed.
const key = Buffer.from(config.DATA_ENCRYPTION_KEY, 'base64');

export function encryptField(plain: string, aad: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64')}`;
}

/** Throws on a wrong key, wrong aad or tampered value. */
export function decryptField(stored: string, aad: string): string {
  if (!stored.startsWith('v1:')) throw new Error('unknown ciphertext version');
  const b = Buffer.from(stored.slice(3), 'base64');
  const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 })
    .setAAD(Buffer.from(aad)).setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
