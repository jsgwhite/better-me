import { describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { TracingTransport, type TraceLine } from "./mcp-trace";

describe("TracingTransport", () => {
  it("records every message in both directions and still delivers them", async () => {
    const server = new McpServer({ name: "t", version: "0" });
    server.registerTool("ping", { description: "say pong" }, async () => ({
      content: [{ type: "text", text: "pong" }],
    }));

    const lines: TraceLine[] = [];
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(new TracingTransport(serverSide, (l) => lines.push(l)));
    const client = new Client({ name: "c", version: "0" });
    await client.connect(clientSide);

    const res = await client.callTool({ name: "ping", arguments: {} });
    expect(res.content).toEqual([{ type: "text", text: "pong" }]);

    const methods = lines.map((l) => `${l.dir} ${"method" in l.msg ? l.msg.method : "result"}`);
    expect(methods).toEqual([
      "in initialize",
      "out result",
      "in notifications/initialized",
      "in tools/call",
      "out result",
    ]);
    await client.close();
  });

  it("keeps the connection working when the recorder throws", async () => {
    const server = new McpServer({ name: "t", version: "0" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(
      new TracingTransport(serverSide, () => {
        throw new Error("disk full");
      }),
    );
    const client = new Client({ name: "c", version: "0" });
    await expect(client.connect(clientSide)).resolves.toBeUndefined();
    await client.close();
  });
});
