import { extractResponseText, responseUsage, type ExtractedText } from "./openaiPayloads.js";

export interface BatchLineSuccess {
  kind: "success";
  customId: string;
  statusCode: number;
  requestId?: string;
  body: unknown;
  extracted: ExtractedText;
  usage: unknown;
}

export interface BatchLineFailure {
  kind: "failure";
  customId: string;
  error: unknown;
}

export type BatchLineResult = BatchLineSuccess | BatchLineFailure;

export function findBatchResult(jsonl: string, customId: string): BatchLineResult | null {
  for (const line of jsonl.split(/\r?\n/)) {
    if (!line.trim()) {
      continue;
    }

    const parsed = JSON.parse(line) as Record<string, unknown>;
    if (parsed.custom_id !== customId) {
      continue;
    }

    if (parsed.error) {
      return {
        kind: "failure",
        customId,
        error: parsed.error,
      };
    }

    const response = readRecord(parsed.response);
    const body = response?.body;
    return {
      kind: "success",
      customId,
      statusCode: typeof response?.status_code === "number" ? response.status_code : 0,
      requestId: typeof response?.request_id === "string" ? response.request_id : undefined,
      body,
      extracted: extractResponseText(body),
      usage: responseUsage(body),
    };
  }

  return null;
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : undefined;
}
