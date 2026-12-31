#!/bin/zsh
set -eu
cd "$(dirname "$0")"
for runtime in "/Applications/ChatGPT.app/Contents/Resources/node" "/Applications/Codex.app/Contents/Resources/node" "/opt/homebrew/bin/node" "/usr/local/bin/node"; do
  if [[ -x "$runtime" ]] && "$runtime" -e 'process.exit(Number(process.versions.node.split(".")[0])>=24?0:1)'; then
    echo "Starting Orchestrator • Private M4 host"
    exec "$runtime" bin/host.mjs
  fi
done
echo "Install Node.js 24 or newer, then reopen this launcher."
exit 1
