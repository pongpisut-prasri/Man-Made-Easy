import { describe, expect, it } from 'vitest';
import { decrypt, encrypt } from '../../src/services/lyftaKey.service.js';

describe('lyfta key encryption', () => {
  const secret = 's'.repeat(32);
  it('round-trips, hides the key, rejects wrong secret and tampering', () => {
    const blob = encrypt('my-api-key', secret);
    expect(blob).not.toContain('my-api-key');
    expect(decrypt(blob, secret)).toBe('my-api-key');
    expect(() => decrypt(blob, 'x'.repeat(32))).toThrow();
    const p = blob.split('.');
    p[3] = Buffer.from('tampered').toString('base64url');
    expect(() => decrypt(p.join('.'), secret)).toThrow();
  });
});
