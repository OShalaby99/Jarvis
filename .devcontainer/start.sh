#!/usr/bin/env bash
# Starts the Jarvis server in the background (runs every time the Codespace starts).
set -uo pipefail

VENV="$HOME/.jarvis-venv"
LOG="$HOME/jarvis.log"
MODEL="${JARVIS_MODEL:-openrouter/openrouter/free}"
PORT=10000

if [ ! -x "$VENV/bin/jarvis" ]; then
  echo "Jarvis is not installed yet (setup still running?)."; exit 0
fi
if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "Jarvis is already running on port $PORT."; exit 0
fi
if [ -z "${OPENROUTER_API_KEY:-}" ] && [ -z "${ANTHROPIC_API_KEY:-}" ]; then
  echo "WARNING: OPENROUTER_API_KEY is not set. Add it at https://github.com/settings/codespaces"
  echo "         (allow this repository), then restart the Codespace."
fi

# Bound to localhost: only you can reach it, through GitHub's private port forwarding.
nohup "$VENV/bin/jarvis" serve --host 127.0.0.1 --port "$PORT" \
  --engine cloud --model "$MODEL" > "$LOG" 2>&1 &

for _ in $(seq 1 60); do
  if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    echo "Jarvis is running. Open the Ports tab -> 'Jarvis' (port $PORT)."; exit 0
  fi
  sleep 1
done
echo "Jarvis did not start; see $LOG"
