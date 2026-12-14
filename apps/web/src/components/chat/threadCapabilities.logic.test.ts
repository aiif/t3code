import type {
  OrchestrationV2TurnItem,
  ServerProviderSkill,
  ToolActivitySource,
} from "@t3tools/contracts";
import { ThreadId, TurnItemId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  deriveThreadCapabilities,
  mergeLiveMcpServers,
  type ThreadCapabilityEntry,
} from "./threadCapabilities.logic";

const review: ServerProviderSkill = {
  name: "review",
  displayName: "Code Review",
  path: "/skills/review/SKILL.md",
  enabled: true,
  scope: "user",
  description: "Review the diff",
};
const deploy: ServerProviderSkill = {
  name: "deploy",
  path: "/skills/deploy/SKILL.md",
  enabled: true,
  scope: "project",
};
const unused: ServerProviderSkill = {
  name: "browser",
  path: "/skills/browser/SKILL.md",
  enabled: true,
  scope: "user",
};

function toolEntry(
  toolName: string,
  input: unknown,
  toolSource?: ToolActivitySource,
): ThreadCapabilityEntry {
  const payload = {
    id: TurnItemId.make(`tool-${toolName}`),
    threadId: ThreadId.make("thread"),
    runId: null,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 1,
    status: "completed",
    title: null,
    startedAt: null,
    completedAt: null,
    updatedAt: DateTime.makeUnsafe("2026-12-02T00:00:00.000Z"),
    type: "dynamic_tool",
    toolName,
    input,
    ...(toolSource === undefined ? {} : { toolSource }),
  } satisfies OrchestrationV2TurnItem;
  return { kind: "work", entry: { structuredPayload: payload } };
}

function userMessage(text: string): ThreadCapabilityEntry {
  return { kind: "message", message: { role: "user", text } };
}

describe("deriveThreadCapabilities", () => {
  it("recognizes Claude and OpenCode skill calls by their skill ids", () => {
    const result = deriveThreadCapabilities({
      skills: [review, deploy],
      entries: [
        toolEntry("Skill", { skill: "review", args: "the diff" }),
        toolEntry("skill", { id: "deploy" }),
      ],
    });
    expect(result.skills.map((skill) => [skill.name, skill.uses])).toEqual([
      ["Code Review", 1],
      ["deploy", 1],
    ]);
  });

  it("counts a skill mention without a load as requested", () => {
    const result = deriveThreadCapabilities({
      skills: [review],
      entries: [userMessage("Please use $review before pushing")],
    });
    expect(result.skills).toMatchObject([{ name: "Code Review", uses: 0, requests: 1 }]);
  });

  it("keeps provider skills the thread never touched as available", () => {
    const result = deriveThreadCapabilities({
      skills: [review, unused],
      entries: [toolEntry("Skill", { skill: "review" })],
    });
    expect(result.availableSkills.map((skill) => skill.name)).toEqual(["browser"]);
  });

  it("attributes MCP calls to their server and ignores T3's own tools", () => {
    const result = deriveThreadCapabilities({
      skills: [],
      entries: [
        toolEntry(
          "cloudflare_execute",
          {},
          { key: "mcp:cloudflare", name: "Cloudflare", kind: "integration" },
        ),
        toolEntry("mcp__cloudflare__execute", {}),
        toolEntry("mcp__t3-code__html_render", {}),
        toolEntry(
          "t3-code-thread_1_html_render",
          {},
          {
            key: "mcp:t3-code-thread_1",
            name: "t3 code thread 1",
            kind: "integration",
          },
        ),
      ],
    });
    expect(result.mcpServers).toEqual([{ key: "mcp:cloudflare", name: "Cloudflare", calls: 2 }]);
  });
});

it("merges live MCP servers with called ones, ordered by context cost", () => {
  const rows = mergeLiveMcpServers(
    [
      { key: "mcp:cloudflare", name: "Cloudflare", calls: 3 },
      { key: "mcp:plain", name: "plain", calls: 1 },
    ],
    [
      { name: "plain", status: "connected", contextTokens: 40 },
      { name: "cloudflare", status: "connected", contextTokens: 900 },
      { name: "notion", status: "needs-auth" },
    ],
  );
  expect(rows.map((row) => [row.name, row.calls, row.live?.status ?? null])).toEqual([
    ["cloudflare", 3, "connected"],
    ["plain", 1, "connected"],
    ["notion", 0, "needs-auth"],
  ]);
});
