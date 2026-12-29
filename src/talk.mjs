// A released talk (SPEC.md R17): answers in one conversation leave without a click
// for each, after a countdown the owner can stop. This file decides what may leave
// that way; everything else goes through the dialog of R13.
import { fileURLToPath } from "node:url";
import { runDialog } from "./dialog.mjs";

export const DEFAULT_MINUTES = 30, MAX_MINUTES = 120, DEFAULT_MESSAGES = 20, MAX_MESSAGES = 50;
export const COUNTDOWN_S = 20;
const LONG_BYTES = 4000;

const here = (file) => fileURLToPath(new URL(file, import.meta.url));
export const WINDOWS = process.platform === "darwin"
  ? ["/usr/bin/osascript", "-l", "JavaScript", here("talk-macos.js")] : ["gjs", "-m", here("talk-linux.js")];

// It catches mistakes, not somebody who hides something on purpose. Anything found
// only means that the owner is asked, so it may find too much.
const SIGNS = [
  ["an email address", /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i],
  ["a file path", /(^|[^\w.:/])(~\/|\/(Users|home|root|etc|var|tmp|private|opt|usr|mnt|srv|Volumes|Library|Applications)\b)|\b[A-Z]:\\|file:\/\//im],
  ["a key or password", /-----BEGIN|\b(sk-|gh[opsu]_|github_pat_|xox[a-z]-|tk_|AKIA|eyJ)[\w-]{8,}|(pass ?wor[dt]|passwd|kennwort|secret|token|api[ _-]?key|schlüssel)\s*[:=]\s*\S/i],
  ["a key or password", /(?=[A-Za-z0-9+_=]*[0-9])(?=[A-Za-z0-9+_=]*[A-Za-z])[A-Za-z0-9+_=]{20,}/],
];

// Why this text needs a click although the talk is released, or null.
export function needsClick(text) {
  if (Buffer.byteLength(text) > LONG_BYTES) return "it is long";
  const sign = SIGNS.find(([, pattern]) => pattern.test(text));
  return sign ? `it may contain ${sign[0]}` : null;
}

// Once, for the whole talk. True only if the owner clicked Allow.
export async function askRelease({ text, to, command = WINDOWS }) {
  return (await runDialog({ command, args: ["release", to], text, answers: ["allow", "cancel"] })) === "allow";
}

// For each message: "send" when the time is over, "stop" if the owner clicked Stop,
// "locked" if the screen is locked, so that nobody can see it.
export const countdown = ({ text, to, seconds = COUNTDOWN_S, command = WINDOWS }) =>
  runDialog({ command, args: ["countdown", to, String(seconds)], text, answers: ["send", "stop", "locked"] });
