// Shows that each test notices when the protection it checks is gone. For every
// entry it copies the code, takes the protection out and expects that test to fail.
// Then it puts the protection back, and the same test has to pass.
import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const NTFY = "src/ntfy.mjs", DIALOG = "src/dialog.mjs", MACOS = "src/dialog-macos.js", LINUX = "src/dialog-linux.js";
const ENVELOPE = { in: "acceptance/envelope", file: "src/envelope.mjs" }, STORE = { in: "acceptance/store", file: "src/store.mjs" };
const TALK = "src/talk-macos.js";
const mac = process.platform === "darwin";
const cases = [
  { test: "T2: the next fetch", in: "t02-offline", gone: "asking for what came after the last message", file: NTFY,
    from: `since: lastId || "all"`, to: `since: "none"` },
  { test: "T2: the live connection", in: "t02-offline", gone: "fetching as soon as the connection is open", file: NTFY,
    from: `if (events.includes("open") || events.includes("message"))`, to: `if (events.includes("message"))` },
  { test: "T12: a fetch that breaks off", in: "t12-dropped", gone: "connecting again after a failure", file: NTFY,
    from: `if (!(e instanceof NtfyError) || e.refused) throw e;`, to: `throw e;` },
  { test: "after a message it asks only", in: "t12-dropped", gone: "remembering the last message", file: NTFY,
    from: `since: lastId || "all"`, to: `since: "all"` },
  { test: "T12: a message sent while", in: "t12-dropped", gone: "fetching after the connection is back", file: NTFY,
    from: `if (events.includes("open") || events.includes("message"))`, to: `if (events.includes("message"))` },
  { test: "T12: a fetch that breaks off", in: "t12-dropped", gone: "noticing that an answer is not complete", file: NTFY,
    from: `const body = await res.text().catch(() => null);`, to: `const body = await res.text().catch(() => "");` },
  { test: "a silent connection", in: "t12-dropped", gone: "the limit on silence", file: NTFY,
    from: `timer = setTimeout(() => stop.abort(), silenceMs);`, to: `` },
  { test: "it waits longer", in: "t12-dropped", gone: "waiting longer each time", file: NTFY,
    from: `Math.min(delay * 2, maxDelayMs)`, to: `delay` },
  { test: "only https", in: "ntfy", gone: "the https rule", file: NTFY,
    from: `if (base.protocol !== "https:"`, to: `if (false && base.protocol !== "https:"` },
  { test: "a redirect is not followed", in: "ntfy", gone: "the ban on redirects", file: NTFY,
    from: `redirect: "error"`, to: `redirect: "follow"` },
  { test: "T23: only a click", in: "dialog", gone: "reading the answer, not only the status", file: DIALOG,
    from: `if (status === 0 && answers.includes(answer)) return done(answer);`, to: `if (status === 0) return done("send");` },
  { test: "T23: only a click", in: "dialog", gone: "reading the status, not only the answer", file: DIALOG,
    from: `if (status === 0 && answers.includes(answer))`, to: `if (answers.includes(answer))` },
  { test: "T28: the dialog gets", in: "dialog", gone: "handing the text over as data (it is built into a command line)", file: DIALOG,
    from: `spawn(program, [...args, ...more],`,
    to: `spawn("sh", ["-c", \`printf %s "\${text}" | \${[program, ...args, ...more].map((a) => \`"\${a}"\`).join(" ")}\`],` },
  { test: "T28: the notification", in: "dialog", gone: "starting it without a shell", file: DIALOG,
    from: `spawn(program, [...args, from],`, to: `spawn("sh", ["-c", [program, ...args, from].map((a) => \`"\${a}"\`).join(" ")],` },
  { test: "if a2a is stopped", in: "dialog", gone: "closing the dialog", file: DIALOG,
    from: `child.kill(); clean();`, to: `clean();` },
  { in: "send", test: "T7: ", gone: "checking the size before the dialog", file: "bin/a2a", from: `const text = prepareText(`, to: `const text = cleanText(` },
  { in: "send", test: "T23: ", gone: "asking the owner", file: "bin/a2a",
    from: `if ((talk === undefined || why !== null) && !(await askOwner({ text, to: peer, answers: re, command: dialog })))`, to: `if (false)` },
  { in: "send", test: "T28: ", gone: "keeping the text as it is", file: "bin/a2a", from: `return cleanText(text).replace(/\\n$/, "");`, to: `return cleanText(text).trim().replace(/\\n+/g, "\\n");` },
  { in: "send", test: "T33: ", gone: "handing the text over in a file", file: "commands/a2a.md",
    from: `a2a send < "<the file>"\n`, to: `a2a send <<'END_OF_A2A_TEXT'\nThe text of the message.\nEND_OF_A2A_TEXT\n` },
  { in: "send", test: "T34: ", gone: "removing characters that hide a text", file: "src/envelope.mjs", from: `|(?!\\uFE0F)\\p{Default_Ignorable_Code_Point}`, to: `` },
  { in: "send", test: "T37: ", gone: "storing before printing", file: "src/laptop.mjs", from: `    try { store.addSent(`, to: `    await print("[a2a] Sent.\\n");\n    try { store.addSent(` },
  { in: "talk", test: "T39: ", gone: "asking the owner once", file: "bin/a2a", from: `if (!(await askRelease({ text, to: peer, command: windows })))`, to: `if (false)` },
  { in: "talk", test: "T40: ", gone: "staying in the released conversation", file: "src/store.mjs", from: `q.inTalk.get(re, talk.root) === undefined ? "other-talk" : null`, to: `null` },
  { in: "talk", test: "T40: ", gone: "answering only the other side", file: "src/store.mjs", from: `FROM messages WHERE id = ? AND kind = 'in'\n`, to: `FROM messages WHERE id = ?\n` },
  { in: "talk", test: "T41: Stop", gone: "the number of messages", file: "src/store.mjs", from: `return talk.left <= 0 ? "used-up" : null;`, to: `return null;` },
  { in: "talk", test: "T41: a stop during", gone: "asking again after the countdown", file: "bin/a2a", from: "if (late) throw new UserError(`Not sent: ${NOT_COVERED[late]}`);", to: `` },
  { in: "talk", test: "T42: ", gone: "asking when the screen is locked", file: "bin/a2a", from: `if (answer === "locked") return "the screen is locked";`, to: `if (answer === "locked") return null;` },
  { in: "talk", test: "T43: what looks", gone: "holding what looks private", file: "bin/a2a", from: `if (sign) return sign;`, to: `` },
  { in: "talk", test: "the time limit", gone: "the time limit", file: "src/store.mjs", from: ` || now() >= talk.until`, to: `` },
  { in: "alone", test: "T45: ", gone: "leaving the tools out", file: "src/alone.mjs", from: `"--tools", "", `, to: `` },
  { in: "alone", test: "T46: ", gone: "the proof before the release", file: "bin/a2a", from: `await proveDaily({ store, command: claude });`, to: `` },
  { in: "alone", test: "T50: it is not", gone: "a new proof after an update", file: "src/alone.mjs", from: `[version, command, ARGS, ENV]`, to: `[command, ARGS, ENV]` },
  { in: "alone", test: "T50: it is not", gone: "a new proof after a refused answer", file: "src/alone.mjs", from: `if (e instanceof Unsafe) store.setProven(null);`, to: `` },
  { in: "alone", test: "T50: it counts", gone: "a new proof every day", file: "src/store.mjs", from: ` && age < PROOF_MS`, to: `` },
  { in: "alone", test: "T46: ", gone: "looking for the secrets", file: "src/alone.mjs", from: `if (secrets.some((secret) => text.includes(secret)))`, to: `if (false)` },
  { in: "alone", test: "T46: ", gone: "counting what it was given", file: "src/alone.mjs", from: `if (!(tokens <= mostTokens(system + prompt)))`, to: `if (false)` },
  { in: "alone", test: "T47: if it is given", gone: "counting what each run was given", file: "src/alone.mjs", from: `if (!(tokens <= mostTokens(system + prompt)))`, to: `if (false)` },
  { in: "alone", test: "T47: if it uses", gone: "looking at what each run did", file: "src/alone.mjs", from: `if (e.type === "assistant" && `, to: `if (false && ` },
  { in: "alone", test: "T48: what names", gone: "holding the account's address", file: "src/alone.mjs", from: ` ?? (namesAccount(text, email) ? "it may contain your account's address" : null)`, to: `` },
  { in: "alone", test: "T48: what names", gone: "ending the release with the window", file: "src/alone.mjs", from: `    // Also after an error: nothing goes on without this window.\n    store.stopTalk();`, to: ``, also: [`{ store.stopTalk(); stop.abort(); }`, `{ stop.abort(); }`] },
  { in: "alone", test: "T49: ", gone: "refusing the address in the summary", file: "bin/a2a", from: `throw new UserError("The summary contains your account's address. Leave it out");`, to: `{}` },
  { in: "read", test: "T38: ", gone: "breaking long lines", file: "src/laptop.mjs", from: `columns: process.stdout.columns`, to: `` },
  { in: "read", test: "T2: ", gone: "fetching before reading", file: "bin/a2a", from: `await tryFetch(fetchNew);\n      await store.takeUnread(show);`, to: `await store.takeUnread(show);` },
  { in: "read", test: "T24: ", gone: "the label", file: "bin/a2a",
    from: `print(format(records, config) || NOTHING_UNREAD)`, to: `print(records.map((r) => r.text + "\\n").join("") || NOTHING_UNREAD)` },
  { in: "watch", test: "T25: ", gone: "remembering what was printed", file: "src/watch.mjs", from: `    last = news.last;\n`, to: `` },
  { in: "watch", test: "T12: ", gone: "connecting again after a failure", file: NTFY, from: `if (!(e instanceof NtfyError) || e.refused) throw e;`, to: `throw e;` },
  { in: "watch", test: "T26: ", gone: "being silent (it answers by itself)", file: "src/watch.mjs", from: `await fetchNew(); await show();`, to: `await fetchNew(); await show(); await ntfy.publish("x");` },
  { in: "wait", test: "T29: ", gone: "leaving withheld messages out", file: "src/wait.mjs",
    from: `if (store.unreadCount()) {\n        const { printed, lost } = await store.takeUnread(show, { held: false,`, to: `if (true) {\n        const { printed, lost } = await store.takeUnread(show, { held: true,` },
  { in: "wait", test: "T30: ", gone: "noticing that another session took over", file: "src/wait.mjs", from: `if (!store.isListener(listener)) return await print(LOST);`, to: `` },
  { in: "wait", test: "T35: ", gone: "refusing a restart that lost the role", file: "src/wait.mjs", from: `const gone = again !== undefined && !store.isListener(again);`,
    to: `if (again !== undefined && !store.isListener(again)) again = undefined; const gone = false;` },
  { in: "wait", test: "T31: ", gone: "asking for the live log at the start", file: "src/wait.mjs", from: `    if (!store.watchRunning()) throw new UserError(NO_WATCH);\n    const listener`, to: `    const listener` },
  { in: "wait", test: "T32: ", gone: "ending by itself", file: "src/wait.mjs", from: `if (Date.now() - start >= minutes * 60_000)`, to: `if (false)` },
  { ...ENVELOPE, test: "case 65: ", gone: "T11: checking that the text was not changed", from: `, decipher.final()`, to: `` },
  { ...ENVELOPE, test: "case 66: ", gone: "T11: checking that sender, ID and time were not changed", from: `, decipher.final()`, to: `` },
  { ...ENVELOPE, test: "case 72: ", gone: "T11: noticing a repeat", from: `if (seen(header.id) === true)`, to: `if (seen(header.id) === 1)` },
  { ...ENVELOPE, test: "case 39: ", gone: "T27: cleaning a text that arrives", from: `text: cleanText(text) } };`, to: `text } };` },
  { ...STORE, test: "C89 ", gone: "T27: the mark in front of every line", from: "`| ${line}\\n`", to: "`${line}\\n`" },
  { ...STORE, test: "C13 ", gone: "T11: keeping the ID of a deleted message", from: `SET kind = NULL,`, to: `SET kind = NULL, id = NULL,` },
  { ...STORE, test: "C60 ", gone: "T9: overwriting what is deleted", from: `PRAGMA secure_delete = ON;`, to: `PRAGMA secure_delete = OFF;` },
  { ...STORE, test: "C30 ", gone: "T24: marking a message as read", from: `for (const row of rows) q.mark.run(row.pos);`, to: `` },
  { ...STORE, test: "C43 ", gone: "T30: asking whether another session took over", from: `listener === null || isListener(listener) ?`, to: `true ?` },
  { ...STORE, test: "C68 ", gone: "keeping an unread message past 30 days", from: ` AND done IS NOT 0`, to: `` },
  { ...STORE, test: "C92 ", gone: "T36: trying a withheld message again", from: `if (!result.ok && result.reason !== "repeat") continue;`, to: `continue;` },
  { ...STORE, test: "C94 ", gone: "T36: keeping it when the clock is put right", from: ` AND NOT (kind = 'held' AND text IS NOT NULL)`, to: `` },
  ...(mac ? [
    { test: "T44: ", in: "talk", gone: "taking the Return key from Allow", file: TALK, from: `alert.buttons.objectAtIndex(0).keyEquivalent = '';`, to: `` },
    { test: "T44: ", in: "talk", gone: "noticing a locked screen", file: TALK, from: ` || Boolean(state.CGSSessionScreenIsLocked)`, to: `` },
    { test: "T28: the macOS dialog", in: "dialog", gone: "showing the text as it is", file: MACOS,
      from: `view.string = text;`, to: `view.string = ObjC.unwrap(text).trim().replace(/\\t/g, " ");` },
    { test: "T28: the macOS dialog", in: "dialog", gone: "taking the Return key from Send", file: MACOS,
      from: `alert.buttons.objectAtIndex(0).keyEquivalent = '';`, to: `` },
    { test: "T28: the macOS dialog", in: "dialog", gone: "Send on the right and Cancel on the left", file: MACOS,
      from: `alert.addButtonWithTitle('Send');\n  alert.addButtonWithTitle('Cancel');`, to: `alert.addButtonWithTitle('Cancel');\n  alert.addButtonWithTitle('Send');` },
    { test: "T28: the macOS dialog", in: "dialog", gone: "the right result for each button", file: MACOS,
      from: `Number(code) === 1000`, to: `Number(code) === 1001` },
  ] : []),
];

// Run in the container by scripts/check-dialog-linux.sh.
const linux = [
  { test: "T23: a click", gone: "cancel as the answer unless Send was clicked", from: `let answer = 'cancel'`, to: `let answer = 'send'` },
  { test: "Escape cancels", gone: "the Escape key", from: `window.add_controller(keys);`, to: `` },
  { test: "no key sends", gone: "keeping the keyboard away from Send", from: `focusable: false`, to: `focusable: true` },
  { test: "T28: the dialog shows", gone: "showing the text as it is", from: `set_text(text, -1)`, to: `set_text(text.trim(), -1)` },
  { test: "a text that is not", gone: "the check for valid UTF-8", from: `fatal: true`, to: `fatal: false` },
].map((c) => ({ ...c, file: LINUX, in: "linux/dialog.linux" })).concat([
  { test: "T44: only a click", gone: "cancel as the answer unless Allow was clicked", from: `let answer = 'cancel'`, to: `let answer = 'allow'` },
  { test: "T44: no key", gone: "keeping the keyboard away from Allow", from: `can_focus: false`, to: `can_focus: true` },
  { test: "T44: the release shows", gone: "showing the text as it is", from: `set_text(text, -1)`, to: `set_text(text.trim(), -1)` },
  { test: "T44: Stop stops", gone: "stopping when the button goes down", from: `stop.connect('pressed', () => { stopped = true; });`, to: `` },
  { test: "T44: it does not take", gone: "being a popup", from: `type: Gtk.WindowType.POPUP, `, to: `` },
  { test: "T44: it stands", gone: "choosing X11", from: `  GLib.unsetenv('GDK_BACKEND');\n`, to: `` },
  { test: "T42: a screen", gone: "asking the screen lock", from: `return says.includes(true) || !says.includes(false);`, to: `return false;` },
  { test: "T42: a screen", gone: "the hint of the login service", from: ` || login(session, 'Session', 'LockedHint') !== false`, to: `` },
  { test: "T42: a screen", gone: "noticing another user", from: `login(session, 'Session', 'Active') !== true || `, to: `` },
  { test: "T42: if nobody", gone: "taking no answer as locked", from: ` || !says.includes(false)`, to: `` },
].map((c) => ({ ...c, file: "src/talk-linux.js", in: "linux/talk.linux" })));
if (process.argv[2] === "linux") cases.splice(0, cases.length, ...linux);

const run = (dir, c) => new Promise((done) => execFile(process.execPath,
  ["--test", "--test-reporter=tap", "--test-timeout=20000", `--test-name-pattern=(^| )${c.test}`, join("tests", c.in.startsWith("linux/") ? `${c.in}.mjs` : `${c.in}.test.mjs`)],
  { cwd: dir, timeout: 60_000, env: { ...process.env, MODULE_UNDER_TEST: join(dir, c.file) } }, (error, out) => done({ passed: !error && /^# pass [1-9]/m.test(out), failed: /^# (fail|cancelled) [1-9]/m.test(out), out })));

async function check(c) {
  const dir = mkdtempSync(join(tmpdir(), "a2a-red-"));
  try {
    for (const d of ["bin", "src", "tests", "commands"]) cpSync(d, join(dir, d), { recursive: true });
    const path = join(dir, c.file), code = readFileSync(path, "utf8");
    if (code.split(c.from).length !== 2) return "FAIL: the protection is not in the code exactly once";
    const changed = code.replace(c.from, () => c.to);
    writeFileSync(path, c.also ? changed.replace(c.also[0], () => c.also[1]) : changed);
    const red = await run(dir, c);
    if (!red.failed) return "FAIL: the test does not notice";
    writeFileSync(path, code);
    if (!(await run(dir, c)).passed) return "FAIL: does not pass with the protection in place";
    const why = red.out.match(/^\s*error: (?:\|-\n\s*)?(.*)$/m)?.[1] ?? "it ran into the time limit";
    return `red, then green (${why})`;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

let bad = 0;
const queue = [...cases];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let c; (c = queue.shift());) {
    const result = await check(c);
    if (result.startsWith("FAIL")) bad++;
    console.log(`${c.test} | without ${c.gone}: ${result}`);
  }
}));
console.log(bad ? `FAIL: ${bad} of ${cases.length}` : `OK: ${cases.length} protections, each missed by its test`);
process.exit(bad ? 1 : 0);
