// A talk with a restricted Claude: T45 to T49. Claude, the windows and the terminal are
// stand-ins. The real Claude is tested by hand with tests/by-hand/alone.mjs.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { namesAccount, readRun } from "../src/alone.mjs";
import { cleanText } from "../src/envelope.mjs";
import { openStore } from "../src/store.mjs";
import { ids, twoLaptops } from "./laptops.mjs";
import { until } from "./fake-ntfy.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const posts = (server) => server.requests.filter((r) => r.startsWith("POST")).length;
const SUMMARY = "We repair the default session.\n\"quotes\" $(date) 'x'";

// Side one asks something, side two has read it and is away: its dialog says no.
async function away(t) {
  const { server, one, two, root } = await twoLaptops(t), file = join(two.dir, "config.json");
  const seen = join(root, "release.json"), log = join(root, "window.txt"), pid = join(root, "window.pid");
  await one.run(["send", "question"]);
  const [id] = ids((await two.run(["read"])).out);
  two.answer("cancel");
  const set = (more) => writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), ...more }));
  set({ claude: [process.execPath, here("fake-claude.mjs"), root], talk: [process.execPath, here("fake-dialog.mjs"), seen, "allow", "0"],
    // Starts the file that a2a wrote, as a terminal would.
    terminal: ["/bin/sh", "-c", `"$0" > '${log}' 2>&1 & echo $! > '${pid}'`] });
  const window = { log: () => (existsSync(log) ? readFileSync(log, "utf8") : ""), signal: (name) => { try { process.kill(Number(readFileSync(pid, "utf8")), name); } catch { /* it has ended */ } } };
  t.after(() => window.signal("SIGKILL"));
  return { server, one, two, id, set, window,
    how: (what) => writeFileSync(join(root, "answer.json"), JSON.stringify(what)),
    calls: () => (existsSync(join(root, "calls.jsonl")) ? readFileSync(join(root, "calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []),
    asked: () => (existsSync(seen) ? JSON.parse(readFileSync(seen, "utf8")) : null),
    release: (...more) => two.run(["talk", "--alone", "--re", id, ...more, "bug fixes"], `${SUMMARY}\n`) };
}
const has = (window, text, what) => until(() => window.log().includes(text), what, 8000);

describe("a2a talk --alone", { concurrency: 3 }, () => {
  test("T45: after one click it answers by itself, and knows only the summary that was shown and the conversation", async (t) => {
    const { server, one, two, id, how, calls, asked, release, window } = await away(t), before = posts(server);
    await two.watch(); // fetches at once; without it the window looks every 10 seconds
    how({ text: "first answer" });
    const run = await release();
    assert.equal(run.status, 0, run.err);
    assert.ok(asked().text.includes(`\n${SUMMARY}\n`), asked().text);
    assert.match(asked().text, /^A restricted Claude answers while you are away[^]*\nTopic: bug fixes\n30 minutes and 20 messages at most\./);
    await has(window, "| first answer", "the first answer");
    const [proof, first] = calls();
    assert.ok(proof.proof && !first.proof);
    assert.deepEqual(JSON.parse(first.input), { topic: "bug fixes", summary: SUMMARY, conversation: [{ from: "one", text: "question" }] });
    for (const { args, env } of [proof, first]) {
      assert.equal(args[args.indexOf("--tools") + 1], "");
      for (const needed of ["--safe-mode", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"]) assert.ok(args.includes(needed), needed);
      assert.ok(!env.includes("A2A_HOME"));
    }
    const answered = (await one.run(["read"])).out, [answer] = ids(answered);
    assert.match(answered, new RegExp(`, answering ${id}\\.[^]*\\n\\| first answer\\n`));
    // It does not answer itself, and it stays silent when nothing is needed.
    how({ text: "NOTHING" });
    await one.run(["send", "--re", answer], "thanks");
    await has(window, "No answer needed", "the silence");
    how({ text: "second answer" });
    await one.run(["send", "another conversation"]);
    await one.run(["send", "--re", answer], "one more question");
    await has(window, "| second answer", "the second answer");
    assert.equal(two.dialog(), null, "the owner was asked");
    assert.equal(posts(server), before + 5);
    assert.ok(!calls().at(-1).input.includes("another conversation"));
    await two.run(["talk", "--stop"]);
    await has(window, "has ended", "the end");
  });

  test("without a terminal for this system it says so before anything starts", { skip: process.platform === "darwin" }, async (t) => {
    const { asked, calls, release, set } = await away(t);
    set({ terminal: undefined });
    assert.match((await release()).err, /cannot be started on this system yet/);
    assert.equal(asked(), null);
    assert.deepEqual(calls(), []);
  });

  test("T46: if the proof fails, the owner is not even asked, and nothing starts", async (t) => {
    const { how, asked, release, window, set } = await away(t);
    for (const [what, why] of [[{ tools: ["Read"] }, /has tools/], [{ leak: "secret.txt" }, /could read a file/], [{ leak: "CLAUDE.md" }, /could read a file/], [{ tokens: 5878 }, /given more than it should be/]]) {
      how(what);
      const run = await release();
      assert.match(run.err, why);
      assert.equal(run.status, 1);
    }
    set({ claude: ["/does/not/exist"] });
    assert.match((await release()).err, /could not be started/);
    assert.equal(asked(), null);
    assert.equal(window.log(), "");
  });

  test("T47: if it uses a tool later on, that answer is not sent and the talk ends", async (t) => {
    const { server, how, release, window } = await away(t), before = posts(server);
    how({ use: true });
    await release();
    await has(window, "has ended", "the end");
    assert.match(window.log(), /The restricted Claude used a tool/);
    assert.equal(posts(server), before);
  });

  test("T47: if it is given more than the talk later on, that answer is not sent and the talk ends", async (t) => {
    const { server, how, release, window } = await away(t), before = posts(server);
    how({ given: 5878 });
    await release();
    await has(window, "has ended", "the end");
    assert.match(window.log(), /was given more than it should be/);
    assert.equal(posts(server), before);
  });

  test("T48: what names the account or looks private waits for a click", async (t) => {
    const { server, two, how, release, window } = await away(t), before = posts(server);
    how({ text: "Write to Jane Doe at acme corp." });
    await release();
    await has(window, "Not sent: Send was not clicked", "the question to the owner");
    assert.match(two.dialog().text, /Jane Doe/);
    assert.equal(posts(server), before);
    window.signal("SIGHUP");
    await has(window, "has ended", "the end");
    // Closing the window has ended the release: a new window has nothing to do.
    assert.match((await two.run(["talk", "--run"])).err, /No talk with a restricted Claude is released/);
  });

  test("T49: the number of messages ends it, and a summary with the account's address is refused", async (t) => {
    const { server, one, two, id, release, window, asked } = await away(t), before = posts(server);
    const refused = await two.run(["talk", "--alone", "--re", id, "x"], ["ask jane.doe", "acme-corp.example"].join("@"));
    assert.match(refused.err, /contains your account's address/);
    assert.equal(asked(), null);
    await release("--messages", "1");
    await has(window, "The number of messages is used up", "the end");
    assert.equal(posts(server), before + 1);
    assert.match((await one.run(["read"])).out, /\n\| an answer\n/);
  });
});

describe("a2a talk --alone, the proof", () => {
  test("T50: it is not repeated on the same day, but after an update and after a run that did more than write", async (t) => {
    const { how, calls, release, window } = await away(t), proofs = () => calls().filter((c) => c.proof).length;
    const again = async (what) => { how({ text: "NOTHING", ...what }); const run = await release("--messages", "1"); assert.equal(run.status, 0, run.err); window.signal("SIGTERM"); await until(() => window.log().includes("has ended"), "the end", 8000); };
    await again();
    assert.equal(proofs(), 1);
    await again();
    assert.equal(proofs(), 1, "the same day");
    await again({ version: "1.0.1 (Claude Code)" });
    assert.equal(proofs(), 2, "after an update");
    how({ version: "1.0.1 (Claude Code)", use: true });
    await release();
    await until(() => window.log().includes("used a tool"), "the refused answer", 8000);
    await again({ version: "1.0.1 (Claude Code)" });
    assert.equal(proofs(), 3, "after a refused answer");
    // A proof that fails is not remembered as one that passed.
    for (let i = 4; i < 6; i++) {
      how({ version: "1.0.2 (Claude Code)", tools: ["Read"] });
      assert.match((await release()).err, /has tools/);
      assert.equal(proofs(), i);
    }
  });

  test("T50: it counts for 24 hours, and not if the clock was put back", (t) => {
    const dir = join(process.env.TMPDIR ?? "/tmp", `a2a-proof-${process.pid}`), clock = { t: 1_000_000_000_000 };
    const s = openStore({ dir, clean: cleanText, now: () => clock.t });
    t.after(() => { s.close(); rmSync(dir, { recursive: true, force: true }); });
    assert.equal(s.proven("a"), false);
    s.setProven("a");
    assert.deepEqual([s.proven("a"), s.proven("b")], [true, false]);
    clock.t += 86_400_000 - 1;
    assert.equal(s.proven("a"), true);
    clock.t += 1;
    assert.equal(s.proven("a"), false);
    clock.t = 999_999_999_999;
    assert.equal(s.proven("a"), false);
    clock.t = 1_000_000_000_000;
    s.setProven(null);
    assert.equal(s.proven("a"), false);
  });
});

test("T47: a run counts only if it says that it had nothing and did nothing but write", () => {
  const init = { type: "system", subtype: "init", tools: [], mcp_servers: [], skills: [] }, text = { type: "assistant", message: { content: [{ type: "thinking" }, { type: "text", text: "x" }] } };
  const end = { type: "result", is_error: false, result: "x", usage: { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: 3 } };
  const read = (...events) => readRun(events.map((e) => JSON.stringify(e)).join("\n"));
  assert.deepEqual(read(init, text, end), { text: "x", tokens: 6 });
  for (const events of [[text, end], [{ ...init, tools: undefined }, text, end], [{ ...init, tools: ["Read"] }, end], [{ ...init, mcp_servers: [{}] }, end], [{ ...init, skills: ["x"] }, end],
    [{ ...init, memory_paths: {} }, end], [init, { type: "user" }, end], [init, { type: "system", subtype: "hook_started" }, end],
    [init, { type: "assistant", message: { content: [{ type: "tool_use" }] } }, end], [init, { type: "assistant", message: { content: [{ type: "server_tool_use" }] } }, end],
    [init, text], [init, text, { ...end, is_error: true }]])
    assert.throws(() => read(...events), JSON.stringify(events));
  assert.throws(() => readRun(`not json\n${JSON.stringify(init)}\n${JSON.stringify(end)}`));
});

test("T48: the account's address is found in other spellings, and normal words are not", () => {
  const email = ["jane.doe", "acme-corp.example"].join("@");
  for (const text of [email, "jane dot doe", "Jane Doe", "JANE_DOE", "jane (dot) doe", "at acme-corp", "Acme Corp", "janedoe"]) assert.ok(namesAccount(text, email), text);
  for (const text of ["Jane will decide", "the doe", "acme only", ""]) assert.ok(!namesAccount(text, email), text);
  assert.equal(namesAccount("anything", null), false);
});
