import { expect, it } from "@effect/vitest";

import { claudeThreadCapabilities, codexThreadCapabilities } from "./threadCapabilitiesMapping.ts";

it("splits Claude MCP tokens into in-context and deferred, and hides T3's own server", () => {
  const result = claudeThreadCapabilities({
    statuses: [
      { name: "cloudflare", status: "connected", tools: [{}, {}] },
      { name: "my server", status: "needs-auth" },
      { name: "broken", status: "failed", error: "spawn ENOENT" },
      { name: "t3-code", status: "connected", tools: [{}] },
    ],
    usage: {
      mcpTools: [
        { name: "mcp__cloudflare__docs", serverName: "cloudflare", tokens: 200, isLoaded: true },
        {
          name: "mcp__cloudflare__execute",
          serverName: "cloudflare",
          tokens: 1600,
          isLoaded: false,
        },
        { name: "mcp__my_server__x", serverName: "my_server", tokens: 50 },
        { name: "mcp__t3-code__a", serverName: "t3-code", tokens: 900 },
      ],
      mcpInstructions: [{ serverName: "cloudflare", tokens: 126 }],
      skills: {
        totalSkills: 3,
        includedSkills: 2,
        tokens: 140,
        skillFrontmatter: [
          { name: "deploy", tokens: 90 },
          { name: "review", tokens: 50 },
        ],
      },
    },
  });

  expect(result.mcpServers).toEqual([
    {
      name: "cloudflare",
      status: "connected",
      toolCount: 2,
      contextTokens: 326,
      deferredTokens: 1600,
    },
    { name: "my server", status: "needs-auth", toolCount: 1, contextTokens: 50, deferredTokens: 0 },
    {
      name: "broken",
      status: "failed",
      toolCount: 0,
      contextTokens: 0,
      deferredTokens: 0,
      error: "spawn ENOENT",
    },
  ]);
  expect(result.skills).toEqual({
    tokens: 140,
    included: 2,
    total: 3,
    entries: [
      { name: "deploy", tokens: 90 },
      { name: "review", tokens: 50 },
    ],
  });
});

it("reports Claude statuses without token fields when context usage is unavailable", () => {
  const result = claudeThreadCapabilities({
    statuses: [{ name: "playwright", status: "pending" }],
    usage: null,
  });
  expect(result).toEqual({ mcpServers: [{ name: "playwright", status: "pending" }] });
});

it("maps Codex runtime and sign-in states", () => {
  const result = codexThreadCapabilities([
    { name: "linear", authStatus: "oAuth", runtimeStatus: "connected", tools: { a: {}, b: {} } },
    { name: "notion", authStatus: "notLoggedIn", tools: {} },
    { name: "slow", authStatus: "unsupported", runtimeStatus: "starting", tools: {} },
    { name: "gone", authStatus: "unknown", runtimeStatus: "cancelled", tools: {}, toolsError: "x" },
    { name: "t3-code-direct", authStatus: "unsupported", runtimeStatus: "connected", tools: {} },
  ]);
  expect(result.mcpServers).toEqual([
    { name: "linear", status: "connected", toolCount: 2 },
    { name: "notion", status: "needs-auth", toolCount: 0 },
    { name: "slow", status: "pending", toolCount: 0 },
    { name: "gone", status: "failed", toolCount: 0, error: "x" },
  ]);
});
