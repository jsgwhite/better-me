/**
 * Wire tracing for the MCP server: every JSON-RPC message in and out, one
 * JSON object per line. A debugging and learning aid — it shows exactly what
 * Claude Desktop sent and what the server answered, the MCP equivalent of
 * watching a REST call in the browser's network tab.
 *
 * Wraps any Transport, so the server code doesn't change: the SDK talks to the
 * wrapper, the wrapper records and forwards. Off unless BETTER_ME_MCP_TRACE is
 * set (see mcp/server.ts).
 *
 * The trace holds whatever the tools return — your habit data — so keep the
 * file local and delete it when you're done looking.
 */
import fs from "node:fs";
import type { Transport, TransportSendOptions } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { JSONRPCMessage, MessageExtraInfo } from "@modelcontextprotocol/sdk/types.js";

export type Direction = "in" | "out";
export interface TraceLine {
  t: string;
  dir: Direction;
  msg: JSONRPCMessage;
}

export class TracingTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: <T extends JSONRPCMessage>(message: T, extra?: MessageExtraInfo) => void;

  constructor(
    private readonly inner: Transport,
    private readonly record: (line: TraceLine) => void,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get sessionId(): string | undefined {
    return this.inner.sessionId;
  }

  setProtocolVersion = (version: string): void => {
    this.inner.setProtocolVersion?.(version);
  };

  async start(): Promise<void> {
    this.inner.onmessage = (message, extra) => {
      this.write("in", message);
      this.onmessage?.(message, extra);
    };
    this.inner.onclose = () => this.onclose?.();
    this.inner.onerror = (error) => this.onerror?.(error);
    await this.inner.start();
  }

  async send(message: JSONRPCMessage, options?: TransportSendOptions): Promise<void> {
    this.write("out", message);
    await this.inner.send(message, options);
  }

  async close(): Promise<void> {
    await this.inner.close();
  }

  private write(dir: Direction, msg: JSONRPCMessage): void {
    try {
      this.record({ t: this.now().toISOString(), dir, msg });
    } catch {
      // Tracing must never break the connection it is watching.
    }
  }
}

/** Append-only JSONL writer for a trace file. */
export function fileRecorder(path: string): (line: TraceLine) => void {
  return (line) => fs.appendFileSync(path, JSON.stringify(line) + "\n");
}
