#!/usr/bin/env bash
# One-time install of OpenJarvis inside the Codespace (runs when it's created).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"

REPO=https://github.com/open-jarvis/OpenJarvis.git
REF=0cdafabb320a3b29219fc9be81d3285269f5436d   # pinned upstream commit
SRC="$HOME/openjarvis-src"
VENV="$HOME/.jarvis-venv"

echo "==> Fetching OpenJarvis ($REF)"
rm -rf "$SRC"
git init -q "$SRC"
git -C "$SRC" remote add origin "$REPO"
git -C "$SRC" fetch -q --depth 1 origin "$REF"
git -C "$SRC" checkout -q FETCH_HEAD

echo "==> Building the web UI"
NPM="npx -y npm@$(node -p "require('$SRC/frontend/package.json').packageManager.split('@')[1]")"
(cd "$SRC/frontend" && $NPM ci --ignore-scripts --no-audit --no-fund && $NPM run build)

echo "==> Installing Python packages (server + cloud models)"
python3 -m venv "$VENV"
"$VENV/bin/pip" install -q --upgrade pip uv
cd "$SRC"
"$VENV/bin/uv" export --frozen --no-dev --extra server --extra inference-cloud --no-emit-project > /tmp/jarvis-req.txt
"$VENV/bin/uv" pip install -q --python "$VENV/bin/python" --no-deps -r /tmp/jarvis-req.txt "maturin>=1.12.6,<2"
"$VENV/bin/uv" pip install -q --python "$VENV/bin/python" --no-deps .

echo "==> Building the Rust extension"
"$VENV/bin/maturin" build --release -q \
  --manifest-path rust/crates/openjarvis-python/Cargo.toml \
  --interpreter "$VENV/bin/python" --out /tmp/jarvis-rust-wheel
"$VENV/bin/uv" pip install -q --python "$VENV/bin/python" --no-deps /tmp/jarvis-rust-wheel/*.whl
rm -rf /tmp/jarvis-rust-wheel /tmp/jarvis-req.txt

"$VENV/bin/python" -c "import openjarvis_rust, anthropic; print('==> Jarvis installed')"
bash "$HERE/setup-voice.sh" || echo "(Voice install failed; Jarvis will use the browser's voice.)"
bash "$HERE/start.sh"
