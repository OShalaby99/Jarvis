# Using Jarvis in this Codespace

- **First start:** setup takes about 10–15 minutes. Progress is in the creation log
  (`Ctrl+Shift+P` → **View Creation Log**). It's done when it prints "Jarvis is running".
- **Open Jarvis:** in the **Ports** tab (bottom panel), hover over **Jarvis HUD (8000)** and click the globe icon.
  Click **INITIALIZE** to start.
- **Talk to it:** click the mic button (or hold **Space**), speak, and let go. Jarvis replies in text and voice.
  Press **Esc** to interrupt. Turn on **Conversation mode** to keep talking back and forth hands-free.
  - Voice input needs **Chrome or Edge**. The first time, allow microphone access when the browser asks.
  - Pick a voice in **Controls** (British voices are listed first).
- **Classic OpenJarvis page:** still available as **Jarvis (classic UI) (10000)** in the Ports tab.
- **Next times:** open the Codespace from https://github.com/codespaces. Jarvis starts automatically.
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
The Codespace stops after 30 minutes idle. GitHub's free plan includes about 60 hours a month on a 2-core machine.
