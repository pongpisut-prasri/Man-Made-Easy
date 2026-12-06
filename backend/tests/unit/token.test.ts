import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { generateRefreshToken, hashRefreshToken, signAccessToken, verifyAccessToken } from '../../src/services/token.service.js';

const secret = process.env.JWT_ACCESS_SECRET!;

describe('access token', () => {
  it('round-trips sub and reports expiresIn 900', () => {
    const { token, expiresIn } = signAccessToken('user-1');
    expect(expiresIn).toBe(900);
    expect(verifyAccessToken(token)).toBe('user-1');
    expect(jwt.decode(token, { complete: true })!.header.alg).toBe('HS256');
  });
  it('rejects alg none', () => {
    const none = jwt.sign({ sub: 'x', iss: 'auth-api' }, '', { algorithm: 'none' });
    expect(() => verifyAccessToken(none)).toThrow();
  });
  it('rejects other HS alg, wrong secret, wrong issuer, expired, garbage', () => {
    expect(() => verifyAccessToken(jwt.sign({}, secret, { algorithm: 'HS512', subject: 'x', issuer: 'auth-api' }))).toThrow();
    expect(() => verifyAccessToken(jwt.sign({}, 'other-secret-other-secret-other-1234', { subject: 'x', issuer: 'auth-api' }))).toThrow();
    expect(() => verifyAccessToken(jwt.sign({}, secret, { subject: 'x', issuer: 'evil' }))).toThrow();
    expect(() => verifyAccessToken(jwt.sign({}, secret, { subject: 'x', issuer: 'auth-api', expiresIn: -10 }))).toThrow();
    expect(() => verifyAccessToken('not.a.jwt')).toThrow();
  });
  it('rejects token without sub', () => {
    expect(() => verifyAccessToken(jwt.sign({}, secret, { issuer: 'auth-api' }))).toThrow();
  });
});

describe('refresh token', () => {
  it('is random, hashed with sha256 hex, expires in ~30d', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token.length).toBeGreaterThanOrEqual(43);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hash).toBe(hashRefreshToken(a.token));
    expect(a.hash).not.toBe(a.token);
    expect(Math.round((a.expiresAt.getTime() - Date.now()) / 86_400_000)).toBe(30);
  });
});
