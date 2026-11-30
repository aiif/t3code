import { assert, it } from "@effect/vitest";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ArenaId, EnvironmentId, ProjectId, ThreadId, type ArenaSummary } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import { resolveSidebarArenaGrouping } from "./sidebarArena.logic";

const environmentId = EnvironmentId.make("local");
const projectId = ProjectId.make("project:one");

function makeThread(
  id: string,
  overrides: Partial<EnvironmentThreadShell> = {},
): EnvironmentThreadShell {
  return {
    id: ThreadId.make(id),
    environmentId,
    projectId,
    title: `Thread ${id}`,
    archivedAt: null,
    pinnedAt: null,
    settledOverride: null,
    snoozedUntil: null,
    updatedAt: "2026-11-29T00:00:00.000Z",
    runtime: null,
    latestRun: null,
    hasPendingUserInput: false,
    hasPendingApprovals: false,
    blockedOnThreadWait: false,
    ...overrides,
  } as unknown as EnvironmentThreadShell;
}

function makeArena(overrides: Partial<ArenaSummary> = {}): ArenaSummary {
  return {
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
        threadId: ThreadId.make("a"),
        modelSelection: { instanceId: "codex" as never, model: "gpt-5.4" },
        label: "Codex · GPT-5.4",
        sortOrder: 0,
      },
      {
        threadId: ThreadId.make("b"),
        modelSelection: { instanceId: "claude" as never, model: "opus-4-6" },
        label: "Claude · Opus 4.6",
        sortOrder: 1,
      },
    ],
    ...overrides,
  };
}

it("folds an arena's candidates onto one anchor thread while keeping unrelated threads", () => {
  const tA = makeThread("a", { updatedAt: "2026-11-29T00:01:00.000Z" });
  const tB = makeThread("b", {
    updatedAt: "2026-11-29T00:02:00.000Z",
    runtime: { status: "running" } as never,
  });
  const tOther = makeThread("other");

  const result = resolveSidebarArenaGrouping({
    threads: [tA, tB, tOther],
    arenasByEnvironment: new Map([[environmentId, [makeArena()]]]),
  });

  // tB is running so it becomes the anchor; tA is folded under it.
  assert.deepEqual(
    result.threads.map((thread) => thread.id),
    [tB.id, tOther.id],
  );
  const bKey = scopedThreadKey(scopeThreadRef(environmentId, tB.id));
  const aKey = scopedThreadKey(scopeThreadRef(environmentId, tA.id));
  assert.equal(result.groupByAnchorThreadKey.get(bKey)?.arena.id, "arena:one");
  assert.equal(result.arenaKeyByCandidateThreadKey.get(aKey), "arena:local:arena:one");
});

it("moves archived arenas to settled so unarchived candidate threads do not leak into active", () => {
  const tA = makeThread("a");
  const tB = makeThread("b");

  const result = resolveSidebarArenaGrouping({
    threads: [tA, tB],
    arenasByEnvironment: new Map([
      [environmentId, [makeArena({ archivedAt: DateTime.makeUnsafe("2026-11-29T01:00:00.000Z") })]],
    ]),
  });

  assert.equal(result.threads.length, 1);
  assert.equal(result.threads[0]!.settledOverride, "settled");
});
