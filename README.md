# Jarvis (cloud)

A cloud-only deployment of [OpenJarvis](https://github.com/open-jarvis/OpenJarvis), using **Claude** as its brain.

The official installer (`curl … install.sh | bash`) installs everything on your laptop: Python, Ollama, and a ~2 GB local model (`qwen3.5:2b`).
This repo installs nothing on your laptop. Jarvis runs on a cloud server, and you open it in a browser on your laptop or phone.

## What you need

1. An **Anthropic API key**: https://console.anthropic.com → API Keys (pay-as-you-go).
2. A free **Render** account: https://render.com (you can sign up with GitHub).

## Deploy (about 10 minutes, all in the browser)

1. Open https://dashboard.render.com/blueprint/new?repo=https://github.com/OShalaby99/Jarvis
   and connect your GitHub account if asked.
2. Render reads `render.yaml` from the repo's default branch, so make sure these files are on it.
3. When Render asks for `ANTHROPIC_API_KEY`, paste your Anthropic key.
4. Click **Apply**. The first build takes about 10–15 minutes. When it's done, the service shows **Live**.
5. In the Render dashboard, open the `jarvis` service → **Environment**, and copy the value of
   `OPENJARVIS_API_KEY`. This is your Jarvis password.
6. Open your service URL (for example `https://jarvis-xxxx.onrender.com`). Go to **Settings**, paste the
   password into the API key field, and start chatting.

## Using it from code / other apps

The server is OpenAI-compatible:

```bash
curl https://YOUR-SERVICE.onrender.com/v1/chat/completions \
  -H "Authorization: Bearer YOUR_OPENJARVIS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"claude-sonnet-5-5","messages":[{"role":"user","content":"Hello Jarvis"}]}'
```

## Changing the model

Edit `--model` in `render.yaml` (`dockerCommand`), for example:

- `claude-haiku-5-5`: cheapest and fastest
- `claude-sonnet-5-5`: default, a good balance
- `claude-opus-5-5`: smartest, and the most expensive

## Good to know

- **Free plan limits:** the service sleeps after about 15 minutes with no traffic, so the first request after that
  takes about a minute. Its disk is wiped on every restart or redeploy, so chat history, memory, and
  connected accounts don't persist. To keep them, upgrade the service to a paid instance and add a persistent disk
  mounted at `/home/openjarvis/.openjarvis`.
- **Version:** OpenJarvis is pinned to a specific upstream commit (`OPENJARVIS_REF` in the `Dockerfile`).
  To update, change that commit hash and redeploy.
- Laptop-only features from the desktop install (local voice, controlling your computer, local files) are not
  available on a cloud server.
