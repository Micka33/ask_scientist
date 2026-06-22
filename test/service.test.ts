import { describe, expect, it } from "vitest";
import { QuotaExceededError } from "../src/errors.js";
import { QUOTA_WINDOW_MS } from "../src/quota.js";
import {
  formatToolError,
  formatToolResult,
  ScientistService,
  type ScientistResult,
} from "../src/service.js";
import { emptyState, MemoryStateStore, type ScientistState, type StateStore } from "../src/state.js";
import { createFakeClient, FakeClock, testConfig } from "./helpers.js";

const input = { question: "What happens next?", context: "Known facts" };

describe("ScientistService", () => {
  it("submits instant requests, polls to completion, and avoids prompt storage", async () => {
    const client = createFakeClient();
    client.responseCreateQueue.push({ id: "resp_1", status: "queued" });
    client.responseRetrieveQueue.push(
      { id: "resp_1", status: "in_progress" },
      {
        id: "resp_1",
        status: "completed",
        output: [
          {
            content: [
              {
                type: "output_text",
                text: "answer",
                annotations: [{ url: "https://source.example", title: "Source" }],
              },
            ],
          },
        ],
        usage: { total_tokens: 8 },
      },
    );
    const store = new MemoryStateStore();
    const service = new ScientistService({
      config: testConfig({ instantTimeoutMs: 10 }),
      client,
      store,
      clock: new FakeClock(),
      pollIntervalMs: 5,
    });

    await expect(service.askInstant(input)).resolves.toMatchObject({
      type: "instant",
      status: "completed",
      answer: "answer",
      citations: [{ url: "https://source.example", title: "Source" }],
      usage: { total_tokens: 8 },
      quota: { used: 1, remaining: 2 },
      provider: { response_id: "resp_1" },
    });
    expect(client.responseCreates[0]).toMatchObject({
      background: true,
      tools: [{ type: "web_search_preview" }],
    });
    const persisted = JSON.stringify(await store.read());
    expect(persisted).not.toContain(input.question);
    expect(persisted).not.toContain(input.context);
    expect(persisted).not.toContain("answer");
  });

  it("returns pending when instant polling reaches the timeout", async () => {
    const client = createFakeClient();
    client.responseCreateQueue.push({ id: "resp_1", status: "queued" });
    client.responseRetrieveQueue.push({ id: "resp_1", status: "queued" });
    const clock = new FakeClock();
    const service = new ScientistService({
      config: testConfig({ instantTimeoutMs: 1 }),
      client,
      store: new MemoryStateStore(),
      clock,
      pollIntervalMs: 2,
    });

    await expect(service.askInstant(input)).resolves.toMatchObject({
      type: "instant",
      status: "pending",
      provider: { response_id: "resp_1" },
    });
    expect(clock.sleeps).toEqual([]);
  });

  it("continues polling if request state disappears between polls", async () => {
    const client = createFakeClient();
    client.responseCreateQueue.push({ id: "resp_1", status: "queued" });
    client.responseRetrieveQueue.push(
      { id: "resp_1", status: "queued" },
      { id: "resp_1", status: "completed", output_text: "done" },
    );
    const service = new ScientistService({
      config: testConfig({ instantTimeoutMs: 10 }),
      client,
      store: new OneMissingReadStore(),
      clock: new FakeClock(),
      pollIntervalMs: 5,
    });

    await expect(service.askInstant(input)).resolves.toMatchObject({
      status: "completed",
      answer: "done",
    });
  });

  it("rolls back quota when instant submission fails", async () => {
    const client = createFakeClient();
    client.failNextResponseCreate = new Error("network down");
    const store = new MemoryStateStore();
    const service = new ScientistService({
      config: testConfig(),
      client,
      store,
      clock: new FakeClock(),
    });

    await expect(service.askInstant(input)).rejects.toThrow("network down");
    await expect(service.getQuota()).resolves.toMatchObject({ used: 0, remaining: 3 });
    expect((await store.read()).requests).toEqual({});
  });

  it("reports failed instant requests", async () => {
    const state = emptyState();
    state.requests.asci_1 = {
      id: "asci_1",
      type: "instant",
      quotaEventId: "q",
      createdAt: 0,
      updatedAt: 0,
      status: "queued",
      responseId: "resp_1",
    };
    const client = createFakeClient();
    client.responseRetrieveQueue.push({
      id: "resp_1",
      status: "failed",
      incomplete_details: { reason: "max_output_tokens" },
    });
    const service = new ScientistService({
      config: testConfig(),
      client,
      store: new MemoryStateStore(state),
      clock: new FakeClock(10),
    });

    await expect(service.checkRequest("asci_1")).resolves.toEqual({
      requestId: "asci_1",
      type: "instant",
      status: "failed",
      provider: { response_id: "resp_1" },
      error: { reason: "max_output_tokens" },
    });
  });

  it("ignores disappeared requests during status update", async () => {
    const state = emptyState();
    state.requests.asci_1 = {
      id: "asci_1",
      type: "instant",
      quotaEventId: "q",
      createdAt: 0,
      updatedAt: 0,
      status: "queued",
      responseId: "resp_1",
    };
    const client = createFakeClient();
    client.responseRetrieveQueue.push({ id: "resp_1", status: "queued" });
    const service = new ScientistService({
      config: testConfig(),
      client,
      store: new DisappearingStore(state),
      clock: new FakeClock(),
    });

    await expect(service.checkRequest("asci_1")).resolves.toMatchObject({
      requestId: "asci_1",
      status: "queued",
    });
  });

  it("reports malformed instant metadata", async () => {
    const state = emptyState();
    state.requests.asci_1 = {
      id: "asci_1",
      type: "instant",
      quotaEventId: "q",
      createdAt: 0,
      updatedAt: 0,
      status: "queued",
    };
    const service = new ScientistService({
      config: testConfig(),
      client: createFakeClient(),
      store: new MemoryStateStore(state),
      clock: new FakeClock(),
    });

    await expect(service.checkRequest("asci_1")).resolves.toMatchObject({
      requestId: "asci_1",
      status: "failed",
      error: "OpenAI response ID was not returned.",
    });
  });

  it("submits deferred requests through files and batches", async () => {
    const client = createFakeClient();
    client.batchCreateQueue.push({
      id: "batch_1",
      status: "validating",
      input_file_id: "file_1",
      request_counts: { total: 0 },
    });
    const service = new ScientistService({
      config: testConfig(),
      client,
      store: new MemoryStateStore(),
      clock: new FakeClock(),
    });

    const result = await service.askDeferred(input);

    expect(result).toMatchObject({
      type: "deferred",
      status: "validating",
      quota: { used: 1, remaining: 2 },
      provider: {
        batch_id: "batch_1",
        status: "validating",
        input_file_id: "file_1",
        request_counts: { total: 0 },
      },
    });
    expect(client.fileCreates[0]).toMatchObject({
      filename: `${result.requestId}.jsonl`,
      purpose: "batch",
    });
    expect(JSON.parse(client.fileCreates[0].content)).toMatchObject({
      custom_id: result.requestId,
      url: "/v1/responses",
      body: { background: false, tools: [{ type: "web_search_preview" }] },
    });
    expect(client.batchCreates[0]).toMatchObject({
      input_file_id: "file_1",
      endpoint: "/v1/responses",
      completion_window: "24h",
    });
  });

  it("uses unknown status when deferred submission returns no status", async () => {
    const client = createFakeClient();
    client.batchCreateQueue.push({ id: "batch_1", input_file_id: "file_1" });
    const service = new ScientistService({
      config: testConfig(),
      client,
      store: new MemoryStateStore(),
      clock: new FakeClock(),
    });

    await expect(service.askDeferred(input)).resolves.toMatchObject({
      status: "unknown",
      provider: { status: undefined },
    });
  });

  it("rolls back quota when deferred file or batch submission fails", async () => {
    const fileClient = createFakeClient();
    fileClient.failNextFileCreate = new Error("file failed");
    const fileService = new ScientistService({
      config: testConfig(),
      client: fileClient,
      store: new MemoryStateStore(),
      clock: new FakeClock(),
    });
    await expect(fileService.askDeferred(input)).rejects.toThrow("file failed");
    await expect(fileService.getQuota()).resolves.toMatchObject({ used: 0 });

    const batchClient = createFakeClient();
    batchClient.failNextBatchCreate = new Error("batch failed");
    const batchService = new ScientistService({
      config: testConfig(),
      client: batchClient,
      store: new MemoryStateStore(),
      clock: new FakeClock(),
    });
    await expect(batchService.askDeferred(input)).rejects.toThrow("batch failed");
    await expect(batchService.getQuota()).resolves.toMatchObject({ used: 0 });
  });

  it("retrieves completed deferred output", async () => {
    const state = emptyState();
    state.requests.asci_1 = {
      id: "asci_1",
      type: "deferred",
      quotaEventId: "q",
      createdAt: 0,
      updatedAt: 0,
      status: "in_progress",
      batchId: "batch_1",
      customId: "asci_1",
      inputFileId: "file_1",
    };
    const client = createFakeClient();
    client.batchRetrieveQueue.push({
      id: "batch_1",
      status: "completed",
      input_file_id: "file_1",
      output_file_id: "file_output",
      request_counts: { total: 1, completed: 1, failed: 0 },
    });
    client.fileContentById.set(
      "file_output",
      JSON.stringify({
        custom_id: "asci_1",
        response: {
          status_code: 200,
          body: { output_text: "batch answer", usage: { total_tokens: 9 } },
        },
      }),
    );
    const service = new ScientistService({
      config: testConfig(),
      client,
      store: new MemoryStateStore(state),
      clock: new FakeClock(),
    });

    await expect(service.checkRequest("asci_1")).resolves.toMatchObject({
      requestId: "asci_1",
      type: "deferred",
      status: "completed",
      answer: "batch answer",
      usage: { total_tokens: 9 },
      provider: { output_file_id: "file_output" },
    });
  });

  it("retrieves deferred output failures and error-file failures", async () => {
    await expect(
      checkDeferredWithFile("file_output", {
        id: "batch_1",
        status: "completed",
        output_file_id: "file_output",
      }),
    ).resolves.toMatchObject({
      status: "failed",
      error: { code: "bad_request" },
    });

    await expect(
      checkDeferredWithFile("file_error", {
        id: "batch_1",
        status: "expired",
        error_file_id: "file_error",
      }),
    ).resolves.toMatchObject({
      status: "failed",
      error: { code: "batch_expired" },
    });
  });

  it("reports active, failed, malformed, and unknown deferred requests", async () => {
    await expect(checkDeferredWithFile("none", { id: "batch_1", status: "in_progress" })).resolves
      .toMatchObject({
        status: "in_progress",
        error: undefined,
      });

    await expect(
      checkDeferredWithCustomFile(
        "file_output",
        { id: "batch_1", status: "completed", output_file_id: "file_output" },
        JSON.stringify({ custom_id: "other", response: { body: { output_text: "skip" } } }),
      ),
    ).resolves.toMatchObject({
      status: "failed",
      error: undefined,
    });

    await expect(
      checkDeferredWithCustomFile(
        "file_error",
        { id: "batch_1", status: "expired", error_file_id: "file_error" },
        JSON.stringify({ custom_id: "other", error: { code: "skip" } }),
      ),
    ).resolves.toMatchObject({
      status: "failed",
      error: undefined,
    });

    await expect(checkDeferredWithFile("none", false as never)).resolves.toMatchObject({
      status: "failed",
      provider: { batch_id: undefined },
    });

    await expect(
      checkDeferredWithFile("none", {
        id: "batch_1",
        status: "failed",
        errors: { data: [{ message: "invalid" }] },
      }),
    ).resolves.toMatchObject({
      status: "failed",
      error: { data: [{ message: "invalid" }] },
    });

    const malformedState = emptyState();
    malformedState.requests.asci_1 = {
      id: "asci_1",
      type: "deferred",
      quotaEventId: "q",
      createdAt: 0,
      updatedAt: 0,
      status: "validating",
    };
    const malformedService = new ScientistService({
      config: testConfig(),
      client: createFakeClient(),
      store: new MemoryStateStore(malformedState),
      clock: new FakeClock(),
    });
    await expect(malformedService.checkRequest("asci_1")).resolves.toMatchObject({
      status: "failed",
      error: "Batch metadata is incomplete.",
    });

    await expect(malformedService.checkRequest("missing")).rejects.toThrow(
      "Unknown scientist request",
    );
  });

  it("enforces quota only on accepted questions", async () => {
    const service = new ScientistService({
      config: testConfig(),
      client: createFakeClient(),
      store: new MemoryStateStore(),
      clock: new FakeClock(100),
    });

    await service.askDeferred(input);
    await service.askDeferred(input);
    await service.getQuota();
    await service.askDeferred(input);
    await expect(service.askDeferred(input)).rejects.toThrow(QuotaExceededError);
    await expect(service.getQuota()).resolves.toMatchObject({
      used: 3,
      remaining: 0,
      resetAt: new Date(100 + QUOTA_WINDOW_MS).toISOString(),
    });
  });

  it("uses the configured quota policy", async () => {
    const service = new ScientistService({
      config: testConfig({ quotaLimit: 2, quotaWindowMs: 1_000 }),
      client: createFakeClient(),
      store: new MemoryStateStore(),
      clock: new FakeClock(100),
    });

    await service.askDeferred(input);
    await service.askDeferred(input);

    await expect(service.getQuota()).resolves.toMatchObject({
      limit: 2,
      windowMs: 1_000,
      used: 2,
      remaining: 0,
      resetAt: new Date(1_100).toISOString(),
    });
    await expect(service.askDeferred(input)).rejects.toThrow(QuotaExceededError);
  });

  it("formats tool results and errors as MCP content", () => {
    expect(formatToolResult({ ok: true })).toEqual({
      content: [{ type: "text", text: '{\n  "ok": true\n}' }],
      structuredContent: { ok: true },
    });
    expect(formatToolResult("plain")).toEqual({
      content: [{ type: "text", text: '{\n  "value": "plain"\n}' }],
      structuredContent: { value: "plain" },
    });
    expect(formatToolError(new QuotaExceededError("later"))).toMatchObject({
      isError: true,
      structuredContent: { remaining: 0, resetAt: "later" },
    });
    expect(formatToolError(new Error("boom"))).toMatchObject({
      isError: true,
      structuredContent: { error: "boom" },
    });
    expect(formatToolError("plain error")).toMatchObject({
      isError: true,
      structuredContent: { error: "plain error" },
    });
  });
});

async function checkDeferredWithFile(
  fileId: string,
  batch: Record<string, unknown>,
): Promise<ScientistResult> {
  return checkDeferredWithCustomFile(
    fileId,
    batch,
    JSON.stringify({
      custom_id: "asci_1",
      error: { code: fileId === "file_error" ? "batch_expired" : "bad_request" },
    }),
  );
}

async function checkDeferredWithCustomFile(
  fileId: string,
  batch: Record<string, unknown>,
  fileContent: string,
): Promise<ScientistResult> {
  const state = emptyState();
  state.requests.asci_1 = {
    id: "asci_1",
    type: "deferred",
    quotaEventId: "q",
    createdAt: 0,
    updatedAt: 0,
    status: "validating",
    batchId: "batch_1",
    customId: "asci_1",
  };
  const client = createFakeClient();
  client.batchRetrieveQueue.push(batch);
  client.fileContentById.set(fileId, fileContent);
  const service = new ScientistService({
    config: testConfig(),
    client,
    store: new MemoryStateStore(state),
    clock: new FakeClock(),
  });

  return service.checkRequest("asci_1");
}

class DisappearingStore implements StateStore {
  private reads = 0;

  constructor(private readonly firstState: ScientistState) {}

  async read(): Promise<ScientistState> {
    this.reads += 1;
    return this.reads === 1 ? structuredClone(this.firstState) : emptyState();
  }

  async write(): Promise<void> {}
}

class OneMissingReadStore implements StateStore {
  private readonly memory = new MemoryStateStore();
  private reads = 0;

  async read(): Promise<ScientistState> {
    this.reads += 1;
    return this.reads === 3 ? emptyState() : this.memory.read();
  }

  async write(state: ScientistState): Promise<void> {
    await this.memory.write(state);
  }
}
