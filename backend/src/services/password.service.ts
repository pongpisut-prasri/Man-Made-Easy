import bcrypt from 'bcryptjs';
import { config } from '../config/env.js';

export const MAX_PASSWORD_BYTES = 72; // bcrypt limit (D12)

export const isPasswordTooLong = (p: string): boolean => Buffer.byteLength(p, 'utf8') > MAX_PASSWORD_BYTES;

export async function hashPassword(plain: string): Promise<string> {
  if (isPasswordTooLong(plain)) throw new Error('password exceeds 72 bytes');
  return bcrypt.hash(plain, config.BCRYPT_COST);
}

let dummyHash: Promise<string> | undefined;

/** hash is null/undefined when user is missing or has no password: compares against a dummy to equalize timing, returns false. */
export async function verifyPassword(plain: string, hash: string | null | undefined): Promise<boolean> {
  if (isPasswordTooLong(plain)) return false;
  if (!hash) {
    dummyHash ??= bcrypt.hash('dummy-password', config.BCRYPT_COST);
    await bcrypt.compare(plain, await dummyHash);
    return false;
  }
  return bcrypt.compare(plain, hash);
}
