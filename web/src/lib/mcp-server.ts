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
import { checkHabit, checkRoutine, resolveGoal, resolveHabits } from "./mcp-create";
import { checkTodo, splitTodos } from "./plans";

const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("YYYY-MM-DD, the person's local date. Defaults to today.");

/** A tool error the model reads: what went wrong and what is valid. */
const toolError = (text: string) => ({
  isError: true,
  content: [{ type: "text" as const, text }],
});

/** A tool result: JSON text for the model plus the same object as structuredContent. */
const ok = (result: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(result) }],
  structuredContent: result,
});

const READ_ONLY = "better-me is running read-only here, so nothing can be saved.";

const CREATE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false } as const;

export function createServer(deps: { store: () => Store; today: () => string }): McpServer {
  const server = new McpServer({ name: "better-me", version: "0.3.0" });
  // The SDK dispatches calls concurrently. Every write runs read → check →
  // write, so writes go one at a time, in request order: a duplicate check or
  // a `replaced` report then describes the write immediately before it.
  let tail: Promise<void> = Promise.resolve();
  async function serial<T>(fn: () => Promise<T>): Promise<T> {
    const previous = tail;
    let release!: () => void;
    tail = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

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
    async ({ habit, value, state, observedOn, note }) =>
      serial(async () => {
        const store = deps.store();
        if (!store.writable) {
          return toolError(READ_ONLY);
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
        return ok(result);
      }),
  );

  server.registerTool(
    "create_habit",
    {
      title: "Create a habit (measure)",
      description:
        "Add a new habit for the person to track in better-me, only when they " +
        "ask for one (e.g. 'track my sleep, aim for 7 to 9 hours'). valueKind " +
        "is what gets recorded: bool (yes/no), count (whole number), quantity " +
        "(amount), duration (time, usually min), rating (0-10, e.g. mood). " +
        "evaluation is what counts as success: at_least / at_most a target, " +
        "within_band between bandLow and bandHigh, or none (just record it). " +
        "Only set a target or band the person actually stated; with no stated " +
        "aim, use 'none'. A name that already exists is an error, not a " +
        "duplicate. Returns the created habit.",
      inputSchema: {
        name: z.string().min(1).describe("The habit's name, in the person's words."),
        valueKind: z.enum(["bool", "count", "quantity", "duration", "rating"]),
        evaluation: z
          .enum(["none", "at_least", "at_most", "within_band"])
          .optional()
          .describe("Defaults to 'none'. Yes/no 'aim for yes' is 'at_least' with no target."),
        unit: z.string().max(30).optional().describe("e.g. 'min', 'hours', 'cups'. Ignored for yes/no."),
        target: z.number().optional().describe("For at_least / at_most."),
        bandLow: z.number().optional().describe("For within_band."),
        bandHigh: z.number().optional().describe("For within_band."),
      },
      annotations: CREATE,
    },
    async (args) =>
      serial(async () => {
        const store = deps.store();
        if (!store.writable) return toolError(READ_ONLY);
        const snap = await store.read();
        const c = checkHabit(args, snap.metrics ?? []);
        if (!c.ok) return toolError(c.message);
        const m = await store.createMetric(c.value);
        return ok({ created: "habit", id: m.id, ...c.value });
      }),
  );

  server.registerTool(
    "create_routine",
    {
      title: "Create a routine",
      description:
        "Add a new routine (an ordered check-in the person works through in " +
        "the app), only when they ask for one. A routine is an aspiration, " +
        "never a rule: it does not schedule or remind. Give it a cue with " +
        "'anchor' (something that already happens, e.g. 'the pharmacy visit', " +
        "shown as 'After the pharmacy visit') and/or a rough timeOfDay. Step " +
        "kinds: intention (set one for the day), question (free-text prompt), " +
        "lookback (review the day's intention), measure (log habits: name one " +
        "with 'habit', or omit it to log them all), piem (the four-area daily " +
        "reading), sit (meditate), talk (a talk-it-through session). Give " +
        "text steps a short prompt. Habits named in measure steps must already " +
        "exist (create_habit first). Returns the routine and its steps.",
      inputSchema: {
        name: z.string().min(1),
        part: z.enum(["morning", "evening", "other"]).optional().describe("Defaults to 'other'."),
        timeOfDay: z.string().optional().describe("24-hour HH:MM, a rough plan, never an alarm."),
        anchor: z.string().max(200).optional().describe("The cue it follows, without 'After'."),
        steps: z
          .array(
            z.object({
              kind: z.enum(["intention", "question", "lookback", "measure", "piem", "sit", "talk"]),
              prompt: z.string().max(300).optional(),
              habit: z.string().optional().describe("measure steps only: one habit's name."),
            }),
          )
          .min(1)
          .max(20),
      },
      annotations: CREATE,
    },
    async (args) =>
      serial(async () => {
        const store = deps.store();
        if (!store.writable) return toolError(READ_ONLY);
        const snap = await store.read();
        const c = checkRoutine(args, { routines: snap.routines ?? [], metrics: snap.metrics ?? [] });
        if (!c.ok) return toolError(c.message);
        const r = await store.createRoutine(c.value.routine);
        const names = new Map((snap.metrics ?? []).map((m) => [m.id, m.name]));
        const steps = [];
        for (const s of c.value.steps) {
          await store.addStep(r.id, s);
          steps.push({
            kind: s.kind,
            prompt: s.prompt ?? null,
            ...(s.kind === "measure" ? { habit: s.metricId ? names.get(s.metricId) : "(all habits)" } : {}),
          });
        }
        return ok({
          created: "routine",
          id: r.id,
          name: r.name,
          part: r.part,
          timeOfDay: r.timeOfDay ?? null,
          cue: r.anchor ? `After ${r.anchor}` : null,
          steps,
        });
      }),
  );

  server.registerTool(
    "add_todo",
    {
      title: "Add a todo",
      description:
        "Add a short-term todo (task) in better-me when the person asks you to " +
        "(e.g. 'add buy kettlebell to my todos, due Friday'). Optionally link it " +
        "to one of their goals by statement, and to habits by name; unknown " +
        "names are an error that lists the real ones. An open todo with the " +
        "same title is reported, not duplicated. dueOn is a YYYY-MM-DD date the " +
        "person gave; don't invent one.",
      inputSchema: {
        title: z.string().min(1).max(300),
        dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        goal: z.string().optional().describe("One of the person's goals, by its statement."),
        habits: z.array(z.string().min(1)).max(10).optional().describe("Habit names to link."),
      },
      annotations: CREATE,
    },
    async ({ title, dueOn, goal, habits }) =>
      serial(async () => {
        const store = deps.store();
        if (!store.writable) return toolError(READ_ONLY);
        const snap = await store.read();
        const dup = splitTodos(snap.tasks ?? []).open.find(
          (t) => t.title.trim().toLowerCase() === title.trim().toLowerCase(),
        );
        if (dup) {
          return toolError(`There is already an open todo "${dup.title}". Nothing was added.`);
        }
        let goalId: string | null = null;
        if (goal?.trim()) {
          const g = resolveGoal(snap.goals ?? [], goal);
          if (!g.ok) return toolError(g.message);
          goalId = g.value;
        }
        const h = resolveHabits(snap.metrics ?? [], habits ?? []);
        if (!h.ok) return toolError(h.message);
        const c = checkTodo({ title, dueOn, goalId, metricIds: h.value }, snap);
        if (!c.ok) return toolError(`Couldn't add it: ${c.reason}.`);
        const t = await store.createTask({
          goalId: c.value.goalId,
          title: c.value.title,
          ...(c.value.dueOn ? { dueOn: c.value.dueOn } : {}),
        });
        if (c.value.metricIds.length) await store.setTaskMetrics(t.id, c.value.metricIds);
        const goalName = goalId ? snap.goals.find((x) => x.id === goalId)?.statement ?? null : null;
        const names = new Map((snap.metrics ?? []).map((m) => [m.id, m.name]));
        return ok({
          created: "todo",
          id: t.id,
          title: t.title,
          dueOn: t.dueOn ?? null,
          goal: goalName,
          habits: c.value.metricIds.map((id) => names.get(id)),
        });
      }),
  );

  server.registerTool(
    "list_todos",
    {
      title: "List todos and goals",
      description:
        "Read the person's open todos (by due date) and recently done ones, " +
        "plus their goal statements. Use before add_todo to link a goal or " +
        "avoid a duplicate. Read-only.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const snap = await deps.store().read();
      const { open, done } = splitTodos(snap.tasks ?? []);
      const goals = new Map((snap.goals ?? []).map((g) => [g.id, g.statement]));
      const view = (t: (typeof open)[number]) => ({
        title: t.title,
        dueOn: t.dueOn ?? null,
        doneOn: t.doneOn ?? null,
        goal: t.goalId ? goals.get(t.goalId) ?? null : null,
      });
      return ok({
        open: open.map(view),
        recentlyDone: done.slice(0, 10).map(view),
        goals: [...goals.values()],
      });
    },
  );

  return server;
}
