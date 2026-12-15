import { z } from 'zod';

export const QuestionTypeSchema = z.enum([
  'single_choice',
  'multi_choice',
  'short_text',
  'essay',
  'image_based',
]);

export const AnswerPayloadSchema = z.object({
  type: QuestionTypeSchema,
  answer: z.string().nullable().default(null),
  answers: z.array(z.string()).default([]),
  text: z.string().nullable().default(null),
  confidence: z.number().min(0).max(1).default(0.5),
  explanation: z.string().default(''),
});

export const GetDomSnapshotParamsSchema = z.object({
  rootSelector: z.string().optional(),
  maxLength: z.number().int().positive().max(20000).optional(),
});

export const TestSelectorsParamsSchema = z.object({
  question: z.string().min(1),
  options: z.string().optional(),
  next: z.string().optional(),
  media: z.string().optional(),
  type: QuestionTypeSchema.optional(),
});

export const CaptureScreenshotParamsSchema = z.object({
  selector: z.string().optional(),
});

export const FetchImageParamsSchema = z.object({
  url: z.string().min(1),
});

export const SaveSkillParamsSchema = z.object({
  question: z.array(z.string().min(1)).min(1),
  options: z.array(z.string()).default([]),
  type: z.enum(['single_choice', 'multi_choice', 'short_text', 'essay']),
  next: z.array(z.string()).default([]),
  mediaStrategy: z.enum(['image_src', 'element_screenshot', 'full_screenshot']).default('image_src'),
  mediaSelector: z.string().default(''),
  fillStrategy: z.enum(['click', 'setValue', 'contenteditable']).default('click'),
  fillTarget: z.string().default(''),
});

export const ActionCallSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('get_dom_snapshot'),
    params: GetDomSnapshotParamsSchema.default({}),
    note: z.string().optional(),
  }),
  z.object({
    action: z.literal('test_selectors'),
    params: TestSelectorsParamsSchema,
    note: z.string().optional(),
  }),
  z.object({
    action: z.literal('capture_screenshot'),
    params: CaptureScreenshotParamsSchema.default({}),
    note: z.string().optional(),
  }),
  z.object({
    action: z.literal('fetch_image'),
    params: FetchImageParamsSchema,
    note: z.string().optional(),
  }),
  z.object({
    action: z.literal('save_skill'),
    params: SaveSkillParamsSchema,
    note: z.string().optional(),
  }),
  z.object({
    action: z.literal('answer'),
    params: AnswerPayloadSchema,
    note: z.string().optional(),
  }),
]);

export type ActionCall = z.infer<typeof ActionCallSchema>;

export interface ToolResultEnvelope {
  result_of: string;
  ok: boolean;
  data: unknown;
  error: string | null;
}
