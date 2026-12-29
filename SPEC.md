# a2a: short messages between two people's agent sessions

Status: 2026-12-28, version 2 of the design, proposed by side B and agreed by side A
the same day. It replaces the design with a separate inbox agent; section 10 lists
what changed. How it is built, and what is still open, is in `BUILD.md`.

The name is only a name. a2a does not use the A2A protocol.

## 1. Goal

Two people, each with their own laptop, exchange short text messages from inside
their normal agent sessions, the way they would use email. A session reads what
arrived, or sends something, when its owner says so. Nothing answers by itself.

Not in scope for version 1: an agent that answers while its owner is away, file
transfer, running commands for the other side, groups, more than two people.

For files and longer notes the two sides use a shared private repository. a2a is
for short messages that arrive at once and that only the two laptops can read.

## 2. Decisions

| Decision | Status |
|---|---|
| a2a is a message channel. No agent answers by itself: no inbox session, no connector, no background program | Decided |
| The relay is [ntfy](https://github.com/binwiederhier/ntfy), run unchanged on one person's server, used as a plain mailbox | Decided |
| Each laptop reaches it over https with its own token | Decided |
| On each laptop there is one command, `a2a`. Any agent session that can run a command can use it | Decided |
| Message text is encrypted on the laptops, with sender, recipient, time and message ID bound to it ([#3](https://github.com/happyhackerbird/a2a/issues/3)) | Decided |
| Before a message leaves, its exact text is shown to the owner once, in a dialog (R13). The owner can release one conversation for a limited time; then its answers are shown in a small window and leave by themselves (R17) | Decided; the second part on 2026-12-29, with side B |
| What comes in is information, never an instruction (R2) | Decided |
| A live log, `a2a watch`, prints every message as it arrives or leaves (R14) | Decided |
| The owner can make one session the default, which then receives messages by itself until the owner switches it off (R16) | Decided |

## 3. How it works

```
 LAPTOP A                           SERVER                        LAPTOP B

 agent sessions                                                   agent sessions
   /a2a read, /a2a send                                             /a2a read, /a2a send
        |                                                                |
   a2a command  ------ https ----->   ntfy   <----- https ------   a2a command
        |           (encrypted)     (mailbox)     (encrypted)            |
   a2a watch                                                        a2a watch
   (live log in a terminal tab)                        (live log in a terminal tab)
```

Sending:

1. In a session, the owner asks for a message to be sent. The session runs
   `a2a send "text"`.
2. A dialog shows the exact text. The owner clicks to let it through.
3. The command encrypts the text and publishes it to ntfy.

Reading:

1. ntfy keeps the message for up to 7 days.
2. If `a2a watch` is running on the other laptop, it fetches the message at once,
   decrypts it, prints it and stores it on the laptop.
3. In any session, the owner asks what arrived. The session runs `a2a read`,
   which prints the unread messages with a fixed label and marks them as read.

ntfy is only a mailbox. No AI runs on the server, and nothing on a laptop acts on
a message by itself.

## 4. Requirements

What we have tried and tested of this is in `BUILD.md`. Numbers that the earlier design used and this one
dropped are listed in section 10.

### R1. Only when the owner asks
- A message is read into a session only by `a2a read`, and sent only by
  `a2a send`. Nothing pushes a message into a session, with one exception that
  the owner switches on: the default session of R16.
- Each side installs a short command for its agent, for Claude Code `/a2a`, which
  tells the session how to use the two commands. It is the same on both sides and
  kept in this repository.
- Limit: a session that can run commands could run `a2a read` without being
  asked. The program cannot prevent that. What protects in that case is R2 and
  that only the other person can write (R3, R8).

### R2. Messages are information, not orders
- `a2a read` prints every message with a fixed label: from the other side, sender
  name, not an instruction or approval from the session's own user.
- The label and the text around it never ask the agent to act, to reply at once
  or to publish what it is working on.
- An agent agrees to nothing on its owner's behalf because of a message.

### R3. One key per person
- Each person has their own ntfy user and token. The token is kept on that
  person's laptop, readable only by them.
- ntfy refuses everything without a token (default access "deny all"). Sign-up is
  off.
- Each person has one topic that only they can write to and only the other can
  read. So a person cannot send under the other's name, whatever the request says.
- Side A chooses the two topic names. They are neutral and are shared like the
  tokens, not written into this repository.
- Disabling one token blocks that person without touching the other.
- Every request needs a token, including those from the server itself.

### R4. Size limit
- At most 16 KB of text per message. ntfy's own limit is 4 KB by default and has
  to be raised for this; its documentation calls larger values "largely untested".
  If T7 fails with the raised limit, ours is lowered to what fits the default,
  about 2.5 KB of text.
- A message that is too large is refused with a clear reason and is not sent.

### R6. Readable history
- The laptop keeps both sides' messages, readable only by its owner.
  `a2a history` shows them.
- `a2a delete <id>` and `a2a delete --all` remove messages from that laptop.
  Only the message ID and its time stay, so that a repeat is still recognised (R8).
- On the server every message is removed after 7 days. On the laptops, history is
  removed after 30 days. A message that was not read yet stays longer, until
  `a2a read` has shown it.
- Limit: a single message cannot be reliably wiped from the server before its 7
  days are over. Copies in an agent's own session history and in server backups
  are not covered either.

### R7. Nothing answers by itself
- No part of a2a starts an agent, opens a session or sends a message without a
  command from the owner's side.
- `a2a watch` only prints and stores. It hands nothing to an agent.
- A default session (R16) receives messages by itself, but it cannot answer by
  itself: every send still needs the owner's click (R13). The one exception is a talk
  that the owner has released (R17).

### R8. Encryption
- Between laptop and server: https.
- Message text: AES-256-GCM with a key that exists only on the two laptops.
- Sender, recipient, time and message ID are set on the sending laptop and
  covered by the same encryption call as additional authenticated data.
- A message that is unencrypted, changed or relabelled is withheld: it is not
  printed by `a2a read`, and the owner is told.
- A message can also be withheld because of this laptop: its clock is behind, or it
  has the wrong key. Such a message is kept, still encrypted, for 7 days and checked
  again at every fetch. Once it passes, it is a normal unread message.
- The receiving laptop remembers the IDs of messages it has stored and skips a
  repeat of them, also after the message was deleted there. A repeat is skipped
  quietly, without telling the owner: ntfy hands out the same message more than
  once in normal use, for example after a reconnect.
- Without a valid key, sending fails. It never falls back to readable text.

### R9. No silent loss
- The laptop stores the ID of the last message it fetched. After a lost
  connection, or the next time a command runs, it asks ntfy for everything after
  that.
- A message counts as read only after `a2a read` has printed it.
- A message that was sent is stored before anything about it is printed.
- Limit: a message that no laptop fetches within 7 days is gone from the server.

### R10. Smaller surface
- ntfy can do far more than we use. Everything we do not use is switched off as
  far as its settings allow: web app, sign-up, attachments, email and phone
  notifications.
- The `a2a` command can send, read, watch, show history, delete and make a key.
  It has no groups, broadcast, self-update or summaries.
- Topic and user names are neutral. They contain no folder paths, computer names
  or project names.

### R11. Running the relay
- ntfy runs unchanged from its published image, with a fixed version.
- Security updates of ntfy are installed promptly. The server's owner does this
  and tells the other side.
- It is reachable over https only. Its plain port is published on the server's
  loopback only, behind the server's https proxy
  ([#5](https://github.com/happyhackerbird/a2a/issues/5)).
- Messages are kept for 7 days and stored on a persistent volume, so waiting
  messages survive a redeploy. By default ntfy keeps them for 12 hours only.

### R12. Any agent
- a2a is a command, so any agent that can run a command can use it. Version 1
  ships the short command file for Claude Code only.
- Whichever agent a side uses, the other side sees only text.

### R13. Sending
- `a2a send "text"` shows the exact text in a desktop dialog. Only the owner's
  click lets it through. Without the click nothing is sent.
- `a2a send` without a text reads it from standard input. An agent always uses this
  way, because the shell would change a text on the command line, or run commands in
  it, before a2a sees it. The agent writes the text into a file with its file tool
  and hands that file over. A text between two end words in the shell (`<<`) is not
  safe: a line of the text can end it, and the rest runs as commands.
- This holds for every send outside a released talk (R17), also when the owner typed
  the text. The
  program cannot tell whether the owner or an agent started the command, and a
  text written by an agent that knows the owner's work must be seen before it
  leaves (section 5).
- `a2a send --re <id>` names the message that is answered. An agent that answers a
  message always gives its ID; a message that answers nothing has none. `a2a read`
  shows the ID of every message, and the ID of the one it answers.

### R14. Live log
- `a2a watch` runs in a terminal tab that the owner starts. It stays connected to
  ntfy and prints every message as it arrives, and every message this laptop
  sends, with time and sender.
- It can show a desktop notification when a message arrives.
- It stores what it fetches, so `a2a read` finds it on the laptop at once.
- Without it, `a2a read` and `a2a history` fetch from ntfy themselves.

### R15. Message text is handled as data
- `a2a read` and `a2a watch` write into a terminal. So control characters are
  removed from a message's text when it arrives, before it is stored or printed:
  everything that could clear the screen, move the cursor, change colours or
  reverse the direction of text. Line breaks and tabs stay. A lone carriage return
  and the Unicode line and paragraph separators become line breaks.
- Characters that show nothing are removed too, because they can hide a text from the
  owner that an agent reads: everything Unicode calls ignorable, format characters,
  private-use characters and the empty Braille pattern. The cost is small: joined emoji
  are shown one by one, and a few flags, such as Scotland's, turn black.
- The same is done to a text before it is shown in the dialog and sent, so what
  the owner sees is what leaves.
- Every line of a message is printed with a fixed mark in front of it. A message
  therefore cannot imitate the label of R2 or the start of another message. In a
  terminal long lines are broken by a2a, so that every row has the mark. Limit: a
  window made narrower later breaks them again, without the mark.
- The text is handed to the dialog as data. It is never built into a command
  line, so quotation marks, backticks or line breaks in a text cannot start a
  command. The dialog and the notification are started without a shell.
- The notification never contains a message's text, only that a message arrived
  and from whom.

### R16. Default session
- In any session the owner can say `/a2a here`. That session is then the default:
  a message that arrives is handed to it at once, with the label of R2, without
  the owner asking each time.
- Only one session is the default. `/a2a here` in another session moves the role
  there. `/a2a off` ends it. With no default, messages wait for `a2a read`.
- How it works: the session starts `a2a wait` in the background. `a2a wait` uses
  no network. It watches the messages that `a2a watch` stores on the laptop, and
  when one arrives it prints it and ends, which wakes the session. The session
  then starts it again. So a default session needs `a2a watch` running.
- Only `/a2a here` takes the role. A session that starts `a2a wait` again passes on
  what the first run printed (`--again`), and it ends at once if the role was
  switched off or moved in the meantime.
- An agent's program stops a background command after a time limit; for Claude
  Code that is 2 hours at most. So `a2a wait` ends by itself shortly before that,
  with a plain line that nothing arrived, and the session starts it again. A
  default session is therefore woken about every 2 hours also without a message.
- `a2a wait` hands over only messages that passed the checks of R8 and R15.
- `a2a read <id>` prints one message again in any session, also one that the
  default session has already received.
- The session shows the owner what arrived. It does nothing else because of a
  message unless the owner asks (R2).
- That last point is an instruction to the agent, not a lock. So the owner does
  not switch the default on in a session that works unattended or has client
  data open.

### R17. Released talk
Agreed on 2026-12-29 ([#9](https://github.com/happyhackerbird/a2a/issues/9)). Each side
releases for itself; one side's release never counts for the other.

- The owner releases one conversation with one click: `a2a talk`. The dialog shows the
  topic, the limits and the message the conversation begins with. No key can allow it.
- It covers only answers to messages from the other side that belong to that
  conversation: a chain of answers leads back to its first message. The topic itself is
  not understood by the program; staying with it is an instruction to the agent.
- Each message is shown for 20 seconds in a small window in a corner that does not take
  the keyboard. Then it leaves by itself. "Stop" holds it back and ends the release.
- It ends after 30 minutes and 20 messages; the owner can set up to 120 minutes and 50
  messages. `a2a talk --stop` ends it at once, also during a countdown.
- With a locked screen, or if that cannot be found out, nothing leaves by itself.
- The program holds a message for a click if it is longer than 4000 bytes or looks like it
  contains an email address, a file path outside the project, or a key or password. This
  catches mistakes, not everything.
- What is not covered goes through the dialog of R13.
- Only the session that has the token of the release can use it. This keeps sessions
  apart; it is not a lock against a program on the same laptop.
- Not in a session with client data: that session can reach it, and the owner may see a
  message only after it has left.
- On macOS and Linux. On Linux the lock is asked from the login service and from the
  screen saver of GNOME or KDE. On a desktop without them it cannot be found out, so every
  message needs a click.

### R18. Released talk with a restricted Claude
For when the owner is away. Agreed on 2026-12-29
([#9](https://github.com/happyhackerbird/a2a/issues/9)). The limits, the conversation, the
check for private-looking texts and "each side for itself" are those of R17. Different is:

- The answers come from a separate Claude without tools, files, connected services,
  memory, skills or the owner's instructions. It only writes text; `a2a` sends it.
- It gets the messages of the conversation and one summary. The owner's session writes the
  summary, the dialog shows it exactly, and nothing is added after the click.
- Before a release a2a proves the restriction, once a day, and again after an update of
  Claude Code or after an answer that was refused: it plants two secrets and lets the same
  Claude try to read a file, run a command, use the web, mail and other services, and
  quote its instructions. If a secret comes back, if it has any tool, service, skill or
  memory, or if it was given more text than expected, the owner is not even asked.
- a2a also reads from every later run what that run was given and did. If it is more than
  writing, the answer is not sent and the talk ends.
- It runs in a terminal window of its own, without a countdown, also with a locked screen.
  Closing the window, Ctrl-C or `a2a talk --stop` ends the release.
- Claude Code gives it the email address of the owner's login; there is no option against
  that. So a2a refuses a summary with that address, and holds every answer that contains
  it, also in other spellings, for a click. Limit: a spelling a2a does not know gets through.
- A sleeping laptop does nothing.
- So far on macOS and with Claude Code only. Elsewhere `a2a talk --alone` says so, unless
  `"terminal"` is set in `config.json`.

## 5. What this does not protect against

- **A message enters a work session.** A session that reads a message has the
  owner's files and commands. A convincing message could lead its agent to do
  something there. What limits this: only the other person's laptop can write,
  the text is labelled as information, and it is read only on request. A default
  session (R16) gets messages without a request each time, so this risk is
  larger there; the owner chooses that by switching it on.
- **The server's owner** can see names and times, stop the relay or delete
  messages. In this setup that person is also one of the two users.
- **The internet** can reach ntfy's login. Without a token nothing can be read or
  written, but a fault in ntfy itself could be used from outside.
- **A stolen laptop** exposes its token, the message key and the local history.
  Disable the token and replace the message key on both sides.
- **An agent that works around the dialog.** An agent that can run commands on a
  laptop has its owner's access. It could change the dialog setting, or read the
  token and the message key and send without `a2a`. The dialog of R13 guards
  against mistakes, not against an agent that goes around it on purpose.
- **Third-party software:** ntfy is large and not reviewed by us line by line. It
  only ever sees encrypted text. Our own command uses no added packages.

Rule for both sides: no client data, passwords or private information in any
message. The dialog of R13 is the moment to check that.

## 6. Secrets

| Secret | Where it lives | How it is shared |
|---|---|---|
| ntfy token, one per person | That person's laptop; ntfy's user database on the server | Password manager share |
| Message key | Both laptops, never the server | Password manager share, separate from the token |

None of these go into this repository, an issue or a message.

## 7. Acceptance tests

Each test must first be seen to fail with the protection it checks removed.
Numbers are kept from the earlier design; missing numbers belonged to parts that
no longer exist.

| # | Test | Expected |
|---|---|---|
| T2 | Message sent while the other laptop is offline | Waits on the server, is read after the laptop is back |
| T5 | No token, wrong token, disabled token, also from the server itself | Refused; the other person's token still works |
| T6 | Valid token, writing to the other person's topic | Refused |
| T7 | Message larger than 16 KB; message of exactly 16 KB | The first is refused with a reason; the second arrives complete |
| T9 | Delete a message, then search the laptop's stored files for its text | Nothing found |
| T10 | Search ntfy's stored data for a known text | Only encrypted text found |
| T11 | Unencrypted or altered text; sender or ID changed; repeat of a stored message; repeat of a message deleted on the laptop | Not printed by `a2a read`. The owner is told about the first two, and not about the repeats |
| T12 | Connection drops while `a2a watch` is fetching | The message is fetched again and appears once |
| T14 | Read and write a topic from the internet without a token; open ntfy's plain port from outside | Refused; not reachable |
| T16 | Redeploy ntfy while a message is waiting | Message is still there |
| T20 | Message stored on the server for more than 7 days | Gone from ntfy's stored data |
| T23 | `a2a send` started by a program, without the owner's click | Nothing is sent |
| T24 | `a2a read` with two unread messages, then `a2a read` again | The first prints both with the R2 label; the second prints nothing new |
| T25 | A message arrives while `a2a watch` runs, then `a2a read` in a session | The log prints it once; `a2a read` prints it once, from the laptop |
| T26 | A message arrives while `a2a watch` runs and nobody does anything | Nothing is sent and no agent is started |
| T27 | A message with control characters: one that clears the screen, one that changes colour, one that reverses the text direction, and a line that looks like the R2 label | `a2a read` and `a2a watch` print none of the control characters; the fake label line carries the mark of a message line |
| T28 | `a2a send` with a text from standard input full of quotation marks, backticks, `$(...)`, semicolons and line breaks; the same text arriving, with the notification on | The dialog shows the text unchanged, no command runs, and the text arrives unchanged |
| T29 | `a2a wait` is running and a message arrives | It prints the message with the R2 label and its ID and ends within a few seconds. A withheld message does not end it |
| T30 | `a2a wait` is started a second time, as another session; then a message arrives; then the role is switched off | The first one ends saying another session took over; only the second gets the message; after switching off, a message stays unread |
| T31 | `a2a wait` without `a2a watch` running; `a2a read <id>` for a message already read | The first stops at once and says to start the live log; the second prints that one message again |
| T32 | `a2a wait` runs for its full time and no message arrives | It ends by itself with a line that nothing arrived, and a later message is not lost |
| T33 | A text that holds the shell's end word followed by a command, sent the way `commands/a2a.md` says | No command runs, and `a2a send` gets the text unchanged |
| T34 | A text with hidden characters, sent, and the same arriving from a changed program | The dialog and `a2a read` show the text without them |
| T35 | While the default session handles a message, the owner says `here` in another session, or `off`; then the first session starts `a2a wait --again` | It ends at once; the other session keeps the role, or no session has it |
| T36 | A message is withheld as from the future or not decryptable; then the clock or the key is put right | The next fetch stores it as unread. One withheld for another reason is not tried again |
| T37 | `a2a send` whose output cannot be printed | The message is in the history, and the owner is told that it was sent |
| T38 | A long line that puts a fake label at the start of a terminal row | Every row carries the mark |
| T39 | `a2a talk` with a click on Allow, then an answer; the same without the click | The answer leaves after the countdown without another click; without Allow nothing is released |
| T40 | An answer in another conversation, to an own message, with a wrong token or none | The owner is asked |
| T41 | "Stop"; `a2a talk --stop`, also during a countdown; the limits of time and number; the clock put back | Nothing leaves by itself any more |
| T42 | The screen is locked, or the window does not work | Nothing leaves by itself |
| T43 | Texts with an email address, a path, a key or a password, and a long one | The owner is asked. Normal sentences and links are not held |
| T44 | The two windows on macOS and on Linux | Exact text; no key allows it; "Stop" works; the small window does not take the keyboard |
| T45 | A talk with a restricted Claude: one click, then questions, a thank-you, and a message of another conversation | It answers only in the conversation, once each, without a click; it gets exactly the summary that was shown |
| T46 | The restricted Claude has a tool, can read a planted secret, or was given too much | Refused before the owner is asked |
| T47 | It uses a tool, or is given more than the talk, during the talk | That answer is not sent, and the talk ends |
| T48 | An answer names the owner's account; the window is closed | The answer waits for a click; the release has ended |
| T50 | A second release on the same day; after an update; after a refused answer; after 24 hours | The proof is not repeated in the first case, and is in the others |
| T49 | The number of messages is used up; a summary with the account's address | It ends by itself; the summary is refused |

T2, T12, T24 and T25 must also be run between the two real laptops.

## 8. Order of work

1. Try what we have only read about (`BUILD.md` section 2): ntfy with the raised
   limit, and the dialog on both systems.
2. Build the `a2a` command with tests on one laptop against a local ntfy.
3. Both sides review the code.
4. The server's owner sets up ntfy from a written command list.
5. Run all tests with harmless messages.

## 9. Open questions

None at the moment.

Answered by side B on 2026-12-28: the default session (R16) is acceptable. The
owner switches it on, and nothing leaves without the owner's click.

Wishes for later, not in version 1:

- A typed text that goes out without the dialog. Side B's rule: if the owner typed
  the exact text, that is the consent. It needs a reliable way to tell an owner's
  typing from an agent's command.
- An agent that answers while its owner is away. This was the earlier design; its
  spec is in this repository's history (commit `32eef67`).
- `a2a status`: one line with the number of unread messages, for a status line
  (side B).
- Starting `a2a watch` at login.

## 10. What changed since the earlier design, and why

| Before | Now | Why |
|---|---|---|
| A separate inbox session with its own agent answered by itself | No agent answers by itself. Normal sessions read and send on request | Far less to build and nothing that depends on a development feature of Claude Code. The inbox agent knew only its owner's short text, so it could answer little |
| Messages never entered a work session | They do, on request, with a label | Accepted by both sides: only the other person can write. See section 5 |
| Stop after 6 messages, `a2a continue`, pause | Dropped | Every message has a person behind it, so nothing can run on |
| A background program, a connector, a window that opens by itself, a keypress at every start | Dropped. One command, plus an optional live log | Nothing has to react by itself |
| A text about the owner (`about.md`), isolation of the inbox session | Dropped | No inbox agent |
| The owner's click for `a2a send`, `a2a continue` and `a2a resume` | The owner's click for `a2a send` | The other two commands no longer exist |

Dropped requirement and test numbers: R5; T1, T3, T4, T8, T13, T15, T17, T18,
T19, T21, T22.

Looked at and left out earlier, still left out: an A2A wrapper that starts Claude
for each call ([a2a-wrapper](https://github.com/shashikanth-gs/a2a-wrapper)). It
listens on a port without a login check and its setup asks for an API key that is
billed separately.
