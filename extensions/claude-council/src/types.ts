export type VerbosityLevel = "brief" | "standard" | "detailed";

export type ProviderName = "gemini" | "openai" | "grok" | "perplexity";

export type RoleName =
  | "security"
  | "performance"
  | "maintainability"
  | "devil"
  | "simplicity"
  | "scalability"
  | "dx"
  | "compliance";

export type RolePreset = "balanced" | "security-focused" | "architecture" | "review";

export type ProviderResult = {
  status: "success" | "error";
  response?: string;
  error?: string;
  model: string;
  role?: string;
};

export type CouncilResults = Record<string, ProviderResult>;

export type CouncilPluginConfig = {
  defaultProviders?: ProviderName[];
  maxTokens?: number;
  defaultVerbosity?: VerbosityLevel;
};
