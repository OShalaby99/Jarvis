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
HUD_PORT=8000
HERE="$(cd "$(dirname "$0")" && pwd)"

# The Iron Man-style HUD (port 8000) relays to the Jarvis server.
start_hud() {
  if ! curl -sf "http://127.0.0.1:$HUD_PORT/api/config" >/dev/null 2>&1; then
    JARVIS_MODEL="$MODEL" HUD_PORT="$HUD_PORT" \
      nohup python3 "$HERE/../hud/server.py" > "$HOME/jarvis-hud.log" 2>&1 < /dev/null &
    sleep 1
  fi
  echo "Jarvis is running. Open the Ports tab -> 'Jarvis HUD' (port $HUD_PORT)."
}

if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "Jarvis core is already running on port $PORT."; start_hud; exit 0
fi
if [ -z "${OPENROUTER_API_KEY:-}" ] && [ -z "${ANTHROPIC_API_KEY:-}" ]; then
  echo "WARNING: OPENROUTER_API_KEY is not set. Add it at https://github.com/settings/codespaces"
  echo "         (allow this repository), then restart the Codespace."
fi

# Bound to localhost: only you can reach it, through GitHub's private port forwarding.
nohup "$VENV/bin/jarvis" serve --host 127.0.0.1 --port "$PORT" \
  --engine cloud --model "$MODEL" > "$LOG" 2>&1 < /dev/null &

started=0
for _ in $(seq 1 60); do
  if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then started=1; break; fi
  sleep 1
done
[ "$started" = 1 ] || echo "Jarvis did not start; see $LOG"
start_hud
