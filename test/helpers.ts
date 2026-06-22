import type { Clock } from "../src/clock.js";
import type { RuntimeConfig } from "../src/config.js";
import type { ScientistOpenAIClient } from "../src/openaiClient.js";

export class FakeClock implements Clock {
  time: number;
  sleeps: number[] = [];

  constructor(time = 0) {
    this.time = time;
  }

  now(): number {
    return this.time;
  }

  async sleep(ms: number): Promise<void> {
    this.sleeps.push(ms);
    this.time += ms;
  }
}

export function testConfig(overrides: Partial<RuntimeConfig> = {}): RuntimeConfig {
  return {
    openaiApiKey: "test-key",
    model: "gpt-5.5-pro",
    stateDir: "/tmp/ask-scientist-test",
    instantTimeoutMs: 1_200_000,
    quotaLimit: 3,
    quotaWindowMs: 21_600_000,
    ...overrides,
  };
}

export function createFakeClient(): ScientistOpenAIClient & {
  responseCreates: Record<string, unknown>[];
  batchCreates: Record<string, unknown>[];
  fileCreates: Array<{ content: string; filename: string; purpose: "batch" }>;
  responseCreateQueue: unknown[];
  responseRetrieveQueue: unknown[];
  batchCreateQueue: unknown[];
  batchRetrieveQueue: unknown[];
  fileContentById: Map<string, string>;
  failNextResponseCreate?: unknown;
  failNextFileCreate?: unknown;
  failNextBatchCreate?: unknown;
} {
  const fake = {
    responseCreates: [] as Record<string, unknown>[],
    batchCreates: [] as Record<string, unknown>[],
    fileCreates: [] as Array<{ content: string; filename: string; purpose: "batch" }>,
    responseCreateQueue: [] as unknown[],
    responseRetrieveQueue: [] as unknown[],
    batchCreateQueue: [] as unknown[],
    batchRetrieveQueue: [] as unknown[],
    fileContentById: new Map<string, string>(),
    failNextResponseCreate: undefined as unknown,
    failNextFileCreate: undefined as unknown,
    failNextBatchCreate: undefined as unknown,
    responses: {
      create: async (params: Record<string, unknown>) => {
        fake.responseCreates.push(params);
        if (fake.failNextResponseCreate) {
          const error = fake.failNextResponseCreate;
          fake.failNextResponseCreate = undefined;
          throw error;
        }
        return fake.responseCreateQueue.shift() ?? {
          id: "resp_default",
          status: "completed",
          output_text: "default answer",
        };
      },
      retrieve: async () =>
        fake.responseRetrieveQueue.shift() ?? {
          id: "resp_default",
          status: "completed",
          output_text: "default answer",
        },
    },
    files: {
      create: async (input: { content: string; filename: string; purpose: "batch" }) => {
        fake.fileCreates.push(input);
        if (fake.failNextFileCreate) {
          const error = fake.failNextFileCreate;
          fake.failNextFileCreate = undefined;
          throw error;
        }
        return { id: `file_${fake.fileCreates.length}` };
      },
      content: async (id: string) => fake.fileContentById.get(id) ?? "",
    },
    batches: {
      create: async (params: Record<string, unknown>) => {
        fake.batchCreates.push(params);
        if (fake.failNextBatchCreate) {
          const error = fake.failNextBatchCreate;
          fake.failNextBatchCreate = undefined;
          throw error;
        }
        return fake.batchCreateQueue.shift() ?? {
          id: "batch_default",
          status: "validating",
          input_file_id: "file_1",
        };
      },
      retrieve: async () =>
        fake.batchRetrieveQueue.shift() ?? {
          id: "batch_default",
          status: "completed",
          output_file_id: "file_output",
        },
    },
  };

  return fake;
}
