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
  it("lists both tools, with log_entry marked as a write", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["get_today", "log_entry"]);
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
});
