import crypto from 'node:crypto';

export const sha256Hex = (s: string): string => crypto.createHash('sha256').update(s).digest('hex');
