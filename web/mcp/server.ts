/**
 * better-me MCP server — process entry point.
 *
 * Why this exists (PLAN.md §6, P8): the web app does NOT need MCP. Its pages
 * call the store directly. MCP is a second front door for a *model*: Claude
 * Desktop launches this process, reads the tool list at runtime, and decides
 * for itself when to call the tools. Same store, same data. See docs/MCP.md.
 *
 * Transport is stdio: the client spawns `npm run mcp` and speaks JSON-RPC over
 * stdin/stdout. So NOTHING may write to stdout except the SDK — log to stderr.
 *
 * The tools themselves live in src/lib/mcp-server.ts, where they are tested.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { getStore } from "../src/lib/store";
import { today } from "../src/lib/today";
import { createServer } from "../src/lib/mcp-server";
import { TracingTransport, fileRecorder } from "../src/lib/mcp-trace";

async function main() {
  const server = createServer({ store: getStore, today });
  // BETTER_ME_MCP_TRACE=/tmp/better-me-mcp.jsonl records every JSON-RPC
  // message in and out — see docs/MCP.md, "Debugging".
  const tracePath = process.env.BETTER_ME_MCP_TRACE;
  const stdio = new StdioServerTransport();
  await server.connect(
    tracePath ? new TracingTransport(stdio, fileRecorder(tracePath)) : stdio,
  );
  console.error(
    `[better-me mcp] ready on stdio, store: ${getStore().kind}` +
      (tracePath ? `, tracing to ${tracePath}` : ""),
  );
}

main().catch((err) => {
  console.error("[better-me mcp] failed to start:", err);
  process.exit(1);
});
