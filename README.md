# Ask Scientist

`ask_scientist` is a local stdio MCP server that offers rate-limited access to
a specialized scientist for weather prediction, market prediction, and applied
mathematics. It wraps OpenAI `gpt-5.5-pro`, makes OpenAI web search available to
the scientist on every question, and enforces a local quota of 3 accepted
questions per 6-hour sliding window.

## Tools

- `ask_scientist_instant`
  - Input: `question: string`, `context: string`
  - Starts a background Responses API request and polls up to 20 minutes.
  - Returns the answer when complete, or a request ID if still pending.
- `ask_scientist_deferred`
  - Input: `question: string`, `context: string`
  - Creates a one-request Batch API job targeting `/v1/responses`.
  - Returns a request ID and Batch metadata for later lookup.
- `check_scientist_request`
  - Input: `request_id: string`
  - Retrieves status or result for an instant or deferred request.
- `get_scientist_quota`
  - Input: none
  - Returns remaining calls, limit, window, and reset time.

Only accepted instant/deferred questions consume quota. Status and quota checks
are free.

## Runtime Configuration

This server intentionally does not load `.env` files and does not read runtime
settings from environment variables. All runtime settings are passed by the MCP
client configuration as process arguments:

```bash
node /Users/mickael/Documents/perso/ask_scientist/dist/index.js \
  --openai-api-key REPLACE_WITH_OPENAI_API_KEY \
  --state-dir /Users/mickael/.ask-scientist \
  --model gpt-5.5-pro \
  --instant-timeout-ms 1200000
```

Local example configs are in:

- `config/codex.mcp.json`
- `config/claude_desktop_config.json`
- `config/cursor.mcp.json`

Replace `REPLACE_WITH_OPENAI_API_KEY` with the key you want the client to pass.
Direct MCP config storage can expose the key in local JSON files and process
arguments, so keep those config files local, private, and outside version
control.

## Local Development

```bash
npm install
npm run build
npm run test:coverage
```

The default test suite uses fake OpenAI clients and does not make live API
calls.

## MCPB Bundle

Build and validate the MCPB package:

```bash
npm run bundle
npm run mcpb:validate
npm run mcpb:pack
```

The MCPB manifest uses install-time `user_config` values and passes them as
arguments to the bundled server. The `openaiApiKey` field is marked
`sensitive: true` so supported hosts store it as a sensitive value.

## Local State

The configured `--state-dir` stores:

- quota timestamps;
- request IDs;
- OpenAI response, batch, and file IDs;
- request status metadata.

It does not store API keys, questions, contexts, or model answers by default.
