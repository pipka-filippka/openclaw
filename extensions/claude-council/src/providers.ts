import type { ProviderName, VerbosityLevel, ProviderResult } from "./types.js";
import { getRolePrompt } from "./roles.js";

const BASE_SYSTEM_PROMPT =
  "You are an expert software engineering consultant. Provide clear, practical responses with code examples where helpful. Be thorough but concise - focus on actionable guidance.";

const VERBOSITY_PREFIXES: Record<VerbosityLevel, string> = {
  brief:
    "Keep responses to 3-5 sentences max. Use bullet points where possible. Skip code blocks unless explicitly asked. No edge cases.",
  standard: "",
  detailed:
    "Be thorough. Include code examples, edge cases, and trade-offs. Provide context and rationale for recommendations.",
};

function buildSystemPrompt(verbosity: VerbosityLevel, role?: string): string {
  const prefix = VERBOSITY_PREFIXES[verbosity];
  const base = role ? (getRolePrompt(role) ?? BASE_SYSTEM_PROMPT) : BASE_SYSTEM_PROMPT;
  return prefix ? `${prefix} ${base}` : base;
}

// Reasoning models combine internal thinking tokens and visible output into a
// single limit. Bump to 8× base (minimum 32768) to avoid mid-response cutoff.
function resolveTokenLimit(model: string, base: number): number {
  const isReasoning =
    /^codex-|^o3-|^o4-|gpt-5\.[4-9]|-codex$|gemini-3|thinking|reasoning|grok-4|grok-3-mini-|grok-build-|deep-research/.test(
      model,
    );
  return isReasoning ? Math.max(base * 8, 32768) : base;
}

type ChatMessage = { role: "system" | "user"; content: string };

async function callChatCompletions(
  endpoint: string,
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  maxTokens: number,
): Promise<string> {
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages, temperature: 0.7, max_tokens: maxTokens }),
  });
  const data = (await resp.json()) as Record<string, unknown>;
  const choices = data.choices as Array<{ message: { content: string } }> | undefined;
  const text = choices?.[0]?.message?.content;
  if (!text) {
    const err = (data.error as { message?: string } | undefined)?.message ?? "Unknown error";
    throw new Error(err);
  }
  return text;
}

async function queryOpenAI(
  prompt: string,
  { model, maxTokens, verbosity, role }: ProviderQueryOptions,
): Promise<ProviderResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return { status: "error", error: "OPENAI_API_KEY not set", model, role };

  const system = buildSystemPrompt(verbosity, role);
  const tokens = resolveTokenLimit(model, maxTokens);

  // gpt-5.x, o3/o4, codex-* models use the v1/responses endpoint
  const useResponsesApi = /^codex-|^o3-|^o4-|gpt-5\.[4-9]|-codex$/.test(model);

  try {
    let text: string;
    if (useResponsesApi) {
      const resp = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          instructions: system,
          input: prompt,
          max_output_tokens: tokens,
          reasoning: { effort: process.env.OPENAI_REASONING_EFFORT ?? "medium" },
        }),
      });
      const data = (await resp.json()) as Record<string, unknown>;
      const output = data.output as
        | Array<{ type: string; content: Array<{ text: string }> }>
        | undefined;
      text = output?.find((o) => o.type === "message")?.content?.[0]?.text ?? "";
      if (!text) {
        const err =
          (data.error as { message?: string } | undefined)?.message ?? "Unable to parse response";
        throw new Error(err);
      }
    } else {
      text = await callChatCompletions(
        "https://api.openai.com/v1/chat/completions",
        apiKey,
        model,
        [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
        tokens,
      );
    }
    return { status: "success", response: text, model, role };
  } catch (e) {
    return { status: "error", error: String(e), model, role };
  }
}

async function queryGemini(
  prompt: string,
  { model, maxTokens, verbosity, role }: ProviderQueryOptions,
): Promise<ProviderResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { status: "error", error: "GEMINI_API_KEY not set", model, role };

  const system = buildSystemPrompt(verbosity, role);
  const tokens = resolveTokenLimit(model, maxTokens);

  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: tokens },
        }),
      },
    );
    const data = (await resp.json()) as Record<string, unknown>;
    type Candidate = { content: { parts: Array<{ text: string }> } };
    const candidates = data.candidates as Candidate[] | undefined;
    const text = candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      const err = (data.error as { message?: string } | undefined)?.message ?? "Unknown error";
      throw new Error(err);
    }
    return { status: "success", response: text, model, role };
  } catch (e) {
    return { status: "error", error: String(e), model, role };
  }
}

async function queryGrok(
  prompt: string,
  { model, maxTokens, verbosity, role }: ProviderQueryOptions,
): Promise<ProviderResult> {
  const apiKey = process.env.XAI_API_KEY ?? process.env.GROK_API_KEY;
  if (!apiKey) return { status: "error", error: "XAI_API_KEY not set", model, role };

  const system = buildSystemPrompt(verbosity, role);
  const tokens = resolveTokenLimit(model, maxTokens);

  try {
    const text = await callChatCompletions(
      "https://api.x.ai/v1/chat/completions",
      apiKey,
      model,
      [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
      tokens,
    );
    return { status: "success", response: text, model, role };
  } catch (e) {
    return { status: "error", error: String(e), model, role };
  }
}

async function queryPerplexity(
  prompt: string,
  { model, maxTokens, verbosity, role }: ProviderQueryOptions,
): Promise<ProviderResult> {
  const apiKey = process.env.PERPLEXITY_API_KEY;
  if (!apiKey) return { status: "error", error: "PERPLEXITY_API_KEY not set", model, role };

  const system =
    buildSystemPrompt(verbosity, role) + " When citing sources, include them inline.";
  const tokens = resolveTokenLimit(model, maxTokens);

  try {
    const resp = await fetch("https://api.perplexity.ai/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
        temperature: 0.7,
        max_tokens: tokens,
        return_citations: true,
      }),
    });
    const data = (await resp.json()) as Record<string, unknown>;
    const choices = data.choices as Array<{ message: { content: string } }> | undefined;
    const text = choices?.[0]?.message?.content;
    if (!text) {
      const err = (data.error as { message?: string } | undefined)?.message ?? "Unknown error";
      throw new Error(err);
    }
    return { status: "success", response: text, model, role };
  } catch (e) {
    return { status: "error", error: String(e), model, role };
  }
}

export type ProviderQueryOptions = {
  model: string;
  maxTokens: number;
  verbosity: VerbosityLevel;
  role?: string;
};

type ProviderDefaults = {
  model: string;
  envVar: string;
  altEnvVar?: string;
};

export const PROVIDER_DEFAULTS: Record<ProviderName, ProviderDefaults> = {
  gemini: { model: "gemini-3.1-pro-preview", envVar: "GEMINI_API_KEY" },
  openai: { model: "gpt-5.5-pro", envVar: "OPENAI_API_KEY" },
  grok: { model: "grok-4.20-reasoning", envVar: "XAI_API_KEY", altEnvVar: "GROK_API_KEY" },
  perplexity: { model: "sonar-reasoning-pro", envVar: "PERPLEXITY_API_KEY" },
};

export function discoverProviders(): ProviderName[] {
  return (["gemini", "openai", "grok", "perplexity"] as const).filter((p) => {
    const { envVar, altEnvVar } = PROVIDER_DEFAULTS[p];
    return !!(process.env[envVar] || (altEnvVar && process.env[altEnvVar]));
  });
}

export function resolveModel(provider: ProviderName): string {
  const envVars: Record<ProviderName, string | undefined> = {
    gemini: process.env.GEMINI_MODEL,
    openai: process.env.OPENAI_MODEL,
    grok: process.env.GROK_MODEL,
    perplexity: process.env.PERPLEXITY_MODEL,
  };
  return envVars[provider] ?? PROVIDER_DEFAULTS[provider].model;
}

export async function queryProvider(
  provider: ProviderName,
  prompt: string,
  options: ProviderQueryOptions,
): Promise<ProviderResult> {
  switch (provider) {
    case "gemini":
      return queryGemini(prompt, options);
    case "openai":
      return queryOpenAI(prompt, options);
    case "grok":
      return queryGrok(prompt, options);
    case "perplexity":
      return queryPerplexity(prompt, options);
  }
}
