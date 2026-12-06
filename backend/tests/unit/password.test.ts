import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/services/password.service.js';

describe('password service', () => {
  it('hashes (not plain) and verifies', async () => {
    const h = await hashPassword('correct-horse');
    expect(h).not.toContain('correct-horse');
    expect(await verifyPassword('correct-horse', h)).toBe(true);
    expect(await verifyPassword('wrong-pass', h)).toBe(false);
  });
  it('returns false when hash is missing (dummy compare)', async () => {
    expect(await verifyPassword('whatever1', null)).toBe(false);
    expect(await verifyPassword('whatever1', undefined)).toBe(false);
  });
  it('enforces 72-byte limit in bytes, not chars', async () => {
    await expect(hashPassword('a'.repeat(72))).resolves.toBeTypeOf('string');
    await expect(hashPassword('a'.repeat(73))).rejects.toThrow();
    await expect(hashPassword('ก'.repeat(25))).rejects.toThrow(); // 75 bytes
    expect(await verifyPassword('a'.repeat(73), await hashPassword('a'))).toBe(false);
  });
});
