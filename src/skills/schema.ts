import { z } from 'zod';

export const SkillSchema = z.object({
  id: z.string().min(1),
  match: z.object({
    host: z.string().min(1),
    pathPattern: z.string().min(1),
    signature: z.string().min(1),
  }),
  extract: z.object({
    question: z.array(z.string().min(1)).min(1),
    options: z.array(z.string()).default([]),
    type: z.enum(['single_choice', 'multi_choice', 'short_text', 'essay']),
    next: z.array(z.string()).default([]),
    media: z
      .object({
        strategy: z.enum(['image_src', 'element_screenshot', 'full_screenshot']),
        selector: z.string().default(''),
      })
      .default({ strategy: 'image_src', selector: '' }),
  }),
  fill: z.object({
    strategy: z.enum(['click', 'setValue', 'contenteditable']),
    target: z.string().default(''),
  }),
  output: z.enum(['display', 'autofill', 'both']).default('both'),
  stats: z
    .object({
      success: z.number().int().nonnegative().default(0),
      fail: z.number().int().nonnegative().default(0),
      lastUsed: z.number().nonnegative().default(0),
    })
    .default({ success: 0, fail: 0, lastUsed: 0 }),
  version: z.number().int().positive().default(1),
});

export type Skill = z.infer<typeof SkillSchema>;

export const SkillExportBundleSchema = z.object({
  version: z.literal(1),
  exportedAt: z.number(),
  skills: z.array(SkillSchema),
});

export type SkillExportBundle = z.infer<typeof SkillExportBundleSchema>;
