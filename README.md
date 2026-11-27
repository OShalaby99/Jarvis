# Jarvis (cloud)

A cloud-only deployment of [OpenJarvis](https://github.com/open-jarvis/OpenJarvis). By default it uses **free models from OpenRouter**, and it can switch to **Claude** later.

The official installer (`curl … install.sh | bash`) installs everything on your laptop: Python, Ollama, and a ~2 GB local model (`qwen3.5:2b`).
This repo installs nothing on your laptop. Jarvis runs on a cloud server, and you open it in a browser on your laptop or phone.

## What you need

1. A free **OpenRouter API key**: https://openrouter.ai/keys (no card needed).
2. A free **Hugging Face** account: https://huggingface.co/join (no card needed).

## Deploy on Hugging Face Spaces (free, all in the browser)

1. Go to https://huggingface.co/new-space.
   - Space name: `jarvis`
   - SDK: **Docker** → **Blank**
   - Hardware: **CPU basic (free)**
   - Visibility: **Private** (only you can open it while logged in)

   Click **Create Space**.
2. In the new Space, open **Settings → Variables and secrets** and add two **secrets**:
   - `OPENROUTER_API_KEY`: your OpenRouter key
   - `OPENJARVIS_API_KEY`: a long password you make up. This is your Jarvis password.
3. Open the **Files** tab → **Add file → Upload files**, and upload these two files from this repo:
   - [`Dockerfile`](Dockerfile)
   - [`huggingface-space/README.md`](huggingface-space/README.md). Upload it as `README.md`, replacing the
     Space's default one. Its header tells Hugging Face to use port 10000.

   Commit. The build starts automatically and takes about 10–20 minutes (watch the **Logs** button).
4. When the Space shows **Running**, open it. Go to **Settings**, paste your `OPENJARVIS_API_KEY` password
   into the API key field, and chat.

Free Spaces go to sleep after a long period with no visits and wake up when you open them again.
Their disk is wiped on restart, so chat history doesn't persist.

## Alternative: deploy on Render

Render's free plan may ask for a credit card.

1. Open https://dashboard.render.com/blueprint/new?repo=https://github.com/OShalaby99/Jarvis
   and connect your GitHub account if asked.
2. Render reads `render.yaml` from the repo's default branch, so make sure these files are on it.
3. When Render asks for `OPENROUTER_API_KEY`, paste your OpenRouter key.
4. Click **Apply**. The first build takes about 10–15 minutes. When it's done, the service shows **Live**.
5. In the Render dashboard, open the `jarvis` service → **Environment**, and copy the value of
   `OPENJARVIS_API_KEY`. This is your Jarvis password.
6. Open your service URL (for example `https://jarvis-xxxx.onrender.com`). Go to **Settings**, paste the
   password into the API key field, and start chatting.

## Using it from code / other apps

(For API access from other apps, a Hugging Face Space must be **Public**: a private Space blocks requests that aren't from your logged-in browser. Your `OPENJARVIS_API_KEY` password still protects it either way.)

The server is OpenAI-compatible:

```bash
curl https://YOUR-SERVICE.onrender.com/v1/chat/completions \
  -H "Authorization: Bearer YOUR_OPENJARVIS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"openrouter/openrouter/free","messages":[{"role":"user","content":"Hello Jarvis"}]}'
```

## Changing the model

The default model is `openrouter/openrouter/free`. It automatically picks a free model on OpenRouter.
Free accounts get about 20 messages per minute and 50 per day (1,000 per day after buying $10 of OpenRouter credit).
Some free models may log prompts, so don't send anything sensitive.

To change the model, edit `--model` in `render.yaml` (`dockerCommand`):

- Any OpenRouter model: `openrouter/<model-id>`, for example `openrouter/anthropic/claude-sonnet-4.5` (paid).
- Claude directly (paid, needs an Anthropic key from https://console.anthropic.com): in Render's Environment tab,
  add `ANTHROPIC_API_KEY`, then set `--model` to `claude-haiku-5-5` (cheapest), `claude-sonnet-5-5`
  (balanced) or `claude-opus-5-5` (smartest).

## Good to know

- **Free plan limits:** the service sleeps after about 15 minutes with no traffic, so the first request after that
  takes about a minute. Its disk is wiped on every restart or redeploy, so chat history, memory, and
  connected accounts don't persist. To keep them, upgrade the service to a paid instance and add a persistent disk
  mounted at `/home/openjarvis/.openjarvis`.
- **Version:** OpenJarvis is pinned to a specific upstream commit (`OPENJARVIS_REF` in the `Dockerfile`).
  To update, change that commit hash and redeploy.
- Laptop-only features from the desktop install (local voice, controlling your computer, local files) are not
  available on a cloud server.
