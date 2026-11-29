import {
  ARENA_MAX_CANDIDATES,
  type ArenaCandidate,
  type EnvironmentId,
  type OrchestrationGetFullThreadDiffResult,
} from "@t3tools/contracts";

import { buildArenaFileUnion } from "./arenaCompare.logic";
import { useArenaCandidateDiff } from "./useArenaCandidateDiff";

/**
 * Fixed slots keep hook order stable for every arena. An arena never has more
 * than `ARENA_MAX_CANDIDATES` candidates.
 */
export function useArenaCandidateDiffs(
  environmentId: EnvironmentId,
  candidates: ReadonlyArray<ArenaCandidate>,
) {
  const threadId = (index: number) => candidates[index]?.threadId ?? null;
  const d0 = useArenaCandidateDiff(environmentId, threadId(0), threadId(0) !== null);
  const d1 = useArenaCandidateDiff(environmentId, threadId(1), threadId(1) !== null);
  const d2 = useArenaCandidateDiff(environmentId, threadId(2), threadId(2) !== null);
  const d3 = useArenaCandidateDiff(environmentId, threadId(3), threadId(3) !== null);
  const d4 = useArenaCandidateDiff(environmentId, threadId(4), threadId(4) !== null);
  const d5 = useArenaCandidateDiff(environmentId, threadId(5), threadId(5) !== null);
  const d6 = useArenaCandidateDiff(environmentId, threadId(6), threadId(6) !== null);
  const d7 = useArenaCandidateDiff(environmentId, threadId(7), threadId(7) !== null);
  const diffs: ReadonlyArray<OrchestrationGetFullThreadDiffResult | null> = [
    d0.query.data,
    d1.query.data,
    d2.query.data,
    d3.query.data,
    d4.query.data,
    d5.query.data,
    d6.query.data,
    d7.query.data,
  ];

  const union = buildArenaFileUnion(
    candidates.map((candidate, index) => ({
      threadId: candidate.threadId,
      diff: diffs[index] ?? null,
    })),
  );

  return {
    slots: [d0, d1, d2, d3, d4, d5, d6, d7].slice(
      0,
      Math.min(candidates.length, ARENA_MAX_CANDIDATES),
    ),
    union,
  };
}
