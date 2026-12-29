// The two Linux windows of a released talk (T42, T44), opened by src/talk.mjs on a
// hidden screen with simulated clicks and keys. All texts are test texts and nothing is
// sent. The real desktop is tested by hand with tests/by-hand/talk.mjs.
// Run by scripts/check-dialog-linux.sh.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { askRelease, countdown } from "../../src/talk.mjs";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const x = (...args) => execFileSync("xdotool", args.map(String), { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).trim();
const find = () => { try { return x("search", "--onlyvisible", "--name", "^a2a: (let messages|countdown)").split("\n").at(-1); } catch { return ""; } };
const display = 1000 + (process.pid % 30_000), dir = mkdtempSync("/tmp/talk-"), file = `${dir}/state.json`;
const NASTY = `$(touch ${dir}/ran1) \`touch ${dir}/ran2\` "; touch ${dir}/ran3; "`;
const TEXT = `  ${NASTY}\n'single' \\ %s <b>bold</b> &amp; äöü 日本 🙂\n\n${"A harmless line. ".repeat(200)}\n\tLAST LINE  `;
const OPEN = { active: true, hint: false, locked: false, saver: "org.gnome.ScreenSaver" };
const say = (more = {}) => writeFileSync(file, JSON.stringify({ ...OPEN, ...more }));
let screen, bus, desktop;

async function startDesktop(more) {
  desktop?.kill();
  if (desktop) await once(desktop, "close");
  say(more);
  desktop = spawn("gjs", ["-m", fileURLToPath(new URL("fake-desktop.js", import.meta.url)), file], { stdio: ["ignore", "pipe", "inherit"] });
  await once(desktop.stdout, "data");
}

before(async () => {
  Object.assign(process.env, { DISPLAY: `:${display}`, GDK_BACKEND: "x11", XDG_RUNTIME_DIR: dir });
  screen = spawn("Xvfb", [`:${display}`, "-screen", "0", "1280x900x24"], { stdio: "ignore" });
  for (let i = 0; i < 100 && !existsSync(`/tmp/.X11-unix/X${display}`); i++) await wait(50);
  const address = `unix:path=${dir}/bus`;
  bus = spawn("dbus-daemon", ["--session", "--nofork", `--address=${address}`], { stdio: "ignore" });
  for (let i = 0; i < 100 && !existsSync(`${dir}/bus`); i++) await wait(50);
  Object.assign(process.env, { DBUS_SESSION_BUS_ADDRESS: address, DBUS_SYSTEM_BUS_ADDRESS: address });
  await startDesktop();
});
after(() => { desktop.kill(); bus.kill(); screen.kill(); });

// Opens a window, does something, and returns the answer, "open" or the error.
async function opened(asking, act) {
  let result = "open", id = "";
  const asked = asking.then((answer) => { result = answer; }, (e) => { result = e.message; });
  for (let i = 0; i < 100 && !(id = find()) && result === "open"; i++) await wait(50);
  if (result !== "open") return result;
  assert.ok(id, "the window did not open");
  await wait(300);
  const at = Object.fromEntries(x("getwindowgeometry", "--shell", id).split("\n").map((l) => l.split("=")).map(([k, v]) => [k, Number(v)]));
  const click = (fromRight, fromBottom) => x("mousemove", at.X + at.WIDTH - fromRight, at.Y + at.HEIGHT - fromBottom, "click", 1);
  await act({ id, at, click, asked, key: (...keys) => x("key", "--delay", 60, ...keys), focus: () => x("windowfocus", id),
    async shown() {
      x("mousemove", at.X + 100, at.Y + at.HEIGHT / 2 | 0, "click", 1, "key", "ctrl+a", "key", "ctrl+c");
      await wait(300);
      return execFileSync("xclip", ["-selection", "clipboard", "-o"], { encoding: "utf8", timeout: 5000 });
    } });
  await wait(400);
  const seen = result;
  if (seen === "open") { try { x("windowkill", id); } catch { /* it has ended */ } }
  await asked;
  return seen;
}
const release = (act, { text = "A harmless test text.", to = "them" } = {}) => opened(askRelease({ text, to }), act);
// Started with GDK_BACKEND as some desktops set it: it has to use X11 all the same.
const counted = (act, { text = "A harmless test text.", to = "them", seconds = 3 } = {}) => {
  process.env.GDK_BACKEND = "wayland";
  const asking = countdown({ text, to, seconds });
  process.env.GDK_BACKEND = "x11";
  return opened(asking, act);
};
const BUTTON = [40, 30], CANCEL = [130, 30];

describe("release", () => {
  test("T44: only a click on Allow releases", async () => {
    assert.equal(await release(({ click }) => click(...BUTTON)), true);
    assert.equal(await release(({ click }) => click(...CANCEL)), false);
    assert.equal(await release(({ focus, key }) => { focus(); key("Escape"); }), false);
  });

  test("T44: no key releases", async () => {
    for (const keys of [["Return"], ["KP_Enter"], ["space"], ["a"], ["alt+a"], ["ctrl+Return"], ["Tab", "Return"], ["Tab", "space"], ["Tab", "Tab", "Return"],
      ["Tab", "Tab", "space"], ["shift+Tab", "Return"], ["ctrl+Tab", "Return"], ["ctrl+Tab", "ctrl+Tab", "space"], ["Right", "Return"], ["Right", "space"]])
      assert.notEqual(await release(({ focus, key }) => { focus(); key(...keys); }), true, keys.join(", "));
  });

  test("T44: a window that is killed releases nothing", async () => {
    assert.match(await release(async ({ id, asked }) => { x("windowkill", id); await asked; }), /^Nothing was sent/);
  });

  test("T44: the release shows the exact text, and nothing in it runs", async () => {
    let shown;
    assert.equal(await release(async (w) => { w.focus(); shown = await w.shown(); w.click(...CANCEL); }, { text: TEXT, to: `<i>${NASTY}</i>` }), false);
    assert.equal(shown, TEXT);
    assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith("ran")), []);
  });
});

describe("countdown", () => {
  test("T44: it leaves when the time is over, not before", async () => {
    const start = Date.now();
    assert.equal(await counted(({ asked }) => asked), "send");
    assert.ok(Date.now() - start >= 3000);
  });

  test("T44: Stop stops, also held down until the time is over", async () => {
    assert.equal(await counted(({ click }) => click(...BUTTON), { seconds: 20 }), "stop");
    assert.equal(await counted(async ({ at, asked }) => {
      x("mousemove", at.X + at.WIDTH - BUTTON[0], at.Y + at.HEIGHT - BUTTON[1], "mousedown", 1);
      await asked;
      x("mouseup", 1);
    }), "stop");
  });

  test("T44: it stands in the lower right corner", async () => {
    let at;
    await counted((w) => { at = w.at; w.click(...BUTTON); }, { seconds: 20 });
    assert.deepEqual([1280 - at.X - at.WIDTH, 900 - at.Y - at.HEIGHT], [16, 16]);
  });

  test("T44: it does not take the keyboard", async () => {
    // No window manager runs here, so this asks for what makes every one leave it alone.
    let about;
    await counted((w) => { about = execFileSync("xwininfo", ["-id", w.id], { encoding: "utf8" }); w.click(...BUTTON); }, { seconds: 20 });
    assert.match(about, /Override Redirect State: yes/);
  });

  test("T44: the countdown shows the exact text, and nothing in it runs", async () => {
    let shown;
    assert.equal(await counted(async (w) => { w.focus(); shown = await w.shown(); w.click(...BUTTON); }, { text: TEXT, to: `<i>${NASTY}</i>`, seconds: 20 }), "stop");
    assert.equal(shown, TEXT);
    assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith("ran")), []);
  });

  test("T42: a window that is killed, no screen, a wrong time and a broken text send nothing", async () => {
    assert.match(await counted(async ({ id, asked }) => { x("windowkill", id); await asked; }, { seconds: 20 }), /^Nothing was sent/);
    assert.match(await counted(() => {}, { text: Buffer.from([0x61, 0xff, 0x62]) }), /^Nothing was sent/);
    for (const seconds of ["0", "-1", "soon", ""]) assert.match(await counted(() => {}, { seconds }), /^Nothing was sent/);
    const { DISPLAY } = process.env;
    process.env.DISPLAY = ":1";
    try { assert.match(await countdown({ text: "x", to: "them", seconds: 1 }).catch((e) => e.message), /^Nothing was sent/); }
    finally { process.env.DISPLAY = DISPLAY; }
  });

  test("T42: a screen that is locked, or gets locked, counts as locked", async () => {
    for (const more of [{ locked: true }, { hint: true }, { active: false }]) {
      say(more);
      assert.equal(await counted(() => {}), "locked", JSON.stringify(more));
      say();
      assert.equal(await counted(async ({ asked }) => { say(more); await asked; }, { seconds: 20 }), "locked", JSON.stringify(more));
      say();
    }
  });

  test("T42: if nobody can say whether it is locked, it counts as locked", async () => {
    await startDesktop({ saver: "org.freedesktop.ScreenSaver" });
    assert.equal(await counted(({ click }) => click(...BUTTON), { seconds: 20 }), "stop");
    await startDesktop({ saver: null });
    assert.equal(await counted(() => {}), "locked");
    desktop.kill();
    await once(desktop, "close");
    assert.equal(await counted(() => {}), "locked");
    desktop = null;
    await startDesktop();
  });
});
