# Using Jarvis in this Codespace

- **First start:** setup takes about 10–15 minutes. Progress is in the creation log
  (`Ctrl+Shift+P` → **View Creation Log**). It's done when it prints "Jarvis is running".
- **Open Jarvis:** in the **Ports** tab (bottom panel), hover over **Jarvis HUD (8000)** and click the globe icon.
  Click **INITIALIZE** to start.
- **Talk to it, hands-free:** just say **"Jarvis"**, wait for the chime, then speak. Or say it all at once:
  "Jarvis, what's the weather in London?" It's always listening while the HUD tab is open
  (toggle **Always listening** in Controls). You can also click the mic or hold **Space**. **Esc** interrupts.
  - Voice input needs **Chrome or Edge**. The first time, allow microphone access when the browser asks.
  - Listening uses the browser's speech recognition (free, no key). Only your questions use the OpenRouter key.
- **Voice:** Jarvis speaks with a free British voice (Kokoro) that runs in the Codespace. Pick
  George, Daniel, Lewis or Fable in **Controls**. Browser voices are listed below them as a fallback.
- **Classic OpenJarvis page:** still available as **Jarvis (classic UI) (10000)** in the Ports tab.
- **Next times:** open the Codespace from https://github.com/codespaces. Jarvis starts automatically.
- **Add the voice to an older Codespace:** `git pull && bash .devcontainer/setup-voice.sh && bash .devcontainer/start.sh --restart`
- **Restart Jarvis manually:** run `bash .devcontainer/start.sh --restart` in the terminal.
  Logs: `~/jarvis.log` (core) and `~/jarvis-hud.log` (HUD).
- **Brain (Claude → ChatGPT → free):** Jarvis tries Claude first, then ChatGPT, then the free OpenRouter models,
  using only the ones whose key you've added at https://github.com/settings/codespaces
  (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`). After adding a key, reload the Codespace when
  prompted and run `bash .devcontainer/start.sh --restart`. The HUD shows which model answered each message.
- **Pick models yourself:** `JARVIS_MODELS=claude-opus-5-5,gpt-5-mini bash .devcontainer/start.sh --restart`
- **Missing key warning:** add `OPENROUTER_API_KEY` at https://github.com/settings/codespaces
  (give it access to this repository), then stop and restart the Codespace.

The ports are private: only you, signed in to GitHub, can open them.
The Codespace stops after 30 minutes without editor/terminal activity, which also stops Jarvis listening.
To keep it up longer, raise **Default idle timeout** (up to 4 hours) at https://github.com/settings/codespaces. GitHub's free plan includes about 60 hours a month on a 2-core machine.
