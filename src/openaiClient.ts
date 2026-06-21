import OpenAI, { toFile } from "openai";

export interface CreateFileInput {
  content: string;
  filename: string;
  purpose: "batch";
}

export interface ScientistOpenAIClient {
  responses: {
    create(params: Record<string, unknown>): Promise<unknown>;
    retrieve(id: string): Promise<unknown>;
  };
  files: {
    create(input: CreateFileInput): Promise<{ id: string }>;
    content(id: string): Promise<string>;
  };
  batches: {
    create(params: Record<string, unknown>): Promise<unknown>;
    retrieve(id: string): Promise<unknown>;
  };
}

export function createOpenAIClient(apiKey: string): ScientistOpenAIClient {
  const client = new OpenAI({ apiKey });

  return {
    responses: {
      create: (params) => client.responses.create(params as never),
      retrieve: (id) => client.responses.retrieve(id),
    },
    files: {
      create: async ({ content, filename, purpose }) => {
        const file = await toFile(Buffer.from(content, "utf8"), filename);
        const created = await client.files.create({ file, purpose });
        return { id: created.id };
      },
      content: async (id) => {
        const response = await client.files.content(id);
        return response.text();
      },
    },
    batches: {
      create: (params) => client.batches.create(params as never),
      retrieve: (id) => client.batches.retrieve(id),
    },
  };
}
