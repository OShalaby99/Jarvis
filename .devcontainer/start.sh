#!/usr/bin/env bash
# Starts Jarvis in the background (runs every time the Codespace starts).
#
#   bash .devcontainer/start.sh             start (no-op if already running)
#   bash .devcontainer/start.sh --restart   stop and start again (after adding keys)
#
# Brain: tries each model in order and falls back to the next if one fails.
# Models are included only when their key is set (as Codespaces secrets):
#   ANTHROPIC_API_KEY  -> Claude      ($JARVIS_CLAUDE_MODEL,  default claude-sonnet-5-5)
#   OPENAI_API_KEY     -> ChatGPT     ($JARVIS_OPENAI_MODEL,  default gpt-5-mini)
#   OPENROUTER_API_KEY -> free models ($JARVIS_FREE_MODEL,    default: fastest free models measured,
#                                      then OpenRouter's auto-pick as the last resort)
# Set JARVIS_MODELS="model1,model2,..." to choose the chain yourself.
set -uo pipefail

VENV="$HOME/.jarvis-venv"
LOG="$HOME/jarvis.log"
PORT=10000
HUD_PORT=8000
HERE="$(cd "$(dirname "$0")" && pwd)"

if [ ! -x "$VENV/bin/jarvis" ]; then
  echo "Jarvis is not installed yet (setup still running?)."; exit 0
fi

if [ "${1:-}" = "--restart" ]; then
  pkill -f "jarvis serve" 2>/dev/null; pkill -f "hud/server.py" 2>/dev/null; sleep 2
fi

# ---- build the model chain ----
# Fastest free models in testing (about 1.5-4 s per answer); free models come and go,
# so OpenRouter's auto-pick stays at the end as a safety net.
FREE_DEFAULT="openrouter/baidu/ernie-5.5-flash-preview:free,openrouter/particle-ai/particle-1:free,openrouter/openrouter/free"
CHAIN="${JARVIS_MODELS:-${JARVIS_MODEL:-}}"
if [ -z "$CHAIN" ]; then
  [ -n "${ANTHROPIC_API_KEY:-}" ]  && CHAIN="$CHAIN,${JARVIS_CLAUDE_MODEL:-claude-sonnet-5-5}"
  [ -n "${OPENAI_API_KEY:-}" ]     && CHAIN="$CHAIN,${JARVIS_OPENAI_MODEL:-gpt-5-mini}"
  [ -n "${OPENROUTER_API_KEY:-}" ] && CHAIN="$CHAIN,${JARVIS_FREE_MODEL:-$FREE_DEFAULT}"
  CHAIN="${CHAIN#,}"
fi
if [ -z "$CHAIN" ]; then
  echo "WARNING: no AI key found. Add OPENROUTER_API_KEY (free), ANTHROPIC_API_KEY (Claude) or"
  echo "         OPENAI_API_KEY (ChatGPT) at https://github.com/settings/codespaces, allow this"
  echo "         repository, then restart the Codespace."
  CHAIN="openrouter/openrouter/free"
fi
MODEL="${CHAIN%%,*}"

# The Iron Man-style HUD (port 8000) relays to the Jarvis core and handles fallback.
start_hud() {
  if ! curl -sf "http://127.0.0.1:$HUD_PORT/api/config" >/dev/null 2>&1; then
    JARVIS_MODELS="$CHAIN" HUD_PORT="$HUD_PORT" \
      nohup "$VENV/bin/python" "$HERE/../hud/server.py" > "$HOME/jarvis-hud.log" 2>&1 < /dev/null &
    sleep 1
  fi
  echo "Jarvis brain, in order: ${CHAIN//,/ -> }"
  echo "Jarvis is running. Open the Ports tab -> 'Jarvis HUD' (port $HUD_PORT)."
}

if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "Jarvis core is already running on port $PORT (use --restart to reload keys)."
  start_hud; exit 0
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
