import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const create = vi.fn(async () => ({ id: "resp_created" }));
  const retrieve = vi.fn(async () => ({ id: "resp_retrieved" }));
  const filesCreate = vi.fn(async () => ({ id: "file_created" }));
  const filesContent = vi.fn(async () => ({ text: async () => "file text" }));
  const batchesCreate = vi.fn(async () => ({ id: "batch_created" }));
  const batchesRetrieve = vi.fn(async () => ({ id: "batch_retrieved" }));
  const toFile = vi.fn(async (buffer: Buffer, filename: string) => ({ buffer, filename }));

  class MockOpenAI {
    responses = { create, retrieve };
    files = { create: filesCreate, content: filesContent };
    batches = { create: batchesCreate, retrieve: batchesRetrieve };

    constructor(readonly options: { apiKey: string }) {}
  }

  return {
    MockOpenAI,
    create,
    retrieve,
    filesCreate,
    filesContent,
    batchesCreate,
    batchesRetrieve,
    toFile,
  };
});

vi.mock("openai", () => ({
  default: mocks.MockOpenAI,
  toFile: mocks.toFile,
}));

describe("createOpenAIClient", () => {
  it("wraps the OpenAI SDK without relying on environment variables", async () => {
    const { createOpenAIClient } = await import("../src/openaiClient.js");
    const client = createOpenAIClient("key");

    await expect(client.responses.create({ model: "m" })).resolves.toEqual({
      id: "resp_created",
    });
    await expect(client.responses.retrieve("resp_1")).resolves.toEqual({
      id: "resp_retrieved",
    });
    await expect(
      client.files.create({ content: "jsonl", filename: "input.jsonl", purpose: "batch" }),
    ).resolves.toEqual({ id: "file_created" });
    await expect(client.files.content("file_1")).resolves.toBe("file text");
    await expect(client.batches.create({ input_file_id: "file_1" })).resolves.toEqual({
      id: "batch_created",
    });
    await expect(client.batches.retrieve("batch_1")).resolves.toEqual({
      id: "batch_retrieved",
    });

    expect(mocks.create).toHaveBeenCalledWith({ model: "m" });
    expect(mocks.retrieve).toHaveBeenCalledWith("resp_1");
    expect(mocks.toFile).toHaveBeenCalledWith(Buffer.from("jsonl", "utf8"), "input.jsonl");
    expect(mocks.filesCreate).toHaveBeenCalledWith({
      file: { buffer: Buffer.from("jsonl", "utf8"), filename: "input.jsonl" },
      purpose: "batch",
    });
    expect(mocks.filesContent).toHaveBeenCalledWith("file_1");
    expect(mocks.batchesCreate).toHaveBeenCalledWith({ input_file_id: "file_1" });
    expect(mocks.batchesRetrieve).toHaveBeenCalledWith("batch_1");
  });
});
