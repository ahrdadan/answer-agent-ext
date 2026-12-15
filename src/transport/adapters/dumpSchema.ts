import { z } from 'zod';

export const SelectorFirstMatchSchema = z.object({
  tag: z.string(),
  role: z.string().nullable(),
  ariaLabel: z.string().nullable(),
  dataTestid: z.string().nullable(),
  contentEditable: z.string().nullable(),
  type: z.string().nullable(),
  disabled: z.boolean(),
  visible: z.boolean(),
  outerHTMLTruncated: z.string().max(1505),
});

export const SelectorProbeSchema = z.object({
  selectorsTried: z.array(z.string()),
  matchedSelector: z.string().nullable(),
  count: z.number().int().nonnegative(),
  firstMatch: SelectorFirstMatchSchema.nullable(),
});

export const SkeletonNodeSchema: z.ZodType<{
  tag: string;
  role?: string;
  aria?: Record<string, string>;
  dataTestid?: string;
  contenteditable?: string;
  textPlaceholder?: string;
  children?: Array<unknown>;
}> = z.lazy(() =>
  z.object({
    tag: z.string(),
    role: z.string().optional(),
    aria: z.record(z.string(), z.string()).optional(),
    dataTestid: z.string().optional(),
    contenteditable: z.string().optional(),
    textPlaceholder: z.string().optional(),
    children: z.array(SkeletonNodeSchema).optional(),
  }),
);

export const SelfTestStepResultSchema = z.object({
  step: z.enum([
    'openNewChat',
    'fillInput',
    'clickSend',
    'detectStreamingStart',
    'detectStreamingEnd',
    'extractAssistantText',
    'extractCodeBlock',
    'parseProtocolBlock',
    'imageUpload',
  ]),
  status: z.enum(['pass', 'fail', 'skipped']),
  durationMs: z.number().nonnegative(),
  error: z.string().optional(),
  stack: z.string().optional(),
});

export const SelfTestReportSchema = z.object({
  startedAt: z.string(),
  totalDurationMs: z.number().nonnegative(),
  allPassed: z.boolean(),
  steps: z.array(SelfTestStepResultSchema),
});

export const AdapterDebugDumpSchema = z.object({
  meta: z.object({
    provider: z.enum(['claude', 'chatgpt', 'gemini', 'deepseek', 'perplexity', 'grok']),
    url: z.string(),
    userAgent: z.string(),
    extensionVersion: z.string(),
    timestamp: z.string(),
  }),
  selectors: z.object({
    input: SelectorProbeSchema,
    send: SelectorProbeSchema,
    stop: SelectorProbeSchema,
    attachButton: SelectorProbeSchema,
    fileInput: SelectorProbeSchema,
    messagesList: SelectorProbeSchema,
    lastAssistantMessage: SelectorProbeSchema,
    lastAssistantCode: SelectorProbeSchema,
  }),
  composerSkeleton: SkeletonNodeSchema.nullable(),
  lastAssistantMessageSkeleton: SkeletonNodeSchema.nullable(),
  candidates: z.object({
    input: z.array(z.string()),
    send: z.array(z.string()),
    stop: z.array(z.string()),
    attachButton: z.array(z.string()),
    fileInput: z.array(z.string()),
    lastAssistantMessage: z.array(z.string()),
  }),
  capabilities: z.object({
    hasFileInput: z.boolean(),
    hasDropZone: z.boolean(),
    isStopButtonVisible: z.boolean(),
  }),
  selfTest: SelfTestReportSchema.optional(),
});

export type AdapterDebugDump = z.infer<typeof AdapterDebugDumpSchema>;
export type SelfTestReport = z.infer<typeof SelfTestReportSchema>;
export type SelfTestStepResult = z.infer<typeof SelfTestStepResultSchema>;
