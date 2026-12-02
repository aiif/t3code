import {
  EnvironmentId,
  ThreadId,
  TurnItemId,
  type OrchestrationV2TurnItem,
  type ServerProviderSkill,
  type ToolActivitySource,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { ThreadCapabilitiesPanel } from "./ThreadCapabilitiesPanel";
import type { ThreadCapabilityEntry } from "./threadCapabilities.logic";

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
  await expect.element(screen.getByText("1 skill available")).toBeVisible();

  await userEvent.hover(screen.getByText("Code Review"));
  await expect.element(page.getByText("Loaded 2 times")).toBeVisible();
  await expect.element(page.getByText("/skills/review/SKILL.md")).toBeVisible();
});
