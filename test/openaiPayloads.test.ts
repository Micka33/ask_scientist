import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL } from "../src/config.js";
import {
  buildBatchJsonl,
  buildResponseBody,
  extractResponseText,
  responseId,
  responseStatus,
  responseUsage,
} from "../src/openaiPayloads.js";

describe("openai payload helpers", () => {
  it("builds Responses API bodies with background and web search", () => {
    const body = buildResponseBody(
      { model: DEFAULT_MODEL },
      { question: "Will it rain?", context: "Paris tomorrow" },
      "asci_1",
      true,
    );

    expect(body).toMatchObject({
      model: DEFAULT_MODEL,
      background: true,
      store: true,
      tools: [{ type: "web_search_preview" }],
      metadata: { app: "ask_scientist", request_id: "asci_1" },
    });
    expect(JSON.stringify(body)).toContain("Question:\\nWill it rain?");
    expect(JSON.stringify(body)).toContain("Context:\\nParis tomorrow");
  });

  it("builds one-request Batch JSONL for /v1/responses", () => {
    const jsonl = buildBatchJsonl(
      { model: "custom-model" },
      { question: "Q", context: "C" },
      "asci_2",
    );
    const parsed = JSON.parse(jsonl);

    expect(jsonl.endsWith("\n")).toBe(true);
    expect(parsed).toMatchObject({
      custom_id: "asci_2",
      method: "POST",
      url: "/v1/responses",
      body: {
        model: "custom-model",
        background: false,
        tools: [{ type: "web_search_preview" }],
      },
    });
  });

  it("extracts direct output text and usage", () => {
    const response = {
      id: "resp_1",
      status: "completed",
      output_text: "direct",
      usage: { total_tokens: 1 },
    };

    expect(extractResponseText(response)).toEqual({ text: "direct", citations: [] });
    expect(responseStatus(response)).toBe("completed");
    expect(responseId(response)).toBe("resp_1");
    expect(responseUsage(response)).toEqual({ total_tokens: 1 });
  });

  it("extracts message text parts and unique citations", () => {
    const response = {
      output: [
        {
          content: [
            {
              type: "output_text",
              text: "part one",
              annotations: [
                null,
                { url: "https://example.com/a", title: "A" },
                { url: "https://example.com/a", title: "Duplicate" },
                { url: 7 },
              ],
            },
            {
              type: "output_text",
              text: 123,
              annotations: [{ url: "https://example.com/b" }],
            },
            {
              type: "output_text",
              text: 456,
            },
          ],
        },
        { content: "bad" },
        null,
        {
          content: [{ type: "output_text", text: "part two", annotations: [] }],
        },
      ],
    };

    expect(extractResponseText(response)).toEqual({
      text: "part one\npart two",
      citations: [
        { url: "https://example.com/a", title: "A" },
        { url: "https://example.com/b", title: undefined },
      ],
    });
  });

  it("handles missing fields", () => {
    expect(extractResponseText({ output: [{ content: [{ type: "other" }] }] })).toEqual({
      text: "",
      citations: [],
    });
    expect(extractResponseText({ output: "bad" })).toEqual({ text: "", citations: [] });
    expect(responseStatus(null)).toBe("unknown");
    expect(responseId({})).toBe("");
    expect(responseUsage(null)).toBeUndefined();
  });
});
