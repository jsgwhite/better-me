/**
 * better-me MCP server — slice 1: one read-only tool.
 *
 * Why this exists (PLAN.md §6, P8): the web app does NOT need MCP. Its pages
 * call the store directly. MCP is a second front door for a *model*: Claude
 * Desktop launches this process, reads the tool list and descriptions below at
 * runtime, and decides for itself when to call them. Same store, same data.
 *
 * Transport is stdio: the client spawns `npm run mcp` and speaks JSON-RPC over
 * stdin/stdout. So NOTHING may write to stdout except the SDK — log to stderr.
 *
 * Read-only on purpose. Writes (log_entry) come in the next slice, once evals
 * can check that a sentence like "10:05, walked after" becomes the right call.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { getStore } from "../src/lib/store";
import { habitsToday } from "../src/lib/habits-today";
import { today } from "../src/lib/today";
import { TracingTransport, fileRecorder } from "../src/lib/mcp-trace";

const server = new McpServer({ name: "better-me", version: "0.1.0" });

server.registerTool(
  "get_today",
  {
    title: "Today's habits and routines",
    // The description is part of the model's prompt: it decides when this
    // tool gets called, so it is written for the model, not for a developer.
    description:
      "Read what the person has logged in better-me for one day: each habit " +
      "with its value and a neutral verdict (met / under / over / logged / " +
      "skipped / none), and each routine with its cue (e.g. 'After the pharmacy " +
      "visit') and whether it is done. 'not logged' means no data, not a " +
      "failure — never describe it as one. Read-only.",
    inputSchema: {
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe("YYYY-MM-DD, the person's local date. Defaults to today."),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ date }) => {
    const snap = await getStore().read();
    const result = habitsToday(snap, date ?? today());
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      structuredContent: { ...result },
    };
  },
);

async function main() {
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
