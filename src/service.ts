import { randomUUID } from "node:crypto";
import { NotFoundError, QuotaExceededError } from "./errors.js";
import {
  buildBatchJsonl,
  buildResponseBody,
  extractResponseText,
  responseId,
  responseStatus,
  responseUsage,
  type Citation,
  type ScientistInput,
} from "./openaiPayloads.js";
import type { ScientistOpenAIClient } from "./openaiClient.js";
import { findBatchResult } from "./batchResults.js";
import {
  reserveQuota,
  rollbackQuota,
  snapshotQuota,
  type QuotaPolicy,
  type QuotaSnapshot,
} from "./quota.js";
import type { Clock } from "./clock.js";
import type { RuntimeConfig } from "./config.js";
import type { StateStore, StoredRequest } from "./state.js";

const DEFAULT_POLL_INTERVAL_MS = 2_000;
const ACTIVE_RESPONSE_STATUSES = new Set(["queued", "in_progress"]);
const ACTIVE_BATCH_STATUSES = new Set(["validating", "in_progress", "finalizing", "cancelling"]);

export interface ScientistServiceOptions {
  config: RuntimeConfig;
  client: ScientistOpenAIClient;
  store: StateStore;
  clock: Clock;
  pollIntervalMs?: number;
}

export interface ScientistResult {
  requestId: string;
  type: "instant" | "deferred";
  status: string;
  answer?: string;
  citations?: Citation[];
  usage?: unknown;
  quota?: QuotaSnapshot;
  provider?: Record<string, unknown>;
  error?: unknown;
}

export class ScientistService {
  private readonly config: RuntimeConfig;
  private readonly client: ScientistOpenAIClient;
  private readonly store: StateStore;
  private readonly clock: Clock;
  private readonly pollIntervalMs: number;
  private readonly quotaPolicy: QuotaPolicy;

  constructor(options: ScientistServiceOptions) {
    this.config = options.config;
    this.client = options.client;
    this.store = options.store;
    this.clock = options.clock;
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.quotaPolicy = {
      limit: options.config.quotaLimit,
      windowMs: options.config.quotaWindowMs,
    };
  }

  async askInstant(input: ScientistInput): Promise<ScientistResult> {
    const now = this.clock.now();
    const state = await this.store.read();
    const reservation = reserveQuota(state, now, this.quotaPolicy);
    const requestId = createRequestId();

    try {
      const response = await this.client.responses.create(
        buildResponseBody(this.config, input, requestId, true),
      );
      const stored = createStoredRequest({
        id: requestId,
        type: "instant",
        quotaEventId: reservation.eventId,
        now,
        status: responseStatus(response),
        responseId: responseId(response),
      });
      state.requests[requestId] = stored;
      await this.store.write(state);

      return this.pollInstant(stored, reservation.snapshot);
    } catch (error) {
      rollbackQuota(state, reservation.eventId);
      await this.store.write(state);
      throw error;
    }
  }

  async askDeferred(input: ScientistInput): Promise<ScientistResult> {
    const now = this.clock.now();
    const state = await this.store.read();
    const reservation = reserveQuota(state, now, this.quotaPolicy);
    const requestId = createRequestId();

    try {
      const file = await this.client.files.create({
        content: buildBatchJsonl(this.config, input, requestId),
        filename: `${requestId}.jsonl`,
        purpose: "batch",
      });
      const batch = await this.client.batches.create({
        input_file_id: file.id,
        endpoint: "/v1/responses",
        completion_window: "24h",
        metadata: {
          app: "ask_scientist",
          request_id: requestId,
        },
      });
      const status = readString(batch, "status") ?? "unknown";
      state.requests[requestId] = createStoredRequest({
        id: requestId,
        type: "deferred",
        quotaEventId: reservation.eventId,
        now,
        status,
        batchId: readString(batch, "id"),
        inputFileId: file.id,
        customId: requestId,
      });
      await this.store.write(state);

      return {
        requestId,
        type: "deferred",
        status,
        quota: reservation.snapshot,
        provider: summarizeBatch(batch),
      };
    } catch (error) {
      rollbackQuota(state, reservation.eventId);
      await this.store.write(state);
      throw error;
    }
  }

  async checkRequest(requestId: string): Promise<ScientistResult> {
    const state = await this.store.read();
    const stored = state.requests[requestId];
    if (!stored) {
      throw new NotFoundError(`Unknown scientist request: ${requestId}`);
    }

    if (stored.type === "instant") {
      return this.checkInstant(stored);
    }
    return this.checkDeferred(stored);
  }

  async getQuota(): Promise<QuotaSnapshot> {
    const state = await this.store.read();
    return snapshotQuota(state, this.clock.now(), this.quotaPolicy);
  }

  private async pollInstant(
    stored: StoredRequest,
    quota: QuotaSnapshot,
  ): Promise<ScientistResult> {
    const deadline = this.clock.now() + this.config.instantTimeoutMs;
    let current = stored;

    while (current.responseId && this.clock.now() <= deadline) {
      const result = await this.checkInstant(current, quota);
      if (!ACTIVE_RESPONSE_STATUSES.has(result.status)) {
        return result;
      }
      if (this.clock.now() + this.pollIntervalMs > deadline) {
        break;
      }
      await this.clock.sleep(this.pollIntervalMs);
      const state = await this.store.read();
      current = state.requests[stored.id] ?? current;
    }

    return {
      requestId: stored.id,
      type: "instant",
      status: "pending",
      quota,
      provider: { response_id: stored.responseId },
    };
  }

  private async checkInstant(
    stored: StoredRequest,
    quota?: QuotaSnapshot,
  ): Promise<ScientistResult> {
    if (!stored.responseId) {
      return {
        requestId: stored.id,
        type: "instant",
        status: "failed",
        quota,
        error: "OpenAI response ID was not returned.",
      };
    }

    const response = await this.client.responses.retrieve(stored.responseId);
    const status = responseStatus(response);
    await this.updateStoredRequest(stored.id, {
      status,
    });

    if (status === "completed") {
      const extracted = extractResponseText(response);
      return {
        requestId: stored.id,
        type: "instant",
        status,
        answer: extracted.text,
        citations: extracted.citations,
        usage: responseUsage(response),
        quota,
        provider: { response_id: stored.responseId },
      };
    }

    if (ACTIVE_RESPONSE_STATUSES.has(status)) {
      return {
        requestId: stored.id,
        type: "instant",
        status,
        quota,
        provider: { response_id: stored.responseId },
      };
    }

    return {
      requestId: stored.id,
      type: "instant",
      status,
      quota,
      provider: { response_id: stored.responseId },
      error: readUnknown(response, "error") ?? readUnknown(response, "incomplete_details"),
    };
  }

  private async checkDeferred(stored: StoredRequest): Promise<ScientistResult> {
    if (!stored.batchId || !stored.customId) {
      return {
        requestId: stored.id,
        type: "deferred",
        status: "failed",
        error: "Batch metadata is incomplete.",
      };
    }

    const batch = await this.client.batches.retrieve(stored.batchId);
    const status = readString(batch, "status") ?? "unknown";
    const outputFileId = readString(batch, "output_file_id");
    const errorFileId = readString(batch, "error_file_id");
    await this.updateStoredRequest(stored.id, {
      status,
      outputFileId,
      errorFileId,
    });

    if (outputFileId) {
      const parsed = findBatchResult(await this.client.files.content(outputFileId), stored.customId);
      if (parsed?.kind === "success") {
        return {
          requestId: stored.id,
          type: "deferred",
          status,
          answer: parsed.extracted.text,
          citations: parsed.extracted.citations,
          usage: parsed.usage,
          provider: summarizeBatch(batch),
        };
      }
      if (parsed?.kind === "failure") {
        return {
          requestId: stored.id,
          type: "deferred",
          status: "failed",
          error: parsed.error,
          provider: summarizeBatch(batch),
        };
      }
    }

    if (errorFileId) {
      const parsed = findBatchResult(await this.client.files.content(errorFileId), stored.customId);
      if (parsed?.kind === "failure") {
        return {
          requestId: stored.id,
          type: "deferred",
          status: "failed",
          error: parsed.error,
          provider: summarizeBatch(batch),
        };
      }
    }

    return {
      requestId: stored.id,
      type: "deferred",
      status: ACTIVE_BATCH_STATUSES.has(status) ? status : "failed",
      provider: summarizeBatch(batch),
      error: ACTIVE_BATCH_STATUSES.has(status) ? undefined : readUnknown(batch, "errors"),
    };
  }

  private async updateStoredRequest(
    requestId: string,
    updates: Partial<StoredRequest>,
  ): Promise<void> {
    const state = await this.store.read();
    const current = state.requests[requestId];
    if (!current) {
      return;
    }
    state.requests[requestId] = {
      ...current,
      ...updates,
      updatedAt: this.clock.now(),
    };
    await this.store.write(state);
  }
}

export function formatToolResult(result: unknown): {
  content: Array<{ type: "text"; text: string }>;
  structuredContent: Record<string, unknown>;
} {
  const structuredContent = toStructuredContent(result);
  return {
    content: [{ type: "text", text: JSON.stringify(structuredContent, null, 2) }],
    structuredContent,
  };
}

export function formatToolError(error: unknown): {
  content: Array<{ type: "text"; text: string }>;
  structuredContent: Record<string, unknown>;
  isError: true;
} {
  const structuredContent =
    error instanceof QuotaExceededError
      ? { error: error.message, remaining: error.remaining, resetAt: error.resetAt }
      : { error: error instanceof Error ? error.message : String(error) };

  return {
    content: [{ type: "text", text: JSON.stringify(structuredContent, null, 2) }],
    structuredContent,
    isError: true,
  };
}

function toStructuredContent(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return { value };
}

function createRequestId(): string {
  return `asci_${randomUUID().replaceAll("-", "")}`;
}

function createStoredRequest(input: {
  id: string;
  type: "instant" | "deferred";
  quotaEventId: string;
  now: number;
  status: string;
  responseId?: string;
  batchId?: string;
  customId?: string;
  inputFileId?: string;
}): StoredRequest {
  return {
    id: input.id,
    type: input.type,
    quotaEventId: input.quotaEventId,
    createdAt: input.now,
    updatedAt: input.now,
    status: input.status,
    responseId: input.responseId,
    batchId: input.batchId,
    customId: input.customId,
    inputFileId: input.inputFileId,
  };
}

function summarizeBatch(batch: unknown): Record<string, unknown> {
  return {
    batch_id: readString(batch, "id"),
    status: readString(batch, "status"),
    input_file_id: readString(batch, "input_file_id"),
    output_file_id: readString(batch, "output_file_id"),
    error_file_id: readString(batch, "error_file_id"),
    request_counts: readUnknown(batch, "request_counts"),
  };
}

function readString(value: unknown, key: string): string | undefined {
  const result = readUnknown(value, key);
  return typeof result === "string" ? result : undefined;
}

function readUnknown(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}
