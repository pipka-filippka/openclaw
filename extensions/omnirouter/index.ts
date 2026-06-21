import {
  definePluginEntry,
  type OpenClawPluginApi,
  type ProviderAuthMethodNonInteractiveContext,
} from "openclaw/plugin-sdk/plugin-entry";
import {
  buildOmniRouterProvider,
  OMNIROUTER_DEFAULT_API_KEY_ENV_VAR,
  OMNIROUTER_DEFAULT_BASE_URL,
  OMNIROUTER_MODEL_PLACEHOLDER,
  OMNIROUTER_PROVIDER_LABEL,
} from "./api.js";

const PROVIDER_ID = "omnirouter";

async function loadProviderSetup() {
  return await import("openclaw/plugin-sdk/provider-setup");
}

export default definePluginEntry({
  id: "omnirouter",
  name: "OmniRouter Provider",
  description: "Bundled OmniRouter provider plugin",
  register(api: OpenClawPluginApi) {
    api.registerProvider({
      id: PROVIDER_ID,
      label: "OmniRouter",
      docsPath: "/providers/omnirouter",
      envVars: ["OMNIROUTER_API_KEY"],
      auth: [
        {
          id: "custom",
          label: OMNIROUTER_PROVIDER_LABEL,
          hint: "Self-hosted OmniRouter OpenAI-compatible gateway",
          kind: "custom",
          run: async (ctx) => {
            const providerSetup = await loadProviderSetup();
            return await providerSetup.promptAndConfigureOpenAICompatibleSelfHostedProviderAuth({
              cfg: ctx.config,
              prompter: ctx.prompter,
              providerId: PROVIDER_ID,
              providerLabel: OMNIROUTER_PROVIDER_LABEL,
              defaultBaseUrl: OMNIROUTER_DEFAULT_BASE_URL,
              defaultApiKeyEnvVar: OMNIROUTER_DEFAULT_API_KEY_ENV_VAR,
              modelPlaceholder: OMNIROUTER_MODEL_PLACEHOLDER,
            });
          },
          runNonInteractive: async (ctx: ProviderAuthMethodNonInteractiveContext) => {
            const providerSetup = await loadProviderSetup();
            return await providerSetup.configureOpenAICompatibleSelfHostedProviderNonInteractive({
              ctx,
              providerId: PROVIDER_ID,
              providerLabel: OMNIROUTER_PROVIDER_LABEL,
              defaultBaseUrl: OMNIROUTER_DEFAULT_BASE_URL,
              defaultApiKeyEnvVar: OMNIROUTER_DEFAULT_API_KEY_ENV_VAR,
              modelPlaceholder: OMNIROUTER_MODEL_PLACEHOLDER,
            });
          },
        },
      ],
      catalog: {
        order: "late",
        run: async (ctx) => {
          const providerSetup = await loadProviderSetup();
          return await providerSetup.discoverOpenAICompatibleSelfHostedProvider({
            ctx,
            providerId: PROVIDER_ID,
            buildProvider: buildOmniRouterProvider,
          });
        },
      },
      wizard: {
        setup: {
          choiceId: "omnirouter",
          choiceLabel: "OmniRouter",
          choiceHint: "Self-hosted OmniRouter OpenAI-compatible gateway",
          groupId: "omnirouter",
          groupLabel: "OmniRouter",
          groupHint: "Self-hosted multi-provider LLM router",
          methodId: "custom",
        },
        modelPicker: {
          label: "OmniRouter (custom)",
          hint: "Enter OmniRouter URL + API key + model",
          methodId: "custom",
        },
      },
      buildUnknownModelHint: () =>
        "OmniRouter requires authentication to be registered as a provider. " +
        'Set OMNIROUTER_API_KEY or run "openclaw configure". ' +
        "See: https://github.com/omnilabs-ai/OmniRouter",
    });
  },
});
