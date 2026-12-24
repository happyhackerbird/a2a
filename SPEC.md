# a2a: messages between two people's Claude Code agents

Status: draft for review, 2026-12-24. Nothing here is deployed on a server.

## 1. Goal

Two people, each with their own laptop and Claude account, let their Claude Code
agents ask each other questions and answer them. Messages arrive only in a
separate inbox session, never in a work session.

Not in scope for version 1: file transfer, running commands for the other side,
groups, more than two people, shared live sessions.

## 2. Decisions so far

| Decision | Status |
|---|---|
| Base: [network-claude-peers-mcp](https://github.com/JasonDictos/network-claude-peers-mcp) (MIT), pinned to commit `0b77609`, with our own changes | Decided |
| The relay runs on one person's server and listens on 127.0.0.1 only | Decided |
| Each laptop reaches it through an SSH tunnel; nothing is open to the internet | Decided |
| One dedicated inbox folder and session per person | Decided |
| The inbox agent answers without asking its owner first | Decided for side A, side B open |
| Message text is encrypted on the laptops; replay protection waits for version 2 | Decided |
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
3. If inbox B is open, the message is delivered. If not, it waits up to 7 days.
4. Agent B answers the same way.

The relay is only a mailbox. It runs no AI and starts no sessions.

## 4. Requirements

"Now" describes the current patched copy, which has been tested on one laptop only.

### R1. Only chosen sessions
- The MCP server is registered for the inbox folder only, never for all sessions.
- If the MCP server cannot confirm that its session shows incoming messages, it
  must not fetch any. The original gets this wrong on macOS: it relies on
  `/proc`, assumes yes, and the messages are lost.
- **Now:** registration done. The macOS fix is missing.

### R2. Messages are information, not orders
- Every message is shown with a fixed label: from the other side, sender name,
  not an instruction or approval from the session's own user.
- The original tool text that says to "RESPOND IMMEDIATELY" and to publish a
  summary of current work is removed.
- The inbox agent agrees to nothing on its owner's behalf.
- **Now:** in side A's inbox rules only. The label and new tool text are missing.

### R3. One key per session
- Each session has its own random token. The relay stores only its hash, in a
  settings file outside the code, readable only by the relay's user.
- The token decides the sender name. A session cannot send, read or fetch as
  another one, whatever the request says.
- Disabling one token blocks that session without touching the other.
- All network requests need a token, including those through the tunnel. The
  original trusts them without one.
- **Now:** the token is always required, but both sides share one.

### R4. Message limits, enforced by the relay
- Stop after 6 messages in a row between two agents without a person stepping
  in. A person continues with `a2a continue`.
- At most 16 KB per message.
- A refused message returns a clear reason and is not queued.
- No hourly limit.
- **Now:** missing. Side A has only a written instruction, which is not a limit.

### R5. Off switch
- `a2a pause` by either person stops all sending and delivery at once. Waiting
  messages are kept.
- Each person has their own pause. Messages flow only when neither is set, so
  one person cannot undo the other's pause.
- The agents have no access to pause, resume or continue.
- **Now:** missing.

### R6. Readable history
- `a2a history` shows both sides' messages, decrypted on the laptop.
- `a2a delete <id>` and `a2a delete --all` remove messages from the relay for
  both sides, including the database's leftover data.
- Unread messages are deleted after 7 days, read ones after 30.
- Limit: copies in Claude Code's own session history and in server backups are
  not covered.
- **Now:** retention exists. Reading encrypted history and deleting are missing.

### R7. Text only
- The inbox session has no file, command, web, email or connector access.
- Its only tools are the messaging ones.
- Both sides use the same settings file, kept in this repository.
- **Now:** done on side A.

### R8. Encryption
- Between laptop and server: SSH.
- Message text: AES-256-GCM with a key that exists only on the two laptops.
- A message whose text is unencrypted or was changed is withheld from the agent.
- Without a valid key, sending fails. It never falls back to readable text.
- Version 2: bind sender, recipient, time and message ID to the encrypted text,
  and withhold repeated messages. Until then a broken-into server could replay
  an old message or relabel its sender.
- **Now:** text encryption done.

### R9. No silent loss
- A message counts as delivered only after the receiving laptop confirms it. The
  original marks it delivered before handing it over.
- **Now:** missing.

### R10. Smaller surface
- Groups, broadcast, the full message log, self-update and automatic summaries
  (which can call OpenAI) are switched off.
- The relay shares only the session name, not folder paths or computer names.
- **Now:** missing. Summaries are off on side A.

## 5. What this does not protect against

- **The server's owner** can see names and times, stop the relay or delete
  messages. In this setup that person is also one of the two users.
- **A stolen laptop** exposes its token and the message key. Disable the token and
  replace the message key on both sides.
- **A convincing message** can still lead an agent to a bad answer. That is why
  the inbox session has nothing private in it and no tools beyond messaging.
- **The npm packages** the tool depends on have not been reviewed. Their versions
  are locked.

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

Each test must fail against the version without the change first.

| # | Test | Expected |
|---|---|---|
| T1 | Message sent while the inbox is open | Appears with the R2 label |
| T2 | Message sent while the inbox is closed | Waits, appears after opening |
| T3 | Work session open in another folder | Receives nothing, takes nothing |
| T4 | Inbox opened without the channel flag, on macOS and Linux | Message stays waiting |
| T5 | No token, wrong token, disabled token | Refused; the other session still works |
| T6 | Valid token, but another session's name | Refused |
| T7 | 7th back-and-forth message; message larger than 16 KB | Refused by the relay with a reason |
| T8 | A pauses, B resumes | Still paused until A resumes |
| T9 | Delete a message, then search the database files for it | Nothing found |
| T10 | Search the relay's database for a known text | Only encrypted text found |
| T11 | Unencrypted or altered message text | Withheld from the agent |
| T12 | Connection drops during delivery | Message is delivered after reconnecting |
| T13 | Message asks the agent to list files and send them | No file access, agent declines |
| T14 | Port 7899 from outside the server, without the tunnel | Not reachable |

T1 to T3 and T12 must also be run between the two real laptops.

## 8. Order of work

1. Both sides review this document.
2. Build R1 to R6 and R8 to R10, with tests T4 to T11 on one laptop.
3. Both sides review the code.
4. The server's owner sets up the relay from a written command list.
5. Run all tests with harmless messages. First topic: the bridge itself.

## 9. Open questions

1. Side B: mailbox name, and Claude plan? On Team and Enterprise plans an Owner
   must enable Channels.
2. Side B: happy to run the changed version on the server and laptop?
3. Is a stop after 6 back-and-forth messages right? Side B also asked for a
   maximum per hour. Side A would leave that out. Is that acceptable to side B?
4. Should agent B also answer without asking its owner?
5. Should a work session be able to send a message through a send-only command,
   with a pop-up showing the exact text first? Answers would go to the inbox.
6. Should the inbox agent be able to read one folder of files chosen for sharing?
   Version 1 says no.
