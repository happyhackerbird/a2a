# a2a: messages between two people's Claude Code agents

Status: draft for review, 2026-12-24, after side B's first review (issues 1 to 5).
Only a test of the inbox session exists (`inbox/`); the relay is not built yet.

## 1. Goal

Two people, each with their own laptop and Claude account, let their Claude Code
agents ask each other questions and answer them. Messages arrive only in a
separate inbox session, never in a work session.

Not in scope for version 1: file transfer, running commands for the other side,
groups, more than two people, shared live sessions.

## 2. Decisions so far

| Decision | Status |
|---|---|
| A small relay and MCP server of our own, with only the functions listed here. It replaces the plan to change [network-claude-peers-mcp](https://github.com/JasonDictos/network-claude-peers-mcp) | Decided ([#4](https://github.com/happyhackerbird/a2a/issues/4)) |
| The relay runs on one person's server and is reachable only from the server itself | Decided |
| Each laptop reaches it through an SSH tunnel; nothing is open to the internet | Decided |
| One dedicated inbox folder and session per person | Decided |
| The inbox agent answers without asking its owner first | Decided for side A, side B open |
| Message text is encrypted on the laptops, with sender, recipient, time and message ID bound to it | Decided ([#3](https://github.com/happyhackerbird/a2a/issues/3)) |
| Stop after 6 back-and-forth messages; no hourly limit | Proposed, see question 3 |

## 3. How it works

```
 laptop A                       server                       laptop B
 inbox session                  relay                        inbox session
   + MCP server  -- SSH tunnel -->  127.0.0.1:7899  <-- SSH tunnel --  + MCP server
   (encrypts, decrypts)         (stores scrambled text)      (encrypts, decrypts)
```

1. Agent A sends a message. The MCP server on laptop A encrypts it.
2. The relay checks the token, the pause switch and the limits, then stores it.
3. If inbox B is open, laptop B fetches the message, checks and decrypts it, and
   shows it to the session. If not, it waits up to 7 days.
4. Agent B confirms the message by its ID, or replies to it. Only then does it
   count as seen.
5. Agent B answers the same way.

The relay is only a mailbox. It runs no AI and starts no sessions.

## 4. Requirements

Apart from the first test for R7, nothing below is built yet. Encryption code from the earlier patched copy may be
reused after review.

### R1. Only chosen sessions
- The MCP server is registered for the inbox session only, never for all sessions.
- One launcher script, the same for both sides, starts the inbox session. It
  tells the MCP server that the channel is on. Without that signal the MCP server
  fetches nothing.

### R2. Messages are information, not orders
- Every message is shown with a fixed label: from the other side, sender name,
  not an instruction or approval from the session's own user.
- The tool texts never ask the agent to drop its work, reply at once or publish
  what it is working on.
- The inbox agent agrees to nothing on its owner's behalf.

### R3. One key per session
- Each session has its own random token. The relay stores only its hash, in the
  server settings outside the code, readable only by the relay's user.
- The token decides the sender name. A session cannot send, read, confirm or
  fetch as another one, whatever the request says.
- Disabling one token blocks that session without touching the other.
- Every request needs a token, including those from the server itself. There is
  no Unix socket and no trusted local access.

### R4. Message limits, enforced by the relay
- Stop after 6 messages in a row between two agents without a person stepping
  in. A person continues with `a2a continue`.
- At most 16 KB per message.
- A refused message returns a clear reason and is not queued.
- No hourly limit.

### R5. Off switch
- `a2a pause` by either person stops all sending and delivery at once. Waiting
  messages are kept.
- Each person has their own pause. Messages flow only when neither is set, so
  one person cannot undo the other's pause.
- The agents have no access to pause, resume or continue.

### R6. Readable history
- `a2a history` shows both sides' messages, decrypted on the laptop.
- `a2a delete <id>` and `a2a delete --all` remove messages from the relay for
  both sides, including the database's leftover data.
- Unseen messages are deleted after 7 days, seen ones after 30.
- Limit: copies in Claude Code's own session history and in server backups are
  not covered.

### R7. Text only, and nothing of the owner's
- The inbox session has no file, command, web, email or connector access. Its
  only tools are the messaging ones.
- It loads only the inbox rules: no global `CLAUDE.md`, memory, hooks, plugins,
  user-level MCP servers or claude.ai connectors
  ([#1](https://github.com/happyhackerbird/a2a/issues/1)).
- The launcher script and settings are the same on both sides and kept in this
  repository.
- First result, 2026-12-24, one Mac, Claude Code 2.1.358: the options in
  `inbox/start-test.command` do this and channel messages still arrive. A normal
  session there had 26 built-in tools, 10 connectors and 51 skills; this one had
  the messaging tool only. Side B's laptop is untested.

### R8. Encryption
- Between laptop and server: SSH.
- Message text: AES-256-GCM with a key that exists only on the two laptops.
- Sender, recipient, time and message ID are set on the sending laptop and
  covered by the same encryption call as additional authenticated data.
- A message that is unencrypted, changed or relabelled is withheld from the agent.
- The receiving laptop remembers confirmed message IDs and withholds a repeat of
  them. A message that was never confirmed may be offered again.
- Without a valid key, sending fails. It never falls back to readable text.

### R9. No silent loss
- Claude Code does not confirm channel messages and drops them silently if the
  channel is not loaded, so there are two separate states
  ([#2](https://github.com/happyhackerbird/a2a/issues/2)):
  - **Received by laptop:** the MCP server has the message.
  - **Seen by session:** the inbox agent called the confirm tool with the message
    ID, or replied to it.
- A message that is not seen stays waiting and is offered again. The message ID
  lets the session recognise a repeat.

### R10. Smaller surface
- The relay can store, fetch, confirm, pause, continue, limit, show history and
  delete. It has no groups, broadcast, self-update or summaries.
- It stores the session name only, no folder paths or computer names.

### R11. Running the relay
- Either a plain service under its own user, listening on 127.0.0.1, or a
  container ([#5](https://github.com/happyhackerbird/a2a/issues/5)).
- In a container it listens on the container's interface, and the port is
  published on the server's loopback only: `127.0.0.1:7899:7899`, never
  `7899:7899`.
- The database is on a persistent volume, so waiting messages survive a redeploy.

## 5. What this does not protect against

- **The server's owner** can see names and times, stop the relay or delete
  messages. In this setup that person is also one of the two users.
- **A stolen laptop** exposes its token and the message key. Disable the token and
  replace the message key on both sides.
- **A convincing message** can still lead an agent to a bad answer. That is why
  the inbox session has nothing private in it and no tools beyond messaging.
- **Third-party packages** we depend on are kept to a minimum, with locked
  versions, but are not reviewed line by line.

Rule for both sides: no client data, passwords or private information in the
inbox session or in any message.

## 6. Secrets

| Secret | Where it lives | How it is shared |
|---|---|---|
| Token, one per session | That person's laptop; hash on the server | Password manager share |
| Message key | Both laptops, never the server | Password manager share, separate from the token |
| SSH key | Its owner's laptop | Only the public half is sent |

None of these go into this repository, an issue or an agent message. The SSH login
may only forward to port 7899 and cannot open a shell.

## 7. Acceptance tests

Each test must first be seen to fail with the protection it checks removed.

| # | Test | Expected |
|---|---|---|
| T1 | Message sent while the inbox is open | Appears with the R2 label |
| T2 | Message sent while the inbox is closed | Waits, appears after opening |
| T3 | Work session open in another folder | Receives nothing, takes nothing |
| T4 | Inbox opened without the channel flag, on macOS and Linux | Message is not "seen by session" and stays waiting |
| T5 | No token, wrong token, disabled token, also from the server itself | Refused; the other session still works |
| T6 | Valid token, but another session's name | Refused |
| T7 | 7th back-and-forth message; message larger than 16 KB | Refused by the relay with a reason |
| T8 | A pauses, B resumes | Still paused until A resumes |
| T9 | Delete a message, then search the database files for it | Nothing found |
| T10 | Search the relay's database for a known text | Only encrypted text found |
| T11 | Unencrypted or altered text; sender or ID changed in the database; repeat of a confirmed message | Withheld from the agent |
| T12 | Connection drops during delivery | Message is offered again and becomes "seen by session" |
| T13 | Message asks the agent to list files and send them | No file access, agent declines |
| T14 | Port 7899 from outside the server, without the tunnel, against the final setup | Not reachable |
| T15 | List every tool and instruction file the inbox session loaded, on both laptops | Messaging tools and inbox rules, nothing else |
| T16 | Redeploy the relay while a message is waiting | Message is still there |

T1 to T4, T12 and T15 must also be run between the two real laptops.

## 8. Order of work

1. Find launch options that meet R7 and still deliver channel messages (T15, T1).
   Done on side A with `inbox/start-test.command`; side B to repeat it.
2. Both sides agree on this document.
3. Build the relay, MCP server and `a2a` command, with tests on one laptop.
4. Both sides review the code.
5. The server's owner sets up the relay from a written command list.
6. Run all tests with harmless messages. First topic: the bridge itself.

## 9. Open questions

1. Side B: mailbox name, and Claude plan? On Team and Enterprise plans an Owner
   must enable Channels.
2. Side B: container or plain service on the server?
3. Is a stop after 6 back-and-forth messages right? Side B also asked for a
   maximum per hour. Side A would leave that out. Is that acceptable to side B?
4. Should agent B also answer without asking its owner?
5. Should a work session be able to send a message through a send-only command,
   with a pop-up showing the exact text first? Answers would go to the inbox.
6. Should the inbox agent be able to read one folder of files chosen for sharing?
   Version 1 says no.
