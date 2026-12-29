// For the owner: a released talk with the real windows, real clicks and a really
// locked screen, between two pretend laptops on this computer. Nothing leaves this
// computer. Run it with: node tests/by-hand/talk.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ids, twoLaptops } from "../laptops.mjs";

const ends = [];
const { one, two } = await twoLaptops({ after: (f) => ends.push(f) });
await one.run(["send", "This is only a test. Nothing leaves this computer."]);
const [id] = ids((await two.run(["read"])).out);
two.answer("cancel"); // the dialog for a single message is a stand-in that says no
const results = [];
const step = (right, text) => { results.push(right); console.log(`  ${right ? "OK" : "WRONG"}: ${text}`); };

async function release(what) {
  console.log(what);
  const run = await two.run(["talk", "--re", id, "TEST"]);
  return run.out.match(/--talk ([0-9a-f]{32}) /)?.[1];
}
async function answer(what, token, leaves, says) {
  console.log(what);
  const run = await two.run(["send", "--talk", token ?? "0".repeat(32), "--re", id], "TEST answer.\n\"quotes\" $(date) `date`");
  const arrived = (await one.run(["read"])).out.includes("| TEST answer.");
  step(arrived === leaves && says.test(run.out + run.err), `the answer ${arrived ? "arrived" : "did not arrive"}. ${(run.out + run.err).trim()}`);
}

step(!(await release("1 of 6: press Return (nothing should happen), then click Cancel.")), "not released");
const token = await release("2 of 6: click Allow.");
step(Boolean(token), token ? "released" : "not released");
await answer("3 of 6: go on typing somewhere for 20 seconds. The small window must not take your typing.", token, true, /Sent to/);
await answer("4 of 6: lock the screen now (Control-Command-Q, on Linux mostly Super-L) and unlock it after a few seconds.", token, false, /the screen is locked/);
await answer("5 of 6: click Stop in the small window.", token, false, /the owner stopped the talk/);
await answer("6 of 6: nothing to do.", token, false, /not released any more/);

for (const f of ends) await f();
console.log(results.every(Boolean) ? "RESULT: all OK" : "RESULT: something is wrong");
process.exit(results.every(Boolean) ? 0 : 1);
