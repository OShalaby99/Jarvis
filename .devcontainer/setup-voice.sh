#!/usr/bin/env bash
# Installs the free Kokoro British voice for the HUD (~350 MB, runs on the Codespace CPU).
set -euo pipefail
VENV="$HOME/.jarvis-venv"
DIR="$HOME/.jarvis-tts"
BASE=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0

echo "==> Installing the Jarvis voice (Kokoro)"
"$VENV/bin/uv" pip install -q --python "$VENV/bin/python" "kokoro-onnx==0.6.1" soundfile
mkdir -p "$DIR"
for f in kokoro-v1.0.onnx voices-v1.0.bin; do
  if [ ! -s "$DIR/$f" ]; then
    curl -fsSL -o "$DIR/$f.part" "$BASE/$f" && mv -f "$DIR/$f.part" "$DIR/$f"
  fi
done
[ -s "$DIR/kokoro-v1.0.onnx" ] && [ -s "$DIR/voices-v1.0.bin" ] || { echo "Voice download failed"; exit 1; }
"$VENV/bin/python" -c "import kokoro_onnx, soundfile; print('==> Voice installed')"
