/**
 * The better-me MCP server's tools, built against a Store you hand it.
 *
 * Kept here (not in mcp/server.ts) so tests can stand the real server up over
 * an in-memory transport against a temp database, and so the process entry
 * point stays a few lines of transport wiring.
 *
 * Tool descriptions are part of the model's prompt: they decide when a tool is
 * called and with what arguments. Edit them like code.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Store } from "./store/types";
import { habitsToday } from "./habits-today";
import { planEntry, resolveHabit } from "./log-entry";

const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("YYYY-MM-DD, the person's local date. Defaults to today.");

/** A tool error the model reads: what went wrong and what is valid. */
const toolError = (text: string) => ({
  isError: true,
  content: [{ type: "text" as const, text }],
});

export function createServer(deps: { store: () => Store; today: () => string }): McpServer {
  const server = new McpServer({ name: "better-me", version: "0.2.0" });
  let logTail: Promise<void> = Promise.resolve();

  server.registerTool(
    "get_today",
    {
      title: "Today's habits and routines",
      description:
        "Read what the person has logged in better-me for one day: each habit " +
        "with its value and a neutral verdict (met / under / over / logged / " +
        "skipped / none), and each routine with its cue (e.g. 'After the pharmacy " +
        "visit') and whether it is done. 'not logged' means no data, not a " +
        "miss — never describe it as one. Read-only.",
      inputSchema: { date: DATE.optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ date }) => {
      const result = habitsToday(await deps.store().read(), date ?? deps.today());
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        structuredContent: { ...result },
      };
    },
  );

  server.registerTool(
    "log_entry",
    {
      title: "Log a habit for a day",
      description:
        "Record one habit value for one day in better-me, when the person tells " +
        "you something they did (e.g. 'walked 40 min after the pharmacy' → " +
        "habit 'Move / exercise', value 40). Use the habit name as they say it; " +
        "if it doesn't match exactly, the error lists their real habit names — " +
        "pick the right one and call again, or ask them if it's unclear. One " +
        "value per habit per day: logging again replaces it, and the result says " +
        "what was replaced. Yes/no habits take true/false. Use state 'skipped' " +
        "when it didn't apply that day. Only log what the person actually said; " +
        "never infer values, and never comment on medication beyond recording it.",
      inputSchema: {
        habit: z.string().min(1).describe("The habit's name, as the person says it."),
        value: z
          .union([z.number(), z.boolean()])
          .optional()
          .describe("Number in the habit's unit, or true/false for yes/no habits."),
        state: z
          .enum(["logged", "skipped"])
          .optional()
          .describe("'skipped' = didn't apply that day. Defaults to 'logged'."),
        observedOn: DATE.optional().describe(
          "The day it happened (YYYY-MM-DD), not necessarily today. Defaults to today.",
        ),
        note: z.string().max(500).optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ habit, value, state, observedOn, note }) => {
      // The SDK dispatches calls concurrently. Keep read → plan → write in
      // request order so `replaced` describes the write immediately before it.
      const previous = logTail;
      let release!: () => void;
      logTail = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      try {
        const store = deps.store();
        if (!store.writable) {
          return toolError("better-me is running read-only here, so nothing can be logged.");
        }
        const snap = await store.read();
        const resolved = resolveHabit(snap.metrics ?? [], habit);
        if (!resolved.ok) {
          const list = resolved.candidates.join(", ") || "(none yet)";
          return toolError(
            resolved.reason === "ambiguous"
              ? `"${habit}" matches more than one habit: ${list}. Call again with one of these names.`
              : `No habit called "${habit}". The person's habits are: ${list}. Call again with one of these, or ask which they meant.`,
          );
        }
        const { metric } = resolved;
        const day = observedOn ?? deps.today();
        const existing = (snap.entries ?? []).find(
          (e) => e.metricId === metric.id && e.observedOn === day,
        );
        const plan = planEntry(metric, { value, state, observedOn: day, note }, existing, deps.today());
        if (!plan.ok) return toolError(plan.message);

        await store.putEntry(plan.entry);
        const result = {
          habit: metric.name,
          observedOn: day,
          state: plan.entry.state,
          value: plan.entry.value ?? null,
          unit: metric.unit ?? null,
          verdict: plan.verdict,
          replaced: plan.replaced,
        };
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
          structuredContent: result,
        };
      } finally {
        release();
      }
    },
  );

  return server;
}
