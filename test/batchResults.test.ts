import { describe, expect, it } from "vitest";
import { findBatchResult } from "../src/batchResults.js";

describe("findBatchResult", () => {
  it("returns matching successful output by custom id", () => {
    const jsonl = [
      "",
      JSON.stringify({ custom_id: "other", response: { body: { output_text: "skip" } } }),
      JSON.stringify({
        custom_id: "asci_1",
        response: {
          status_code: 200,
          request_id: "req_1",
          body: {
            output_text: "answer",
            usage: { total_tokens: 4 },
          },
        },
      }),
    ].join("\n");

    expect(findBatchResult(jsonl, "asci_1")).toEqual({
      kind: "success",
      customId: "asci_1",
      statusCode: 200,
      requestId: "req_1",
      body: { output_text: "answer", usage: { total_tokens: 4 } },
      extracted: { text: "answer", citations: [] },
      usage: { total_tokens: 4 },
    });
  });

  it("returns matching failure output", () => {
    expect(
      findBatchResult(
        JSON.stringify({
          custom_id: "asci_1",
          error: { code: "batch_expired" },
        }),
        "asci_1",
      ),
    ).toEqual({
      kind: "failure",
      customId: "asci_1",
      error: { code: "batch_expired" },
    });
  });

  it("handles missing matches and malformed response objects", () => {
    expect(findBatchResult("", "missing")).toBeNull();
    expect(findBatchResult(JSON.stringify({ custom_id: "x", response: null }), "x")).toEqual({
      kind: "success",
      customId: "x",
      statusCode: 0,
      requestId: undefined,
      body: undefined,
      extracted: { text: "", citations: [] },
      usage: undefined,
    });
  });
});
