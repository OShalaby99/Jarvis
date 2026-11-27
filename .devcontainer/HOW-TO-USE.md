# Using Jarvis in this Codespace

- **First start:** setup takes about 10–15 minutes (watch the terminal). When it prints
  "Jarvis is running", Jarvis opens in a new browser tab. If it doesn't, open the **Ports** tab
  (bottom panel) and click the globe icon next to **Jarvis (10000)**.
- **First page load:** OpenJarvis shows a "Win a Mac mini" popup. Click **Continue without sharing**.
- **Next times:** open the Codespace from https://github.com/codespaces. Jarvis starts automatically
  within a few seconds, and your chats are kept.
- **Restart Jarvis manually:** run `bash .devcontainer/start.sh` in the terminal.
  Logs are in `~/jarvis.log`.
- **Change the model:** `pkill -f "jarvis serve"; JARVIS_MODEL=openrouter/<model-id> bash .devcontainer/start.sh`
- **Missing key warning:** add `OPENROUTER_API_KEY` at https://github.com/settings/codespaces
  (give it access to this repository), then stop and restart the Codespace.

The port is private: only you, signed in to GitHub, can open it.
The Codespace stops after 30 minutes idle. GitHub's free plan includes about 60 hours a month on a 2-core machine.
