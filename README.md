# Ask Scientist

`ask_scientist` is a local stdio MCP server that offers rate-limited access to
a specialized scientist for weather prediction, market prediction, and applied
mathematics. It wraps OpenAI `gpt-5.5-pro`, makes OpenAI web search available to
the scientist on every question, and enforces a local quota of 3 accepted
questions per 6-hour sliding window.

## Installation

For external users, see [INSTALL.md](./INSTALL.md).

- Claude Desktop: download the versioned `.mcpb` from GitHub Releases.
- Codex, Cursor, and other MCP clients: use the npm package with `npx`.

```json
{
  "mcpServers": {
    "ask_scientist": {
      "command": "npx",
      "args": ["-y", "@micka33/ask-scientist@latest"],
      "env": {
        "OPENAI_API_KEY": "REPLACE_WITH_OPENAI_API_KEY",
        "ASK_SCIENTIST_STATE_DIR": "/Users/you/.ask-scientist"
      }
    }
  }
}
```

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

Runtime settings are read from the MCP launch environment, which matches the
recommended MCPB wiring for sensitive user configuration. The server does not
load `.env` files. CLI flags remain supported as explicit overrides for local
debugging.

```bash
OPENAI_API_KEY=REPLACE_WITH_OPENAI_API_KEY \
ASK_SCIENTIST_STATE_DIR=/Users/mickael/.ask-scientist \
ASK_SCIENTIST_MODEL=gpt-5.5-pro \
ASK_SCIENTIST_INSTANT_TIMEOUT_MS=1200000 \
npx -y @micka33/ask-scientist@latest
```

Supported environment variables:

- `OPENAI_API_KEY`
- `ASK_SCIENTIST_STATE_DIR`
- `ASK_SCIENTIST_MODEL`
- `ASK_SCIENTIST_INSTANT_TIMEOUT_MS`

Supported override flags:

- `--openai-api-key`
- `--state-dir`
- `--model`
- `--instant-timeout-ms`

Local example configs are in:

- `config/codex.mcp.json`
- `config/claude_desktop_config.json`
- `config/cursor.mcp.json`

Replace `REPLACE_WITH_OPENAI_API_KEY` with the key you want the client to pass.
Direct MCP config storage can expose the key in local JSON files and the
launched server environment, so keep those config files local, private, and
outside version control.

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

The MCPB manifest uses install-time `user_config` values and passes them through
`server.mcp_config.env` to the bundled server. The `openaiApiKey` field is
marked `sensitive: true` so supported hosts store it as a sensitive value.

Release tags named `v<package-version>` publish the npm package and attach a
versioned `.mcpb` asset to the GitHub Release.

## Local State

The configured state directory stores:

- quota timestamps;
- request IDs;
- OpenAI response, batch, and file IDs;
- request status metadata.

It does not store API keys, questions, contexts, or model answers by default.
