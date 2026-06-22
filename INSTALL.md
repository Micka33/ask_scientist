# Install Ask Scientist

Ask Scientist has two supported local install paths.

## Claude Desktop: MCPB

1. Download `ask-scientist-<version>.mcpb` from the latest GitHub Release.
2. Install the `.mcpb` file in Claude Desktop.
3. Fill in the install-time configuration:
   - OpenAI API key
   - state directory
   - model, default `gpt-5.5-pro`
   - instant timeout, default `1200000`
   - quota limit, default `3`
   - quota window in hours, default `6`

Claude stores the API key as a sensitive user-config value when the host
supports MCPB sensitive fields.

## Codex, Cursor, and Other MCP Clients: npm

Use the npm package through `npx`; users do not need to clone this repository.

```json
{
  "mcpServers": {
    "ask_scientist": {
      "command": "npx",
      "args": ["-y", "@micka33/ask-scientist@latest"],
      "env": {
        "OPENAI_API_KEY": "REPLACE_WITH_OPENAI_API_KEY",
        "ASK_SCIENTIST_STATE_DIR": "/Users/you/.ask-scientist",
        "ASK_SCIENTIST_MODEL": "gpt-5.5-pro",
        "ASK_SCIENTIST_INSTANT_TIMEOUT_MS": "1200000",
        "ASK_SCIENTIST_QUOTA_LIMIT": "3",
        "ASK_SCIENTIST_QUOTA_WINDOW_HOURS": "6"
      }
    }
  }
}
```

Only `OPENAI_API_KEY` and `ASK_SCIENTIST_STATE_DIR` are required. The model,
timeout, quota limit, and quota window values shown above are the defaults.

To allow 3 accepted questions per 24 hours, set:

```json
{
  "ASK_SCIENTIST_QUOTA_LIMIT": "3",
  "ASK_SCIENTIST_QUOTA_WINDOW_HOURS": "24"
}
```

Direct MCP config storage can expose the key in local client configuration
files and in the launched server environment. Keep those files local and
private.

## Local Development Install

For development from a checkout:

```bash
npm install
npm run build
```

Then point your MCP client at the local build:

```json
{
  "mcpServers": {
    "ask_scientist": {
      "command": "node",
      "args": ["/absolute/path/to/ask_scientist/dist/index.js"],
      "env": {
        "OPENAI_API_KEY": "REPLACE_WITH_OPENAI_API_KEY",
        "ASK_SCIENTIST_STATE_DIR": "/Users/you/.ask-scientist",
        "ASK_SCIENTIST_QUOTA_LIMIT": "3",
        "ASK_SCIENTIST_QUOTA_WINDOW_HOURS": "6"
      }
    }
  }
}
```
