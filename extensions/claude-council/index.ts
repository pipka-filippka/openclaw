import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { createCouncilCommand } from "./src/command.js";
import type { CouncilPluginConfig } from "./src/types.js";

export default definePluginEntry({
  id: "claude-council",
  name: "Claude Council",
  description:
    "Query multiple AI coding agents (Gemini, OpenAI, Grok, Perplexity) simultaneously for diverse perspectives on engineering decisions.",
  register(api) {
    const pluginConfig = (api.pluginConfig ?? {}) as CouncilPluginConfig;
    api.registerCommand(createCouncilCommand(pluginConfig));
  },
});
