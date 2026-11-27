# Cloud-only OpenJarvis using hosted models (OpenRouter free models or Claude).
#
# Builds the upstream OpenJarvis server (https://github.com/open-jarvis/OpenJarvis)
# at a pinned commit, adds the Anthropic SDK, and runs it with the cloud engine.
# Nothing is installed on your laptop and no local model (Ollama/qwen) is pulled.

ARG OPENJARVIS_REPO=https://github.com/open-jarvis/OpenJarvis.git
ARG OPENJARVIS_REF=0cdafabb320a3b29219fc9be81d3285269f5436d

# Stage 0: fetch upstream source at the pinned commit
FROM alpine/git:2.47.2 AS source
ARG OPENJARVIS_REPO
ARG OPENJARVIS_REF
RUN git init /src && cd /src && \
    git remote add origin "$OPENJARVIS_REPO" && \
    git fetch --depth 1 origin "$OPENJARVIS_REF" && \
    git checkout FETCH_HEAD

# Stage 1: build the web UI
FROM node:22.23.0-slim AS frontend
WORKDIR /frontend
COPY --from=source /src/frontend/ .
RUN npm install --global "$(node -p 'require("./package.json").packageManager')" && \
    npm ci --ignore-scripts && \
    npm run build

# Stage 2: build the Python package (server + cloud inference extras)
FROM python:3.12.16-slim-bookworm AS builder
RUN apt-get update && \
    apt-get install -y --no-install-recommends build-essential ca-certificates curl && \
    rm -rf /var/lib/apt/lists/*
ENV PATH="/root/.cargo/bin:${PATH}"
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | \
        sh -s -- -y --profile minimal --default-toolchain none && \
    rustup toolchain install 1.89 --profile minimal && \
    rustup default 1.89

WORKDIR /app
COPY --from=source /src/pyproject.toml /src/uv.lock /src/README.md ./
# `inference-cloud` adds the anthropic SDK (upstream's image only ships OpenAI).
RUN pip install --no-cache-dir uv && \
    uv export --frozen --no-dev --extra server --extra inference-cloud --no-emit-project > requirements.txt && \
    uv pip install --system --no-deps -r requirements.txt && \
    uv pip install --system --no-deps "maturin>=1.12.6,<2"

COPY --from=source /src/src/ src/
COPY --from=source /src/rust/ rust/
COPY --from=source /src/scripts/install scripts/install
COPY --from=source /src/deploy/windows deploy/windows
COPY --from=source /src/configs/openjarvis/examples configs/openjarvis/examples
COPY --from=frontend /src/openjarvis/server/static src/openjarvis/server/static/

RUN uv pip install --system --no-deps . && \
    maturin build --release \
        --manifest-path rust/crates/openjarvis-python/Cargo.toml \
        --interpreter python3 \
        --out /tmp/openjarvis-rust-wheel && \
    uv pip install --system --no-deps /tmp/openjarvis-rust-wheel/*.whl && \
    python3 -c "import openjarvis_rust, anthropic; print('deps ok')" && \
    python3 -m pip uninstall -y maturin && \
    rm -rf /tmp/openjarvis-rust-wheel rust

# Stage 3: runtime
FROM python:3.12.16-slim-bookworm
COPY --from=builder /usr/local /usr/local
COPY --from=builder /app /app
WORKDIR /app
# UID 1000 is what Hugging Face Spaces runs containers as.
RUN groupadd --system --gid 1000 openjarvis && \
    useradd --system --uid 1000 --gid openjarvis \
        --create-home --home-dir /home/openjarvis openjarvis
ENV HOME=/home/openjarvis \
    OPENJARVIS_HOME=/home/openjarvis/.openjarvis \
    PORT=10000
USER openjarvis
EXPOSE 10000

ENTRYPOINT ["jarvis"]
CMD ["serve", "--host", "0.0.0.0", "--port", "10000", "--engine", "cloud", "--model", "openrouter/openrouter/free"]
