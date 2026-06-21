import { describe, expect, it } from "vitest";
import { createMcpServer } from "../src/mcpServer.js";

describe("createMcpServer", () => {
  it("registers all tools and routes successful calls", async () => {
    const calls: Array<[string, unknown]> = [];
    const service = {
      askInstant: async (input: unknown) => {
        calls.push(["instant", input]);
        return { ok: "instant" };
      },
      askDeferred: async (input: unknown) => {
        calls.push(["deferred", input]);
        return { ok: "deferred" };
      },
      checkRequest: async (requestId: string) => {
        calls.push(["check", requestId]);
        return { ok: "check" };
      },
      getQuota: async () => {
        calls.push(["quota", undefined]);
        return { ok: "quota" };
      },
    };
    const tools = registeredTools(createMcpServer(service as never));

    expect(Object.keys(tools).sort()).toEqual([
      "ask_scientist_deferred",
      "ask_scientist_instant",
      "check_scientist_request",
      "get_scientist_quota",
    ]);

    await expect(
      tools.ask_scientist_instant.handler({ question: "q", context: "c" }),
    ).resolves.toMatchObject({ structuredContent: { ok: "instant" } });
    await expect(
      tools.ask_scientist_deferred.handler({ question: "q", context: "c" }),
    ).resolves.toMatchObject({ structuredContent: { ok: "deferred" } });
    await expect(
      tools.check_scientist_request.handler({ request_id: "asci_1" }),
    ).resolves.toMatchObject({ structuredContent: { ok: "check" } });
    await expect(tools.get_scientist_quota.handler({})).resolves.toMatchObject({
      structuredContent: { ok: "quota" },
    });

    expect(calls).toEqual([
      ["instant", { question: "q", context: "c" }],
      ["deferred", { question: "q", context: "c" }],
      ["check", "asci_1"],
      ["quota", undefined],
    ]);
  });

  it("formats tool errors", async () => {
    const tools = registeredTools(
      createMcpServer({
        askInstant: async () => {
          throw new Error("boom");
        },
        askDeferred: async () => ({}),
        checkRequest: async () => ({}),
        getQuota: async () => ({}),
      } as never),
    );

    await expect(
      tools.ask_scientist_instant.handler({ question: "q", context: "c" }),
    ).resolves.toMatchObject({
      isError: true,
      structuredContent: { error: "boom" },
    });
  });
});

function registeredTools(server: unknown): Record<string, { handler(input: unknown): Promise<unknown> }> {
  return (server as { _registeredTools: Record<string, { handler(input: unknown): Promise<unknown> }> })
    ._registeredTools;
}
