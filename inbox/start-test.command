#!/bin/zsh
# Opens the inbox session in this terminal with one invented test message.
# Loads only the messaging tools and rules.md: no global instructions, memory,
# hooks, plugins, skills, connectors or built-in tools.
set -eu
here=${0:A:h}
folder=${A2A_FOLDER:-$HOME/.a2a/inbox}
mkdir -p "$folder"
export A2A_TEST_LOG=${A2A_TEST_LOG:-$folder:h/test.log}
export CLAUDE_CODE_DISABLE_CLAUDE_MDS=1 CLAUDE_CODE_DISABLE_AUTO_MEMORY=1
unset CLAUDECODE CLAUDE_CODE_ENTRYPOINT
node=$(whence -p node) || { echo "Node.js is missing."; exit 1; }
cd "$folder"
exec "$(whence -p claude)" \
  --restricted --setting-sources "" --strict-mcp-config --disable-slash-commands --no-chrome --permission-mode manual \
  --tools "" --allowedTools mcp__a2a__confirm mcp__a2a__reply \
  --mcp-config "{\"mcpServers\":{\"a2a\":{\"command\":\"$node\",\"args\":[\"$here/test-channel.mjs\"]}}}" \
  --append-system-prompt-file "$here/rules.md" \
  --dangerously-load-development-channels server:a2a
