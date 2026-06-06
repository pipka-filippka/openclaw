import type {
  OpenClawPluginCommandDefinition,
  PluginCommandContext,
  PluginCommandResult,
} from "openclaw/plugin-sdk/plugin-entry";
import {
  discoverProviders,
  queryProvider,
  resolveModel,
  PROVIDER_DEFAULTS,
} from "./providers.js";
import { resolveRoles, getRoleName } from "./roles.js";
import type { ProviderName, VerbosityLevel, CouncilResults, CouncilPluginConfig } from "./types.js";

const PROVIDER_EMOJI: Record<ProviderName, string> = {
  gemini: "🟦",
  openai: "🔳",
  grok: "🟥",
  perplexity: "🟩",
};

type ParsedArgs = {
  providers: ProviderName[] | null;
  roles: string[] | null;
  verbosity: VerbosityLevel;
  quiet: boolean;
  debate: boolean;
  prompt: string;
};

function parseArgs(args: string): ParsedArgs {
  // Split into tokens, treating quoted strings as single tokens
  const tokens = args.match(/--[\w-]+=\S+|--[\w-]+|\S+/g) ?? [];
  let providers: ProviderName[] | null = null;
  let roles: string[] | null = null;
  let verbosity: VerbosityLevel = "standard";
  let quiet = false;
  let debate = false;
  const promptTokens: string[] = [];

  for (const token of tokens) {
    if (token.startsWith("--providers=")) {
      providers = token
        .slice("--providers=".length)
        .split(",")
        .map((p) => p.trim()) as ProviderName[];
    } else if (token.startsWith("--roles=")) {
      const resolved = resolveRoles(token.slice("--roles=".length));
      if (resolved.length > 0) roles = resolved;
    } else if (token.startsWith("--verbosity=")) {
      const v = token.slice("--verbosity=".length);
      if (v === "brief" || v === "standard" || v === "detailed") verbosity = v;
    } else if (token === "--quiet" || token === "-q") {
      quiet = true;
    } else if (token === "--debate") {
      debate = true;
    } else if (!token.startsWith("--")) {
      // Unknown flags (--no-cache, --agents, etc.) are silently dropped; bare words are prompt
      promptTokens.push(token);
    }
  }

  return { providers, roles, verbosity, quiet, debate, prompt: promptTokens.join(" ") };
}

function formatResultsBlock(results: CouncilResults): string {
  const lines: string[] = [];
  for (const [provider, result] of Object.entries(results)) {
    const emoji = PROVIDER_EMOJI[provider as ProviderName] ?? "⬜";
    const roleLabel = result.role ? ` [${getRoleName(result.role)}]` : "";
    lines.push(`${emoji} **${provider}** — ${result.model}${roleLabel}`);
    if (result.status === "error") {
      lines.push(`   ⚠️ ${result.error}`);
    } else {
      lines.push((result.response ?? "").replace(/^/gm, "   "));
    }
    lines.push("");
  }
  return lines.join("\n");
}

function buildUsageText(): string {
  return [
    "**Claude Council** — query multiple AI agents for diverse engineering perspectives.",
    "",
    "Usage: `/claude-council [options] <question>`",
    "",
    "**Options**",
    "  `--providers=gemini,openai,grok,perplexity` — providers to query (default: all configured)",
    "  `--roles=security,performance,maintainability` — assign specialist roles",
    "  `--verbosity=brief|standard|detailed` — response detail level (default: standard)",
    "  `--quiet` — hide individual responses, show synthesis only",
    "  `--debate` — two-round debate: providers critique each other's round-1 answers",
    "",
    "**Role presets**: `balanced`, `security-focused`, `architecture`, `review`",
    "**Available roles**: security, performance, maintainability, devil, simplicity, scalability, dx, compliance",
    "",
    "Configure providers by setting API keys: `GEMINI_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY`, `PERPLEXITY_API_KEY`",
  ].join("\n");
}

async function handleCouncilCommand(
  ctx: PluginCommandContext,
  pluginConfig: CouncilPluginConfig,
): Promise<PluginCommandResult> {
  const parsed = parseArgs(ctx.args ?? "");

  if (!parsed.prompt) {
    return { text: buildUsageText() };
  }

  // Resolve providers: flag > plugin config > auto-discover
  const available = discoverProviders();
  const requestedNames = parsed.providers ?? pluginConfig.defaultProviders ?? available;
  const providers = requestedNames.filter((p): p is ProviderName => p in PROVIDER_DEFAULTS);

  if (providers.length === 0) {
    const noProviders = available.length === 0;
    return {
      text: noProviders
        ? [
            "⚠️ No AI providers configured.",
            "Set at least one API key: `GEMINI_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY`, or `PERPLEXITY_API_KEY`",
          ].join("\n")
        : `⚠️ None of the requested providers are valid. Available: ${available.join(", ")}`,
    };
  }

  const maxTokens = parseInt(process.env.COUNCIL_MAX_TOKENS ?? "2048", 10) || 2048;
  const verbosity = parsed.verbosity ?? pluginConfig.defaultVerbosity ?? "standard";

  // Assign roles to providers by cycling through the roles list
  const roleAssignments: Record<string, string | undefined> = {};
  if (parsed.roles && parsed.roles.length > 0) {
    providers.forEach((p, i) => {
      roleAssignments[p] = parsed.roles![i % parsed.roles!.length];
    });
  }

  // Header block
  const roleLines: string[] = [];
  if (Object.keys(roleAssignments).length > 0) {
    roleLines.push("**Provider roles:**");
    for (const [p, role] of Object.entries(roleAssignments)) {
      roleLines.push(`  ${p}: ${getRoleName(role!)}`);
    }
    roleLines.push("");
  }

  // Round 1: query all providers in parallel
  const round1Entries = await Promise.all(
    providers.map(async (provider) => {
      const result = await queryProvider(provider, parsed.prompt, {
        model: resolveModel(provider),
        maxTokens,
        verbosity,
        role: roleAssignments[provider],
      });
      return [provider, result] as const;
    }),
  );
  const round1: CouncilResults = Object.fromEntries(round1Entries);

  // Round 2 (debate mode): providers critique each other's answers
  let round2: CouncilResults | null = null;
  if (parsed.debate) {
    const othersBlock = Object.entries(round1)
      .filter(([, r]) => r.status === "success" && r.response)
      .map(([p, r]) => `[${p.toUpperCase()}]\n${r.response}`)
      .join("\n\n");

    const debatePrompt = [
      "Here are perspectives from other AI advisors on this question:",
      "",
      othersBlock,
      "",
      "As a critical reviewer, analyze these responses:",
      "1. What are the strengths of each approach?",
      "2. What are the weaknesses or blind spots?",
      "3. What did the other responses miss?",
      "4. What would you change about your original recommendation after seeing these?",
    ].join("\n");

    const round2Entries = await Promise.all(
      providers.map(async (provider) => {
        const result = await queryProvider(provider, debatePrompt, {
          model: resolveModel(provider),
          maxTokens,
          verbosity,
        });
        return [provider, result] as const;
      }),
    );
    round2 = Object.fromEntries(round2Entries);
  }

  // Assemble output
  const successCount = Object.values(round1).filter((r) => r.status === "success").length;
  const errorCount = providers.length - successCount;
  const statusNote =
    errorCount > 0 ? `, ${errorCount} provider${errorCount > 1 ? "s" : ""} errored` : "";

  const parts: string[] = [
    ...roleLines,
    `🚀 Queried ${providers.length} providers in parallel: ${providers.join(", ")}`,
    `*(${successCount} succeeded${statusNote})*`,
    "",
  ];

  if (!parsed.quiet) {
    if (parsed.debate) parts.push("## Round 1 Responses", "");
    parts.push(formatResultsBlock(round1));
  }

  if (round2) {
    parts.push("## Round 2 Rebuttals", "");
    parts.push(formatResultsBlock(round2));
  }

  parts.push(
    "---",
    `*Synthesize the responses above: identify consensus, key disagreements, unique insights from each provider, and your recommendation for: ${parsed.prompt}*`,
  );

  return { text: parts.join("\n"), continueAgent: true };
}

export function createCouncilCommand(pluginConfig: CouncilPluginConfig = {}): OpenClawPluginCommandDefinition {
  return {
    name: "claude-council",
    description:
      "Query multiple AI agents (Gemini, OpenAI, Grok, Perplexity) simultaneously for diverse perspectives on engineering decisions",
    agentPromptGuidance: [
      {
        text: "Use /claude-council when facing architecture decisions, debugging dead ends, technology choices (databases, frameworks, auth strategies, performance tradeoffs), or any question where multiple expert perspectives add value. Skip for simple implementation tasks with clear answers.",
        surfaces: ["openclaw_main"],
      },
    ],
    acceptsArgs: true,
    handler: (ctx) => handleCouncilCommand(ctx, pluginConfig),
  };
}
