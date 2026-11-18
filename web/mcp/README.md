# better-me MCP server

A second front door to the same data, for a model instead of a browser. See
PLAN.md §6 (P8). The web app does not use this; Claude Desktop does.

## Slice 1: `get_today` (read-only)

Returns one day's habits (value plus a neutral verdict) and routines (cue such
as "After the pharmacy visit", step count, done today).

## Run it

```bash
cd web
npm run mcp           # speaks MCP over stdio; logs go to stderr
npm run mcp:inspect   # opens the MCP Inspector to see raw tools/list and tools/call
```

It reads the same SQLite file as the app (`web/.data/better-me.db`, or
`BETTER_ME_DB_PATH`). Set `BETTER_ME_STORE=fixtures BETTER_ME_SEED=demo` to
try it against the demo data.

## Connect Claude Desktop

Settings → Developer → Edit Config, then add (use your own absolute path):

```json
{
  "mcpServers": {
    "better-me": {
      "command": "npm",
      "args": ["run", "--silent", "mcp"],
      "cwd": "/ABSOLUTE/PATH/TO/better-me/web",
      "env": { "BETTER_ME_DB_PATH": "/ABSOLUTE/PATH/TO/better-me/web/.data/better-me.db" }
    }
  }
}
```

If your Claude Desktop version ignores `cwd`, use
`"command": "npx", "args": ["--prefix", "/ABSOLUTE/PATH/TO/better-me/web", "tsx", "/ABSOLUTE/PATH/TO/better-me/web/mcp/server.ts"]`
with the same `env`.

To watch every message, add `"BETTER_ME_MCP_TRACE": "/tmp/better-me-mcp.jsonl"` to `env`. See [docs/MCP.md](../../docs/MCP.md).

Restart Claude Desktop and ask "what have I logged in better-me today?".

## MCP vs the web app, in this repo

| | Web app | MCP server |
|---|---|---|
| Caller | Pages and server actions we wrote | A model, choosing tools at runtime |
| Contract | TypeScript function signatures | Tool name, description and JSON Schema (from the zod `inputSchema`) sent in `tools/list` |
| Transport | HTTP (Next.js) | stdio (JSON-RPC over stdin/stdout) |
| Logic | `src/lib/*` | The same `src/lib/*`. `mcp/server.ts` is a thin adapter |

## Next slices

1. `log_entry` (first write), with a promptfoo eval that checks "10:05, walked after" turns into the right calls.
2. `get_week`, plus a `habits://week` resource for the Sunday review.
3. `set_first_action`, which pairs with a "choose tomorrow" routine step.
