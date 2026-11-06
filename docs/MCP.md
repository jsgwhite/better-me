# MCP in better-me

How the MCP server works, what goes over the wire, and how to debug it.
Updated with every new tool. Setup steps are in [`web/mcp/README.md`](../web/mcp/README.md).

## 1. The pieces

```mermaid
flowchart LR
  subgraph Host["Host: Claude Desktop"]
    M["Model"]
    C["MCP client<br/>(one per server)"]
  end
  subgraph Local["Your machine"]
    S["MCP server<br/>web/mcp/server.ts"]
    L["src/lib<br/>(same code the web app uses)"]
    D[(".data/better-me.db")]
  end
  M -- "wants to call a tool" --> C
  C -- "JSON-RPC 2.0 over stdio" --> S
  S --> L --> D
  W["Next.js pages"] --> L
```

- **Host:** the app the person uses. It runs the model and asks the user for consent before tool calls.
- **Client:** one connection per server, living inside the host.
- **Server:** this repo's `web/mcp/server.ts`. It's a thin adapter. All the logic lives in `src/lib`, so the web app and the model read the same data the same way.

## 2. The wire

- **Format:** JSON-RPC 2.0. A *request* has an `id` and expects a *response* with the same `id`. A *notification* has no `id` and gets no reply.
- **Transport:** stdio. The host spawns the server and sends one JSON message per line on stdin, and the server replies on stdout. **Never `console.log` in server code**, because stdout is the protocol. Logs go to stderr.
- **Session:** stateful. It starts with a handshake, then messages flow both ways until the host closes stdin.

```mermaid
sequenceDiagram
  participant H as Host
  participant S as better-me server
  H->>S: spawn process
  H->>S: initialize {protocolVersion, capabilities, clientInfo}
  S-->>H: {protocolVersion, capabilities:{tools}, serverInfo}
  H->>S: notifications/initialized
  H->>S: tools/list
  S-->>H: tools + descriptions + JSON Schemas
  Note over H: the model reads these and decides when to call them
  H->>S: tools/call {name, arguments}
  S-->>H: {content, structuredContent} or {isError, content}
```

Real messages, captured from this server:

```json
>>> {"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"raw-demo","version":"0"}}}
<<< {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-06-18","capabilities":{"tools":{"listChanged":true}},"serverInfo":{"name":"better-me","version":"0.1.0"}}}
>>> {"jsonrpc":"2.0","method":"notifications/initialized"}
>>> {"jsonrpc":"2.0","id":2,"method":"tools/list"}
<<< {"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"get_today","description":"Read what the person has logged…","inputSchema":{"type":"object","properties":{"date":{"type":"string","pattern":"^\\d{4}-\\d{2}-\\d{2}$"}}},"annotations":{"readOnlyHint":true}}]}}
>>> {"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_today","arguments":{"date":"2026-08-31"}}}
<<< {"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"{…}"}],"structuredContent":{"date":"2026-08-31","habits":[{"name":"Gym","unit":"min","value":37,"state":"logged","verdict":"under"}, …]}}}
```

### Two kinds of error

| Kind | Shape | Meaning | Who reads it |
|---|---|---|---|
| Protocol error | `{"error":{"code":-32601,…}}` | The message itself is malformed or the method doesn't exist | The host or SDK |
| Tool error | `{"result":{"isError":true,"content":[…]}}` | The call was understood but couldn't be done (bad arguments, unknown tool, nothing matched) | **The model**, which can correct the call and retry |

```json
>>> {"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"get_today","arguments":{"date":"6 Nov"}}}
<<< {"jsonrpc":"2.0","id":4,"result":{"isError":true,"content":[{"type":"text","text":"MCP error -32602: Input validation error: … must match pattern … at date"}]}}
```

Write tool errors as instructions for the model: say what was wrong and what's valid.

## 3. MCP vs REST, briefly

| | REST | MCP |
|---|---|---|
| Caller | Code a developer wrote | A model choosing at runtime, with host consent |
| Contract | Docs or OpenAPI, read at build time | `tools/list`, read by the model at runtime. **Descriptions are prompts** |
| Shape | Many URLs × verbs, stateless | One session, methods by name, stateful, two-way |
| Errors | HTTP status for a developer | `isError` text for the model |
| Fits better-me for | The web app (which doesn't use MCP) | Claude Desktop reading and writing habits |

## 4. Debugging

Work up the layers:

| Layer | Check with | Typical failure |
|---|---|---|
| Process | `npm run mcp` in a terminal | crash on start, "node: not found" in Claude Desktop |
| Wire | **`BETTER_ME_MCP_TRACE=/tmp/better-me-mcp.jsonl`**, or `npm run mcp:inspect` | stray stdout corrupting the stream |
| Contract | MCP Inspector → Tools tab | schema too strict or too loose, unclear description |
| Host | `~/Library/Logs/Claude/mcp-server-better-me.log` | wrong path in config, app not fully restarted |
| Model | ask in chat, read the trace | wrong tool picked, or invented arguments → improve the description |

**Wire trace.** Add `"BETTER_ME_MCP_TRACE": "/tmp/better-me-mcp.jsonl"` to the server's `env` in `claude_desktop_config.json` and restart Claude. Every message in and out is appended as `{"t", "dir":"in"|"out", "msg"}`:

```bash
tail -f /tmp/better-me-mcp.jsonl | jq -c '{dir, method: .msg.method, id: .msg.id}'
```

The trace contains your habit data, so keep it local and delete it afterwards.

**By hand.** stdio is just lines of JSON, so you can pipe the messages from section 2 into `npx tsx mcp/server.ts` and read the replies. That's the MCP version of `curl`.

## 5. Tools

### `get_today` (read-only)

```mermaid
sequenceDiagram
  actor P as Person
  participant H as Claude Desktop
  participant S as server
  participant L as habitsToday()
  P->>H: "what have I logged today?"
  H->>S: tools/call get_today {}
  S->>L: snapshot + today()
  L-->>S: {date, habits[], routines[]}
  S-->>H: content (text) + structuredContent (JSON)
  H->>P: summary in plain words
```
