import { assert, it } from "@effect/vitest";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ArenaSummary, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import {
  arenaCompletedCount,
  arenaPhase,
  candidateDurationMs,
  candidateOrdinal,
  candidateState,
  formatArenaDuration,
} from "./arena.logic";

const threadId = (id: string) => id as ThreadId;

const shell = (overrides: Partial<EnvironmentThreadShell> = {}) =>
  ({
    id: threadId("thread:a"),
    environmentId: "environment:one",
    runtime: null,
    latestRun: null,
    hasPendingUserInput: false,
    hasPendingApprovals: false,
    blockedOnThreadWait: false,
    ...overrides,
  }) as unknown as EnvironmentThreadShell;

const arena = (overrides: Partial<ArenaSummary> = {}): ArenaSummary =>
  ({
    id: "arena:one",
    projectId: "project:one",
    title: "Fix the test",
    promptPreview: "Fix the test",
    baseRef: "main",
    winnerThreadId: null,
    archivedAt: null,
    decidedAt: null,
    createdAt: new Date("2026-11-29T00:00:00.000Z"),
    updatedAt: new Date("2026-11-29T00:00:00.000Z"),
    candidates: [
      {
        threadId: threadId("thread:a"),
        modelSelection: { instanceId: "codex", model: "gpt-5.4" },
        label: "Codex · GPT-5.4",
        sortOrder: 0,
      },
      {
        threadId: threadId("thread:b"),
        modelSelection: { instanceId: "claude", model: "opus-5" },
        label: "Claude · Opus 5",
        sortOrder: 1,
      },
    ],
    ...overrides,
  }) as ArenaSummary;

it("maps runtime states to candidate states", () => {
  assert.equal(candidateState(null), "not_started");
  assert.equal(candidateState(shell({ runtime: { status: "preparing" } as never })), "preparing");
  assert.equal(candidateState(shell({ runtime: { status: "running" } as never })), "running");
  assert.equal(candidateState(shell({ runtime: { status: "failed" } as never })), "failed");
  assert.equal(candidateState(shell({ runtime: { status: "interrupted" } as never })), "stopped");
  assert.equal(candidateState(shell({ hasPendingUserInput: true })), "waiting");
  assert.equal(candidateState(shell({ latestRun: { status: "completed" } as never })), "completed");
  assert.equal(candidateState(shell()), "not_started");
});

it("derives the arena phase from its candidates", () => {
  const shells = new Map([
    [threadId("thread:a"), shell({ runtime: { status: "running" } as never })],
    [threadId("thread:b"), shell({ latestRun: { status: "completed" } as never })],
  ]);
  assert.equal(arenaPhase(arena(), shells), "running");
  assert.equal(arenaPhase(arena({ winnerThreadId: threadId("thread:a") }), shells), "decided");
  assert.equal(
    arenaPhase(arena({ archivedAt: DateTime.makeUnsafe("2026-11-29T01:00:00.000Z") }), shells),
    "archived",
  );
  assert.equal(
    arenaPhase(arena(), new Map([[threadId("thread:a"), shell({ hasPendingApprovals: true })]])),
    "waiting",
  );
  assert.equal(
    arenaPhase(
      arena(),
      new Map([
        [threadId("thread:a"), shell({ latestRun: { status: "completed" } as never })],
        [threadId("thread:b"), shell({ latestRun: { status: "completed" } as never })],
      ]),
    ),
    "ready",
  );
});

it("counts completed candidates and reads run durations", () => {
  const completed = shell({
    latestRun: {
      status: "completed",
      startedAt: "2026-11-29T00:00:00.000Z",
      completedAt: "2026-11-29T00:03:12.000Z",
    } as never,
  });
  assert.equal(arenaCompletedCount(arena(), new Map([[threadId("thread:a"), completed]])), 1);
  assert.equal(candidateDurationMs(completed), 192_000);
  assert.equal(candidateDurationMs(shell()), null);
  assert.equal(formatArenaDuration(192_000), "3m 12s");
  assert.equal(formatArenaDuration(1_000), "1s");
  assert.equal(formatArenaDuration(3_720_000), "1h 2m");
});

it("labels candidates A, B, C in selection order", () => {
  assert.equal(candidateOrdinal(0), "A");
  assert.equal(candidateOrdinal(1), "B");
  assert.equal(candidateOrdinal(7), "H");
});
