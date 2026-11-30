import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type ArenaCandidate, ArenaId, type ArenaSummary, EnvironmentId } from "@t3tools/contracts";

import { candidateState } from "../arena/arena.logic";

export function parseArenaRoutePathname(pathname: string): {
  readonly environmentId: EnvironmentId;
  readonly arenaId: ArenaId;
} | null {
  const match = /^\/arena\/([^/]+)\/([^/]+)$/.exec(pathname);
  if (!match) return null;
  try {
    return {
      environmentId: EnvironmentId.make(decodeURIComponent(match[1]!)),
      arenaId: ArenaId.make(decodeURIComponent(match[2]!)),
    };
  } catch {
    return null;
  }
}

export interface SidebarArenaCandidateItem {
  readonly candidate: ArenaCandidate;
  readonly index: number;
  readonly threadKey: string;
  readonly thread: EnvironmentThreadShell | null;
}

export interface SidebarArenaGroup {
  readonly arenaKey: string;
  readonly environmentId: EnvironmentId;
  readonly arena: ArenaSummary;
  readonly anchorThreadKey: string;
  readonly candidates: ReadonlyArray<SidebarArenaCandidateItem>;
  readonly candidateThreadKeys: ReadonlySet<string>;
}

export interface SidebarArenaGroupingResult {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly groupByAnchorThreadKey: ReadonlyMap<string, SidebarArenaGroup>;
  readonly arenaKeyByCandidateThreadKey: ReadonlyMap<string, string>;
}

export function sidebarArenaKey(environmentId: EnvironmentId, arenaId: ArenaId): string {
  return `arena:${environmentId}:${arenaId}`;
}

function candidateAnchorPriority(thread: EnvironmentThreadShell, arena: ArenaSummary): number {
  const state = candidateState(thread);
  if (state === "waiting") return 0;
  if (state === "running" || state === "preparing" || state === "queued") return 1;
  if (thread.pinnedAt != null) return 2;
  if (thread.settledOverride !== "settled") {
    return thread.id === arena.winnerThreadId ? 3 : 4;
  }
  return thread.id === arena.winnerThreadId ? 5 : 6;
}

function pickAnchorCandidateThread(
  unarchivedThreads: ReadonlyArray<EnvironmentThreadShell>,
  arena: ArenaSummary,
): EnvironmentThreadShell {
  return [...unarchivedThreads].sort((left, right) => {
    const priorityDiff =
      candidateAnchorPriority(left, arena) - candidateAnchorPriority(right, arena);
    if (priorityDiff !== 0) return priorityDiff;
    return Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
  })[0]!;
}

/**
 * Folds each active arena's candidate threads under one anchor thread so the
 * sidebar's existing project/pinned/active/working/settled partitioning places
 * the whole arena naturally inside the regular thread list.
 */
export function resolveSidebarArenaGrouping(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly arenasByEnvironment: ReadonlyMap<EnvironmentId, ReadonlyArray<ArenaSummary>>;
}): SidebarArenaGroupingResult {
  if (input.arenasByEnvironment.size === 0) {
    return {
      threads: input.threads,
      groupByAnchorThreadKey: new Map(),
      arenaKeyByCandidateThreadKey: new Map(),
    };
  }

  const threadByKey = new Map<string, EnvironmentThreadShell>();
  for (const thread of input.threads) {
    threadByKey.set(scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)), thread);
  }

  const absorbedNonAnchorKeys = new Set<string>();
  const anchorOverridesByKey = new Map<string, EnvironmentThreadShell>();
  const groupByAnchorThreadKey = new Map<string, SidebarArenaGroup>();
  const arenaKeyByCandidateThreadKey = new Map<string, string>();

  for (const [environmentId, arenas] of input.arenasByEnvironment) {
    for (const arena of arenas) {
      const candidates: SidebarArenaCandidateItem[] = arena.candidates.map((candidate, index) => {
        const threadKey = scopedThreadKey(scopeThreadRef(environmentId, candidate.threadId));
        return {
          candidate,
          index,
          threadKey,
          thread: threadByKey.get(threadKey) ?? null,
        };
      });
      const unarchived = candidates.flatMap((item) =>
        item.thread !== null && item.thread.archivedAt === null ? [item.thread] : [],
      );
      if (unarchived.length === 0) continue;

      const anchor = pickAnchorCandidateThread(unarchived, arena);
      const anchorKey = scopedThreadKey(scopeThreadRef(anchor.environmentId, anchor.id));
      const arenaKey = sidebarArenaKey(environmentId, arena.id);
      const candidateThreadKeys = new Set(candidates.map((item) => item.threadKey));

      for (const candidateKey of candidateThreadKeys) {
        arenaKeyByCandidateThreadKey.set(candidateKey, arenaKey);
        if (candidateKey !== anchorKey) {
          absorbedNonAnchorKeys.add(candidateKey);
        }
      }

      if (arena.archivedAt !== null) {
        anchorOverridesByKey.set(anchorKey, {
          ...anchor,
          settledOverride: "settled",
          pinnedAt: null,
          snoozedUntil: null,
        });
      }

      groupByAnchorThreadKey.set(anchorKey, {
        arenaKey,
        environmentId,
        arena,
        anchorThreadKey: anchorKey,
        candidates,
        candidateThreadKeys,
      });
    }
  }

  if (absorbedNonAnchorKeys.size === 0 && anchorOverridesByKey.size === 0) {
    return {
      threads: input.threads,
      groupByAnchorThreadKey,
      arenaKeyByCandidateThreadKey,
    };
  }

  const threads = input.threads.flatMap((thread) => {
    const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
    if (absorbedNonAnchorKeys.has(key)) return [];
    return [anchorOverridesByKey.get(key) ?? thread];
  });

  return {
    threads,
    groupByAnchorThreadKey,
    arenaKeyByCandidateThreadKey,
  };
}
