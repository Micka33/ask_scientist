import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { formatToolError, formatToolResult, type ScientistService } from "./service.js";

export const ASK_TOOL_SCHEMA = {
  question: z.string().min(1),
  context: z.string(),
};

export function createMcpServer(service: ScientistService): McpServer {
  const server = new McpServer({
    name: "ask_scientist",
    version: "0.1.0",
  });

  server.registerTool(
    "ask_scientist_instant",
    {
      title: "Ask Scientist Instantly",
      description:
        "Ask the specialized scientist a question and wait up to 20 minutes for an answer.",
      inputSchema: ASK_TOOL_SCHEMA,
    },
    async (input) =>
      runTool(() =>
        service.askInstant({
          question: input.question,
          context: input.context,
        }),
      ),
  );

  server.registerTool(
    "ask_scientist_deferred",
    {
      title: "Ask Scientist Deferred",
      description:
        "Submit a specialized scientist question through OpenAI Batch for completion within 24 hours.",
      inputSchema: ASK_TOOL_SCHEMA,
    },
    async (input) =>
      runTool(() =>
        service.askDeferred({
          question: input.question,
          context: input.context,
        }),
      ),
  );

  server.registerTool(
    "check_scientist_request",
    {
      title: "Check Scientist Request",
      description: "Check status or retrieve the result for a previous scientist request.",
      inputSchema: {
        request_id: z.string().min(1),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async (input) => runTool(() => service.checkRequest(input.request_id)),
  );

  server.registerTool(
    "get_scientist_quota",
    {
      title: "Get Scientist Quota",
      description: "Inspect the remaining local scientist-call quota.",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
      },
    },
    async () => runTool(() => service.getQuota()),
  );

  return server;
}

async function runTool<T>(callback: () => Promise<T>) {
  try {
    return formatToolResult(await callback());
  } catch (error) {
    return formatToolError(error);
  }
}
