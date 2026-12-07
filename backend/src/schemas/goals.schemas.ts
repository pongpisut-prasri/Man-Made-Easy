import { z } from 'zod';

export const FREQS = ['daily', 'weekly', 'monthly', 'none'] as const;
export type Freq = (typeof FREQS)[number];

const text = z.string().trim().min(1).max(80);

export const goalCreate = z.strictObject({
  name: text,
  type: z.enum(['todo', 'steps']),
  freq: z.enum(FREQS).optional(),
}).refine((g) => g.type === 'todo' || g.freq === undefined, { path: ['freq'], message: 'freq is only for todo goals' });

/** Type is fixed after creation; freq only applies to todo goals (checked in the service). */
export const goalUpdate = z.strictObject({ name: text, freq: z.enum(FREQS).optional() });

export const stepCreate = z.strictObject({ title: text, parentStepId: z.uuid().optional() });

export const stepUpdate = z.strictObject({ title: text.optional(), done: z.boolean().optional() })
  .refine((s) => s.title !== undefined || s.done !== undefined, { message: 'nothing to update' });

export const stepReorder = z.strictObject({ stepIds: z.array(z.uuid()), parentStepId: z.uuid().optional() });

export type GoalCreate = z.infer<typeof goalCreate>;
export type GoalUpdate = z.infer<typeof goalUpdate>;
export type StepCreate = z.infer<typeof stepCreate>;
export type StepUpdate = z.infer<typeof stepUpdate>;
