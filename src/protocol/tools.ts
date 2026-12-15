import { z } from 'zod';
import {
  CaptureScreenshotParamsSchema,
  FetchImageParamsSchema,
  GetDomSnapshotParamsSchema,
  SaveSkillParamsSchema,
  TestSelectorsParamsSchema,
  AnswerPayloadSchema,
} from './schemas';

export interface OpenAiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

function zodToJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  return z.toJSONSchema(schema) as Record<string, unknown>;
}

export function getOpenAiToolDefinitions(): OpenAiToolDefinition[] {
  return [
    {
      type: 'function',
      function: {
        name: 'get_dom_snapshot',
        description: 'Ambil snapshot DOM bersih dari halaman saat ini (atau subtree tertentu).',
        parameters: zodToJsonSchema(GetDomSnapshotParamsSchema),
      },
    },
    {
      type: 'function',
      function: {
        name: 'test_selectors',
        description: 'Uji kandidat CSS selector di halaman nyata dan kembalikan hasil ekstraksi.',
        parameters: zodToJsonSchema(TestSelectorsParamsSchema),
      },
    },
    {
      type: 'function',
      function: {
        name: 'capture_screenshot',
        description: 'Ambil screenshot elemen tertentu atau seluruh viewport.',
        parameters: zodToJsonSchema(CaptureScreenshotParamsSchema),
      },
    },
    {
      type: 'function',
      function: {
        name: 'fetch_image',
        description: 'Ambil gambar dari URL (via background agar lolos CORS).',
        parameters: zodToJsonSchema(FetchImageParamsSchema),
      },
    },
    {
      type: 'function',
      function: {
        name: 'save_skill',
        description: 'Simpan skill ekstraksi dan pengisian yang sudah terverifikasi.',
        parameters: zodToJsonSchema(SaveSkillParamsSchema),
      },
    },
    {
      type: 'function',
      function: {
        name: 'answer',
        description: 'Kirim jawaban final terstruktur untuk soal saat ini.',
        parameters: zodToJsonSchema(AnswerPayloadSchema),
      },
    },
  ];
}
