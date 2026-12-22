// oxlint-disable t3code/no-mock-soup-in-tests -- legacy fork copy/test patterns kept during upstream sync; follow-up cleanup
import {
  EnvironmentId,
  ThreadId,
  TurnItemId,
  type OrchestrationV2TurnItem,
  type PersonalThreadCapabilities,
  type ServerProviderSkill,
  type ToolActivitySource,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { ThreadCapabilitiesPanel } from "./ThreadCapabilitiesPanel";
import type { ThreadCapabilityEntry } from "./threadCapabilities.logic";

const live: { current: PersonalThreadCapabilities | null } = { current: null };
vi.mock(import("../../state/query"), async (importOriginal) => ({
  ...(await importOriginal()),
  useEnvironmentQuery: (() => ({
    data: live.current,
    dataUpdatedAt: 0,
    error: null,
    failure: null,
    isPending: false,
    isSuccess: live.current !== null,
    refresh: () => {},
  })) as never,
}));

const skills: ReadonlyArray<ServerProviderSkill> = [
  {
    name: "review",
    displayName: "Code Review",
    path: "/skills/review/SKILL.md",
    enabled: true,
    scope: "user",
  },
  { name: "deploy", path: "/skills/deploy/SKILL.md", enabled: true, scope: "project" },
  { name: "browser", path: "/skills/browser/SKILL.md", enabled: true, scope: "user" },
];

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

it("lists loaded skills, requested skills, MCP calls, and the remaining available skills", async () => {
  live.current = null;
  await using screen = await render(
    <ThreadCapabilitiesPanel
      environmentId={EnvironmentId.make("environment")}
      threadId={ThreadId.make("thread")}
      skills={skills}
      entries={[
        toolEntry("Skill", { skill: "Code Review" }),
        toolEntry("Skill", { skill: "review" }),
        { kind: "message", message: { role: "user", text: "please use $deploy" } },
        toolEntry(
          "cloudflare_execute",
          {},
          { key: "mcp:cloudflare", name: "Cloudflare", kind: "integration" },
        ),
      ]}
    />,
  );

  await expect.element(screen.getByText("Code Review")).toBeVisible();
  await expect.element(screen.getByText("deploy")).toBeVisible();
  await expect.element(screen.getByText("Requested")).toBeVisible();
  await expect.element(screen.getByText("Cloudflare")).toBeVisible();
  await expect.element(screen.getByText("1 skill listed, not used yet")).toBeVisible();

  await userEvent.hover(screen.getByText("Code Review"));
  await expect
    .element(page.getByText("Loaded 2 times. Its full instructions are in context."))
    .toBeVisible();
  await expect.element(page.getByText("/skills/review/SKILL.md")).toBeVisible();
});

it("shows live MCP status and context cost from the running session", async () => {
  live.current = {
    session: "live",
    checkedAt: "2026-12-02T00:00:00.000Z",
    mcpServers: [
      {
        name: "cloudflare",
        status: "connected",
        toolCount: 8,
        contextTokens: 1200,
        deferredTokens: 13000,
      },
      { name: "notion", status: "needs-auth" },
    ],
    skills: { tokens: 4080, included: 3, total: 3, entries: [{ name: "browser", tokens: 120 }] },
  };
  await using screen = await render(
    <ThreadCapabilitiesPanel
      environmentId={EnvironmentId.make("environment")}
      threadId={ThreadId.make("thread")}
      skills={skills}
      entries={[]}
    />,
  );

  await expect
    .element(screen.getByText("Skill list in context: 4.08K tokens (3 of 3)"))
    .toBeVisible();
  await expect.element(screen.getByText("MCP in context: 1.20K tokens")).toBeVisible();
  await expect.element(screen.getByText("1.20K")).toBeVisible();
  await expect.element(screen.getByText("Needs sign-in")).toBeVisible();

  await userEvent.hover(screen.getByText("cloudflare"));
  await expect.element(page.getByText("Deferred until searched: 13K tokens")).toBeVisible();
  await expect.element(page.getByText("Called not yet in this thread")).toBeVisible();
});
