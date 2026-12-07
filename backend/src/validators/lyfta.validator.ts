import { z } from 'zod';

const day = z.iso.date();
const apiKey = z.string().min(1).max(512);
// Optional: when omitted the route uses the key saved in lyfta_user_mapping.
const apiKeyOpt = apiKey.optional();
export const keyBody = z.object({ apiKey }).strict();
const MAX_DAYS = 92; // protects Lyfta quota (60/min, 5000/day)

const ordered = <T extends { from: string; to?: string }>(b: T) => !b.to || b.to >= b.from;
const inRange = <T extends { from: string; to?: string }>(b: T) => !b.to || Date.parse(b.to) - Date.parse(b.from) <= MAX_DAYS * 864e5;
const orderedMsg = { path: ['to'], message: 'must be on or after from' };
const rangeMsg = { path: ['to'], message: `range max ${MAX_DAYS} days` };

export const rangeBody = z.object({ apiKey: apiKeyOpt, from: day, to: day.optional() })
  .refine(ordered, orderedMsg).refine(inRange, rangeMsg);

export const progressBody = z.object({
  apiKey: apiKeyOpt, from: day, to: day,
  exerciseId: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(100).optional(),
}).refine(ordered, orderedMsg).refine(inRange, rangeMsg)
  .refine((b) => b.exerciseId !== undefined || b.name !== undefined, { path: ['exerciseId'], message: 'exerciseId or name is required' });

const amount = (max: number) => z.union([z.literal(''), z.number().int().min(1).max(max)]).optional();
export const programsBody = z.object({
  programs: z.array(z.object({
    name: z.string().min(1).max(100),
    day: z.string().max(20),
    items: z.array(z.object({ name: z.string().min(1).max(200), group: z.string().max(40).optional(), sets: amount(99), mins: amount(600) })).max(100),
  })).max(100),
}).strict();
export const exercisesBody = z.object({
  exercises: z.array(z.object({ name: z.string().min(1).max(200), image: z.url({ protocol: /^https$/ }).max(2000) })).max(2000),
}).strict();

// GET /history reads our own DB, so no range cap (no Lyfta quota involved).
export const historyQuery = z.object({
  from: day.optional(), to: day.optional(),
  exerciseId: z.coerce.number().int().positive().optional(),
  name: z.string().trim().min(1).max(100).optional(),
});
