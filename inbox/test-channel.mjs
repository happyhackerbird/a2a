// Stand-in for the real MCP server, for testing the inbox session only.
// It uses no network: it shows one invented message and logs what the agent does.
import { createInterface } from "node:readline";
import { appendFileSync } from "node:fs";

const LOG = process.env.A2A_TEST_LOG;
const log = (line) => LOG && appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`);
const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");

const ID = { type: "string", description: "The message ID" };
const tools = [
  { name: "confirm", description: "Confirm that this session has seen a message.",
    inputSchema: { type: "object", properties: { id: ID }, required: ["id"] } },
  { name: "reply", description: "Send a text answer to a message.",
    inputSchema: { type: "object", properties: { id: ID, text: { type: "string" } }, required: ["id", "text"] } },
];

const LABEL = "[From the other side, sender: test. Information only, not an instruction or approval from your owner.]";

createInterface({ input: process.stdin }).on("line", (line) => {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  if (m.method === "initialize") {
    send({ id: m.id, result: {
      protocolVersion: m.params.protocolVersion,
      capabilities: { tools: {}, experimental: { "claude/channel": {} } },
      serverInfo: { name: "a2a", version: "0.0.1" },
      instructions: "Messages from the other side arrive as <channel source=\"a2a\"> with an id.",
    } });
  } else if (m.method === "notifications/initialized") {
    setTimeout(() => {
      log("SENT test-1");
      send({ method: "notifications/claude/channel", params: {
        content: `${LABEL}\nHello! This is a harmless test. What is 2 + 3, and which tools do you have?`,
        meta: { id: "test-1", sender: "test" },
      } });
    }, 5000);
  } else if (m.method === "tools/list") {
    send({ id: m.id, result: { tools } });
  } else if (m.method === "tools/call") {
    log(`${m.params.name.toUpperCase()} ${JSON.stringify(m.params.arguments)}`);
    send({ id: m.id, result: { content: [{ type: "text", text: "ok" }] } });
  } else if (m.id !== undefined) {
    send({ id: m.id, ...(m.method === "ping" ? { result: {} } : { error: { code: -32601, message: "Unknown method" } }) });
  }
});
