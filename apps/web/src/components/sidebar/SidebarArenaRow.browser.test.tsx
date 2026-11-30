import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ArenaId, EnvironmentId, ProjectId, ThreadId, type ArenaSummary } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { resolveSidebarArenaGrouping } from "./sidebarArena.logic";
import { SidebarArenaRow } from "./SidebarArenaRow";
import { TooltipProvider } from "../ui/tooltip";

const environmentId = EnvironmentId.make("local");
const projectId = ProjectId.make("project:one");

function makeThread(id: string): EnvironmentThreadShell {
  return {
    id: ThreadId.make(id),
    environmentId,
    projectId,
    title: "Fix auth flow",
    archivedAt: null,
    pinnedAt: null,
    settledOverride: null,
    snoozedUntil: null,
    updatedAt: "2026-11-29T00:00:00.000Z",
    runtime: null,
    latestRun: { status: "completed" },
    hasPendingUserInput: false,
    hasPendingApprovals: false,
    blockedOnThreadWait: false,
  } as unknown as EnvironmentThreadShell;
}

it("expands arena candidates inline and routes clicks to comparison vs individual thread", async () => {
  const tA = makeThread("a");
  const tB = makeThread("b");
  const arena: ArenaSummary = {
    id: ArenaId.make("arena:one"),
    projectId,
    title: "Fix auth flow",
    promptPreview: "Fix auth flow",
    baseRef: "main",
    winnerThreadId: null,
    archivedAt: null,
    decidedAt: null,
    createdAt: DateTime.makeUnsafe("2026-11-29T00:00:00.000Z"),
    updatedAt: DateTime.makeUnsafe("2026-11-29T00:00:00.000Z"),
    candidates: [
      {
        threadId: tA.id,
        modelSelection: { instanceId: "codex" as never, model: "gpt-5.4" },
        label: "Codex · GPT-5.4",
        sortOrder: 0,
      },
      {
        threadId: tB.id,
        modelSelection: { instanceId: "claude" as never, model: "opus-4-6" },
        label: "Claude · Opus 4.6",
        sortOrder: 1,
      },
    ],
  };

  const grouping = resolveSidebarArenaGrouping({
    threads: [tA, tB],
    arenasByEnvironment: new Map([[environmentId, [arena]]]),
  });
  const group = [...grouping.groupByAnchorThreadKey.values()][0]!;
  const onOpenArena = vi.fn();
  const onOpenCandidate = vi.fn();

  function Harness() {
    const [expanded, setExpanded] = useState(false);
    return (
      <TooltipProvider>
        <DndContext>
          <SortableContext items={[group.anchorThreadKey]}>
            <ul>
              <SidebarArenaRow
                sortableId={group.anchorThreadKey}
                group={group}
                expanded={expanded}
                isActive={false}
                isFolderRow={false}
                activeCandidateThreadKey={scopedThreadKey(scopeThreadRef(environmentId, tB.id))}
                providerEntryByInstanceId={new Map()}
                onToggleExpand={() => setExpanded((value) => !value)}
                onOpenArena={onOpenArena}
                onOpenCandidate={onOpenCandidate}
                onContextMenu={() => {}}
              />
            </ul>
          </SortableContext>
        </DndContext>
      </TooltipProvider>
    );
  }

  await using screen = await render(<Harness />);
  await expect.element(screen.getByText("Fix auth flow")).toBeVisible();
  await expect.element(screen.getByText("Codex · GPT-5.4")).not.toBeInTheDocument();

  await screen.getByRole("button", { name: "Expand arena candidates" }).click();
  await expect.element(screen.getByText("Codex · GPT-5.4")).toBeVisible();
  await expect.element(screen.getByText("Claude · Opus 4.6")).toBeVisible();

  await screen.getByText("Claude · Opus 4.6").click();
  expect(onOpenCandidate).toHaveBeenCalledExactlyOnceWith(scopeThreadRef(environmentId, tB.id));

  await screen.getByText("Fix auth flow").click();
  expect(onOpenArena).toHaveBeenCalledExactlyOnceWith(environmentId, arena.id);
});
