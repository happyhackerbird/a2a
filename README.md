# a2a

Two people exchange short messages from inside their normal agent sessions, the
way they would use email. A session reads what arrived, or sends something, when
its owner says so. Nothing answers by itself. Only the two laptops can read the
messages.

The name is only a name: a2a does not use the A2A protocol.

**Status:** built, reviewed by side B, and in use between two laptops for harmless
test messages. The tests that `SPEC.md` asks for between the two real laptops and from
the internet are not recorded yet.

- [`SPEC.md`](SPEC.md): what the system must do, and the acceptance tests.
- [`BUILD.md`](BUILD.md): how we plan to build it.

## The parts

![Laptop A and laptop B on the two sides, the ntfy relay on a server in the middle. On each laptop, agent sessions use the a2a command to read and send, and the owner reads along in the live log.](docs/overview.svg)

Both laptops are built the same.

| Part | What it does |
|---|---|
| **Relay (ntfy)** | A ready-made message server, used unchanged as a mailbox. It keeps encrypted messages for up to 7 days and runs no AI |
| **`a2a send`** | Sends a message. A dialog first shows the owner the exact text; only their click lets it through |
| **`a2a read`** | Prints the unread messages, each labelled as coming from the other side |
| **`a2a watch`** | A live log in a terminal tab. It prints every message as it arrives or leaves and can show a notification. It hands nothing to an agent |
| **Agent sessions** | Any agent that can run a command. For Claude Code a short command, `/a2a`, tells the session how to use `read` and `send` |
| **`/a2a here`** | Makes one session the default: messages reach it by themselves until `/a2a off`. Underneath, the session runs `a2a wait`, which listens on the laptop and wakes the session when a message arrives |
| **`/a2a talk`**, **`/a2a alone`** | Let answers in one conversation leave without a click each, for a limited time: from your session, or from a restricted Claude while you are away. The second one is macOS only so far |
| **Also** | `a2a history`, `a2a delete`, `a2a keygen` |

Every chart below reads the same way: one laptop on each side, the relay in the
middle. Whatever crosses the relay is encrypted.

## Sending a message

```mermaid
sequenceDiagram
  autonumber
  box rgb(238,243,251) Your laptop
    actor You
    participant S as Your agent session
    participant C as a2a command
  end
  box rgb(255,248,230) Server
    participant N as ntfy relay
  end
  box rgb(238,243,251) Their laptop
    participant TW as a2a watch
  end
  You->>S: ask it to send something
  S->>C: a2a send "text"
  C->>You: dialog shows the exact text
  You->>C: click
  C->>N: encrypted
  N->>TW: encrypted
  Note over TW: prints it, stores it
```

The dialog comes for every message, also when you typed the text yourself. The
program cannot tell whether you or an agent started the command.

## Reading a message

```mermaid
sequenceDiagram
  autonumber
  box rgb(238,243,251) Their laptop
    participant TC as a2a command
  end
  box rgb(255,248,230) Server
    participant N as ntfy relay
  end
  box rgb(238,243,251) Your laptop
    participant W as a2a watch
    participant C as a2a command
    participant S as Your agent session
    actor You
  end
  TC->>N: encrypted
  N->>W: encrypted
  Note over W: prints it, stores it
  W->>You: you see it in the log
  You->>S: ask what arrived
  S->>C: a2a read
  C->>S: the message, labelled "from the other side"
  S->>You: tells you, does nothing else by itself
```

Without `a2a watch` running, `a2a read` fetches from the relay itself.

## A default session

Type `/a2a here` in any session, also one that has been open for hours. From then
on a message is handed to that session the moment it arrives, labelled as coming
from the other side. `/a2a here` in another session moves the role there, and
`/a2a off` ends it. Only one session is the default at a time, and it needs
`a2a watch` running.

The default session can receive by itself, but it cannot answer by itself: every
message that leaves still shows you its text first.

Do not switch it on in a session that works unattended or has client data open.
Text from the other side then arrives there by itself, and "do nothing else
because of it" is an instruction to the agent, not a lock.

## A released talk

Say `/a2a talk` and a topic, and click "Allow" once. For 30 minutes your session then
answers in that one conversation without a click for each message. Every answer is shown
for 20 seconds in a small window in the corner; "Stop" there, or `/a2a stop`, ends it at
once. If the screen is locked, or a text is long or looks like it contains an address, a
path or a key, you are asked as usual.

While you are away, `/a2a alone` and a topic let a separate Claude answer instead, also
with a locked screen. It has no tools and knows only the conversation and a short summary,
which you see before you click. It runs in a window of its own; closing that ends it.

In `/a2a talk` the session can reach your files, so a mistake could send something private before you
notice. Do not use it in a session with client data. The rules are in
[`SPEC.md`](SPEC.md), R17 and R18.

## What always applies

- **Nothing answers by itself.** No part of a2a starts an agent or sends a message
  without a command from the owner's side. In a talk that the owner released, their
  session or a restricted Claude answers until it ends.
- **Encryption:** the text is encrypted on the sending laptop and decrypted on the
  receiving one. The server stores only scrambled text.
- **Label:** every message is shown as coming from the other side. It is never an
  instruction from the session's own user, whatever it says.
- **Only two people:** each person can write only to their own topic, so nobody
  else can send, and nobody can send under the other's name.
- **Withheld:** a message that is not encrypted or was changed is never printed as a
  message. The owner is told. A repeat is skipped quietly.
- **Text is only text:** control characters are removed on arrival, so a message
  cannot clear the screen or imitate the label. The text is handed to the dialog
  as data, so nothing in it can start a command.

**Rule for both sides:** no client data, passwords or private information in any
message. The dialog before sending is the moment to check that.

## What it does not protect against

- A session that reads a message has its owner's files and commands. A convincing
  message could lead its agent to do something there. What limits this: only the
  other person can write, the text is labelled, and it is read only on request.
- The server's owner can see names and times, and can stop the server.
- A stolen laptop exposes its token, the message key and the local history.

The full list is in [`SPEC.md`](SPEC.md), section 5.

## Set up a laptop

You need Node.js 24 or later. On Linux the dialog needs `gjs`, which comes with
GNOME, a released talk also GTK 3 and Xwayland, and notifications need `notify-send`. The server is set up first, by its
owner: [`server/SETUP.md`](server/SETUP.md).

1. Get this repository and put `bin/a2a` on your path, for example with
   `ln -s "$PWD/bin/a2a" ~/.local/bin/a2a`.
2. Write `~/.a2a/config.json`. Names have letters, digits, `_` and `-`. Your
   `selfTopic` is the other side's `peerTopic`, and the other way round.

   ```json
   {
     "server": "https://ntfy.example.com",
     "self": "my-name",
     "peer": "their-name",
     "selfTopic": "the-topic-i-write-to",
     "peerTopic": "the-topic-i-read"
   }
   ```

3. Put your ntfy token into `~/.a2a/token`.
4. One of you runs `a2a keygen`. The other puts the same key into `~/.a2a/key`. It
   goes through the password manager, never through a message.
5. Run `chmod 600 ~/.a2a/token ~/.a2a/key`.
6. For Claude Code: copy `commands/a2a.md` into the `commands` folder of your Claude
   Code settings, usually `~/.claude/commands/`.
7. Start `a2a watch` in a terminal tab.

`a2a help` lists all commands. `scripts/check.sh` runs the tests.

## Planned for later

- A typed text that goes out without the dialog.
- `a2a status` for a status line, and starting `a2a watch` at login.

## License

None yet. Until one is added, the usual copyright rules apply.
