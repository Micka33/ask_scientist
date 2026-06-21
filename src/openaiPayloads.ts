import type { RuntimeConfig } from "./config.js";
import { SCIENTIST_INSTRUCTIONS } from "./scientistPrompt.js";

export interface ScientistInput {
  question: string;
  context: string;
}

export interface Citation {
  title?: string;
  url: string;
}

export interface ExtractedText {
  text: string;
  citations: Citation[];
}

export function buildResponseBody(
  config: Pick<RuntimeConfig, "model">,
  input: ScientistInput,
  requestId: string,
  background: boolean,
): Record<string, unknown> {
  return {
    model: config.model,
    instructions: SCIENTIST_INSTRUCTIONS,
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: formatQuestion(input),
          },
        ],
      },
    ],
    tools: [{ type: "web_search_preview" }],
    background,
    store: true,
    metadata: {
      app: "ask_scientist",
      request_id: requestId,
    },
  };
}

export function buildBatchJsonl(
  config: Pick<RuntimeConfig, "model">,
  input: ScientistInput,
  requestId: string,
): string {
  return `${JSON.stringify({
    custom_id: requestId,
    method: "POST",
    url: "/v1/responses",
    body: buildResponseBody(config, input, requestId, false),
  })}\n`;
}

export function extractResponseText(response: unknown): ExtractedText {
  const direct = readString(response, ["output_text"]);
  if (direct) {
    return { text: direct, citations: extractCitations(response) };
  }

  const texts: string[] = [];
  for (const part of outputTextParts(response)) {
    if (typeof part.text === "string") {
      texts.push(part.text);
    }
  }

  return {
    text: texts.join("\n").trim(),
    citations: extractCitations(response),
  };
}

export function responseStatus(response: unknown): string {
  return readString(response, ["status"]) ?? "unknown";
}

export function responseId(response: unknown): string {
  return readString(response, ["id"]) ?? "";
}

export function responseUsage(response: unknown): unknown {
  return readPath(response, ["usage"]);
}

function formatQuestion(input: ScientistInput): string {
  return `Question:\n${input.question}\n\nContext:\n${input.context}`;
}

function extractCitations(response: unknown): Citation[] {
  const citations = new Map<string, Citation>();
  for (const part of outputTextParts(response)) {
    const annotations = Array.isArray(part.annotations) ? part.annotations : [];
    for (const annotation of annotations) {
      if (!isRecord(annotation)) {
        continue;
      }
      const url = typeof annotation.url === "string" ? annotation.url : undefined;
      if (!url) {
        continue;
      }
      if (!citations.has(url)) {
        citations.set(url, {
          url,
          title: typeof annotation.title === "string" ? annotation.title : undefined,
        });
      }
    }
  }
  return [...citations.values()];
}

function outputTextParts(response: unknown): Array<Record<string, unknown>> {
  const output = readPath(response, ["output"]);
  if (!Array.isArray(output)) {
    return [];
  }

  return output.flatMap((item) => {
    if (!isRecord(item) || !Array.isArray(item.content)) {
      return [];
    }
    return item.content.filter(
      (part): part is Record<string, unknown> =>
        isRecord(part) && part.type === "output_text",
    );
  });
}

function readString(value: unknown, path: string[]): string | undefined {
  const result = readPath(value, path);
  return typeof result === "string" ? result : undefined;
}

function readPath(value: unknown, path: string[]): unknown {
  let cursor = value;
  for (const key of path) {
    if (!isRecord(cursor)) {
      return undefined;
    }
    cursor = cursor[key];
  }
  return cursor;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
