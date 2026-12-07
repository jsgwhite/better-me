/**
 * The real MCP server, end to end, without a process: an SDK Client talks to
 * createServer() over an in-memory transport, against a temp SQLite store.
 * This is the same initialize → tools/list → tools/call exchange Claude
 * Desktop does over stdio.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { SqliteStore } from "./store/sqlite-store";
import { createServer } from "./mcp-server";

const TODAY = "2026-11-06";
let dir: string;
let store: SqliteStore;
let client: Client;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "better-me-mcp-"));
  store = new SqliteStore(path.join(dir, "t.db"));
  await store.createMetric({
    name: "Move / exercise", valueKind: "duration", evaluation: "at_least", target: 30, unit: "min",
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ store: () => store, today: () => TODAY }).connect(b);
  client = new Client({ name: "test", version: "0" });
  await client.connect(a);
});

afterEach(async () => {
  await client.close();
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("MCP server", () => {
  it("lists the tools, with log_entry marked as a write", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(
      ["get_today", "log_entry", "create_habit", "create_routine", "add_todo", "list_todos"],
    );
    expect(tools[1].annotations).toMatchObject({ readOnlyHint: false, idempotentHint: true });
    expect(Object.keys(tools[1].inputSchema.properties ?? {})).toEqual(
      ["habit", "value", "state", "observedOn", "note"],
    );
  });

  it("log_entry writes through to the store, and get_today reads it back", async () => {
    const res = await client.callTool({ name: "log_entry", arguments: { habit: "move", value: 40 } });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toEqual({
      habit: "Move / exercise", observedOn: TODAY, state: "logged",
      value: 40, unit: "min", verdict: "met", replaced: null,
    });

    const again = await client.callTool({ name: "log_entry", arguments: { habit: "Move / exercise", value: 20 } });
    expect(again.structuredContent).toMatchObject({ value: 20, verdict: "under", replaced: { value: 40 } });

    const today = await client.callTool({ name: "get_today", arguments: {} });
    expect((today.structuredContent as { habits: unknown[] }).habits).toEqual([
      { name: "Move / exercise", unit: "min", value: 20, state: "logged", verdict: "under", note: undefined },
    ]);
  });

  it("serializes concurrent writes so replacement reports match the stored order", async () => {
    const [first, second] = await Promise.all([
      client.callTool({ name: "log_entry", arguments: { habit: "move", value: 40 } }),
      client.callTool({ name: "log_entry", arguments: { habit: "move", value: 55 } }),
    ]);

    expect(first.structuredContent).toMatchObject({ value: 40, replaced: null });
    expect(second.structuredContent).toMatchObject({ value: 55, replaced: { value: 40 } });
    const entries = (await store.read()).entries ?? [];
    expect(entries).toHaveLength(1);
    expect(entries[0].value).toBe(55);
  });

  it("an unknown habit is a tool error that lists the real names", async () => {
    const res = await client.callTool({ name: "log_entry", arguments: { habit: "walk", value: 40 } });
    expect(res.isError).toBe(true);
    expect(res.content).toEqual([{
      type: "text",
      text: 'No habit called "walk". The person\'s habits are: Move / exercise. Call again with one of these, or ask which they meant.',
    }]);
    expect((await store.read()).entries).toEqual([]);
  });

  describe("create tools", () => {
    it("create_habit adds a habit that log_entry can then use", async () => {
      const res = await client.callTool({
        name: "create_habit",
        arguments: { name: "Sleep", valueKind: "quantity", evaluation: "within_band", bandLow: 7, bandHigh: 9, unit: "hours" },
      });
      expect(res.isError).toBeFalsy();
      expect(res.structuredContent).toMatchObject({ created: "habit", name: "Sleep", bandLow: 7, bandHigh: 9 });
      const log = await client.callTool({ name: "log_entry", arguments: { habit: "sleep", value: 8 } });
      expect(log.structuredContent).toMatchObject({ habit: "Sleep", verdict: "met" });
    });

    it("create_habit defaults to no aim, and refuses a duplicate or a missing target", async () => {
      const res = await client.callTool({ name: "create_habit", arguments: { name: "Mood", valueKind: "rating" } });
      expect(res.structuredContent).toMatchObject({ evaluation: "none" });
      expect(res.structuredContent).not.toHaveProperty("target");

      const dup = await client.callTool({ name: "create_habit", arguments: { name: "move / EXERCISE", valueKind: "duration" } });
      expect(dup.isError).toBe(true);
      expect(JSON.stringify(dup.content)).toContain("already exists");

      const noTarget = await client.callTool({ name: "create_habit", arguments: { name: "Coffee", valueKind: "count", evaluation: "at_most" } });
      expect(noTarget.isError).toBe(true);
      expect((await store.read()).metrics.map((m) => m.name)).toEqual(["Move / exercise", "Mood"]);
    });

    it("create_routine stores steps in order, resolves measure habits, and shows in get_today", async () => {
      const res = await client.callTool({
        name: "create_routine",
        arguments: {
          name: "Gym session",
          part: "evening",
          timeOfDay: "18:00",
          anchor: "After getting home from work",
          steps: [
            { kind: "intention", prompt: "What's the focus today?" },
            { kind: "measure", habit: "move" },
            { kind: "lookback" },
          ],
        },
      });
      expect(res.isError).toBeFalsy();
      expect(res.structuredContent).toMatchObject({
        cue: "After getting home from work",
        steps: [
          { kind: "intention", prompt: "What's the focus today?" },
          { kind: "measure", habit: "Move / exercise" },
          { kind: "lookback", prompt: null },
        ],
      });
      const snap = await store.read();
      expect(snap.routineSteps.map((s) => s.kind)).toEqual(["intention", "measure", "lookback"]);
      const today = await client.callTool({ name: "get_today", arguments: {} });
      expect(JSON.stringify(today.structuredContent)).toContain("Gym session");
    });

    it("create_routine rejects an unknown habit and a bad time, writing nothing", async () => {
      const bad = await client.callTool({
        name: "create_routine",
        arguments: { name: "X", steps: [{ kind: "measure", habit: "swimming" }] },
      });
      expect(bad.isError).toBe(true);
      expect(JSON.stringify(bad.content)).toContain("Move / exercise");
      const time = await client.callTool({
        name: "create_routine",
        arguments: { name: "Y", timeOfDay: "7am", steps: [{ kind: "sit" }] },
      });
      expect(time.isError).toBe(true);
      expect((await store.read()).routines).toHaveLength(0);
    });

    it("add_todo links habits and a goal, refuses an open duplicate, and list_todos reads it", async () => {
      await store.createGoal({ statement: "Get stronger", metricId: null });
      const res = await client.callTool({
        name: "add_todo",
        arguments: { title: "Buy a squat rack", dueOn: "2026-11-13", goal: "stronger", habits: ["move"] },
      });
      expect(res.isError).toBeFalsy();
      expect(res.structuredContent).toMatchObject({
        title: "Buy a squat rack", dueOn: "2026-11-13", goal: "Get stronger", habits: ["Move / exercise"],
      });
      const dup = await client.callTool({ name: "add_todo", arguments: { title: "buy a squat rack" } });
      expect(dup.isError).toBe(true);
      const badDay = await client.callTool({ name: "add_todo", arguments: { title: "Z", dueOn: "2026-02-30" } });
      expect(badDay.isError).toBe(true);

      const list = await client.callTool({ name: "list_todos", arguments: {} });
      expect(list.structuredContent).toMatchObject({
        open: [{ title: "Buy a squat rack", goal: "Get stronger" }],
        goals: ["Get stronger"],
      });
      expect((await store.read()).taskMetrics).toHaveLength(1);
    });

    it("concurrent create_habit calls with the same name create one habit", async () => {
      const args = { name: "Water", valueKind: "count" as const };
      const [a, b] = await Promise.all([
        client.callTool({ name: "create_habit", arguments: args }),
        client.callTool({ name: "create_habit", arguments: args }),
      ]);
      expect([a.isError, b.isError].filter(Boolean)).toHaveLength(1);
      expect((await store.read()).metrics.filter((m) => m.name === "Water")).toHaveLength(1);
    });
  });
});
