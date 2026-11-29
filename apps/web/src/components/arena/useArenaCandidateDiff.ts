import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentId,
  OrchestrationGetFullThreadDiffResult,
  ThreadId,
} from "@t3tools/contracts";

import { useThreadCheckpointSummaries } from "~/state/entities";
import { useCheckpointDiff } from "~/state/queries";
import { buildArenaFileUnion } from "./arenaCompare.logic";

/** The candidate's full diff, read through its latest checkpoint. */
export function useArenaCandidateDiff(
  environmentId: EnvironmentId,
  threadId: ThreadId | null,
  enabled = true,
) {
  const ref = enabled && threadId !== null ? scopeThreadRef(environmentId, threadId) : null;
  const summaries = useThreadCheckpointSummaries(ref);
  const latest = summaries.at(-1) ?? null;
  const target = {
    environmentId,
    threadId,
    fromTurnCount: enabled && latest !== null ? 0 : null,
    toTurnCount: enabled && latest !== null ? latest.checkpointTurnCount : null,
    ignoreWhitespace: false,
  };
  const query = useCheckpointDiff(target, { enabled });
  const union =
    query.data === null || threadId === null
      ? null
      : buildArenaFileUnion([
          {
            threadId,
            diff: query.data as OrchestrationGetFullThreadDiffResult,
          },
        ]);
  return { latest, query, union };
}
