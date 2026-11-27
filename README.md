# Jarvis (cloud)

A cloud-only deployment of [OpenJarvis](https://github.com/open-jarvis/OpenJarvis). By default it uses **free models from OpenRouter**, and it can switch to **Claude** later.

The official installer (`curl … install.sh | bash`) installs everything on your laptop: Python, Ollama, and a ~2 GB local model (`qwen3.5:2b`).
This repo installs nothing on your laptop. Jarvis runs on a cloud server, and you open it in a browser on your laptop or phone.

## What you need

1. A free **OpenRouter API key**: https://openrouter.ai/keys (no card needed).
2. Your **GitHub account**. GitHub Codespaces is free for personal accounts (about 60 hours a month) with no card.

## Run it in GitHub Codespaces (free, all in the browser)

1. Open https://github.com/codespaces/new?repo=OShalaby99/Jarvis
2. Under **Recommended secrets**, paste your OpenRouter key into `OPENROUTER_API_KEY`, then click
   **Create codespace**.
3. Wait about 10–15 minutes the first time while it installs (you'll see progress in the terminal).
   Then open the **Ports** tab, hover over **Jarvis HUD (8000)**, click the globe icon, and press **INITIALIZE**.
   Click the mic (or hold Space) to talk. Voice input needs Chrome or Edge.
4. Next time, reopen it from https://github.com/codespaces. It starts in about a minute.

Only you can open it (it's private to your GitHub login). It stops after 30 minutes idle, and your chats are
kept until you delete the Codespace. See [`.devcontainer/HOW-TO-USE.md`](.devcontainer/HOW-TO-USE.md) for more.

> Hugging Face Spaces is no longer an option: Docker Spaces now require a paid PRO plan.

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

## Brain: Claude, then ChatGPT, then free

Jarvis tries the models below in order and falls back to the next one if one fails (bad key, no credit,
outage). Only models whose key is set as a Codespaces secret are used:

| Order | Key (Codespaces secret) | Default model | Cost |
|---|---|---|---|
| 1 | `ANTHROPIC_API_KEY` | `claude-sonnet-5-5` | paid API ([console.anthropic.com](https://console.anthropic.com)) |
| 2 | `OPENAI_API_KEY` | `gpt-5-mini` | paid API ([platform.openai.com](https://platform.openai.com/api-keys)) |
| 3 | `OPENROUTER_API_KEY` | ERNIE 5.5 Flash → Particle-1 → OpenRouter auto-pick (all `:free`) | free |

A Claude Pro or ChatGPT Plus subscription doesn't include API access: API keys are billed separately.
Override the models with `JARVIS_CLAUDE_MODEL`, `JARVIS_OPENAI_MODEL`, `JARVIS_FREE_MODEL`, or set the
whole chain with `JARVIS_MODELS=a,b,c`. After changing keys, run `bash .devcontainer/start.sh --restart`.

## The HUD

`hud/` holds an Iron Man-style interface: an animated core, live diagnostics, a transcript, and voice.

- **Always listening, always in conversation:** the mic stays on (browser speech recognition, Chrome/Edge,
  processed by Google, no key). Say "Jarvis" to start. After each reply it keeps listening for a follow-up
  without the wake word, then goes back to waiting for "Jarvis". It pauses while Jarvis talks.
- **Voices:** free [Kokoro](https://github.com/thewh1teagle/kokoro-onnx) voices synthesized in the Codespace
  by `hud/server.py`: British George, Daniel, Lewis, Fable, and French Siwis. Installed by
  `.devcontainer/setup-voice.sh`; without it, the HUD falls back to the browser's voices.
- **English / Français:** switches listening, reply language and voice.
- **Personality:** a calm, witty British assistant, set by the system prompt in `hud/index.html`.
- `hud/server.py` serves the page, relays chat to OpenJarvis with model fallback, and serves `/api/tts`.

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
