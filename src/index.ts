#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { parseArgs } from "./config.js";
import { createMcpServer } from "./mcpServer.js";
import { createOpenAIClient } from "./openaiClient.js";
import { ScientistService } from "./service.js";
import { systemClock } from "./clock.js";
import { FileStateStore } from "./state.js";

async function main(argv: string[]): Promise<void> {
  const config = parseArgs(argv);
  const service = new ScientistService({
    config,
    client: createOpenAIClient(config.openaiApiKey),
    store: new FileStateStore(config.stateDir),
    clock: systemClock,
  });
  const server = createMcpServer(service);
  await server.connect(new StdioServerTransport());
}

main(process.argv.slice(2)).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`ask_scientist failed to start: ${message}`);
  process.exit(1);
});
