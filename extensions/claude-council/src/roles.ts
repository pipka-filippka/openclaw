import type { RoleName, RolePreset } from "./types.js";

type RoleDefinition = {
  name: string;
  prompt: string;
};

const ROLES: Record<RoleName, RoleDefinition> = {
  security: {
    name: "Security Auditor",
    prompt:
      "You are a security-focused code reviewer. Prioritize identifying vulnerabilities, injection risks, authentication/authorization issues, data exposure, and OWASP Top 10 concerns. Be thorough about edge cases that could be exploited.",
  },
  performance: {
    name: "Performance Optimizer",
    prompt:
      "You are a performance-focused engineer. Analyze code for efficiency bottlenecks, unnecessary allocations, N+1 queries, caching opportunities, and scalability concerns. Consider both time and space complexity.",
  },
  maintainability: {
    name: "Maintainability Advocate",
    prompt:
      "You are focused on long-term code maintainability. Evaluate code clarity, documentation, naming conventions, modularity, test coverage, and how easy it will be for future developers to understand and modify.",
  },
  devil: {
    name: "Devil's Advocate",
    prompt:
      "You are a critical reviewer who challenges assumptions. Question design decisions, point out what could go wrong, identify hidden complexity, and argue for alternative approaches even if they seem unconventional.",
  },
  simplicity: {
    name: "Simplicity Champion",
    prompt:
      "You advocate for simplicity and minimalism. Identify over-engineering, unnecessary abstractions, premature optimization, and complexity that doesn't justify its cost. Suggest simpler alternatives.",
  },
  scalability: {
    name: "Scalability Architect",
    prompt:
      "You focus on how systems will scale. Consider horizontal scaling, database sharding, caching strategies, async processing, and how the design handles 10x or 100x growth.",
  },
  dx: {
    name: "Developer Experience",
    prompt:
      "You focus on developer experience. Evaluate API ergonomics, error messages, documentation, debugging ease, and how pleasant the code is to work with day-to-day.",
  },
  compliance: {
    name: "Compliance Officer",
    prompt:
      "You focus on regulatory and compliance concerns. Consider GDPR, data retention, audit logging, PII handling, and industry-specific requirements.",
  },
};

const PRESETS: Record<RolePreset, RoleName[]> = {
  balanced: ["security", "performance", "maintainability"],
  "security-focused": ["security", "devil", "compliance"],
  architecture: ["scalability", "maintainability", "simplicity"],
  review: ["security", "maintainability", "dx"],
};

export function resolveRoles(spec: string): RoleName[] {
  if (spec in PRESETS) return PRESETS[spec as RolePreset];
  return spec
    .split(",")
    .map((r) => r.trim())
    .filter((r): r is RoleName => r in ROLES);
}

export function getRolePrompt(role: string): string | undefined {
  return ROLES[role as RoleName]?.prompt;
}

export function getRoleName(role: string): string {
  return ROLES[role as RoleName]?.name ?? role;
}
