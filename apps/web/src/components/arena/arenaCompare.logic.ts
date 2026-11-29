import type { FileDiffMetadata } from "@pierre/diffs/types";
import {
  CHECKPOINT_DIFF_TRUNCATED_MARKER,
  type OrchestrationGetFullThreadDiffResult,
  type ThreadId,
} from "@t3tools/contracts";

import {
  getDiffLineStat,
  getRenderablePatchSections,
  resolveFileDiffPath,
} from "../../lib/diffRendering";

export interface ArenaDiffFile {
  readonly key: string;
  readonly path: string;
  readonly additions: number;
  readonly deletions: number;
  readonly file: FileDiffMetadata;
}

export interface ArenaFileEntry {
  readonly key: string;
  readonly path: string;
  readonly byThread: ReadonlyMap<ThreadId, ArenaDiffFile>;
}

export interface ArenaDiffSummary {
  readonly additions: number;
  readonly deletions: number;
  readonly fileCount: number;
}

export interface ArenaFileUnion {
  readonly files: ReadonlyArray<ArenaFileEntry>;
  readonly summaryByThread: ReadonlyMap<ThreadId, ArenaDiffSummary>;
  readonly truncated: boolean;
  /** A patch the parser could not read; the file list is incomplete. */
  readonly unreadable: boolean;
}

const EMPTY_UNION: ArenaFileUnion = {
  files: [],
  summaryByThread: new Map(),
  truncated: false,
  unreadable: false,
};

function diffSections(diff: OrchestrationGetFullThreadDiffResult): ReadonlyArray<{
  readonly key: string;
  readonly relativePath: string;
  readonly diff: string;
}> {
  return [
    ...(diff.diff.trim().length === 0
      ? []
      : [{ key: "thread", relativePath: "", diff: diff.diff }]),
    ...(diff.repositories ?? []).map((repository) => ({
      key: `repository:${repository.repositoryPath}`,
      relativePath: repository.relativePath,
      diff: repository.diff,
    })),
  ];
}

function isTruncated(diff: OrchestrationGetFullThreadDiffResult): boolean {
  return (
    diff.diff.endsWith(CHECKPOINT_DIFF_TRUNCATED_MARKER) ||
    (diff.repositories ?? []).some((repository) =>
      repository.diff.endsWith(CHECKPOINT_DIFF_TRUNCATED_MARKER),
    )
  );
}

/**
 * The files each candidate changed, keyed by the path both panes can agree on.
 * A multi-repository thread prefixes each patch with the folder it came from,
 * so two repositories with the same relative path stay two entries.
 */
export function buildArenaFileUnion(
  candidates: ReadonlyArray<{
    readonly threadId: ThreadId;
    readonly diff: OrchestrationGetFullThreadDiffResult | null;
  }>,
): ArenaFileUnion {
  if (candidates.every((candidate) => candidate.diff === null)) return EMPTY_UNION;
  const byPath = new Map<string, Map<ThreadId, ArenaDiffFile>>();
  const summaryByThread = new Map<ThreadId, ArenaDiffSummary>();
  let truncated = false;
  let unreadable = false;

  for (const candidate of candidates) {
    if (candidate.diff === null) continue;
    const sections = diffSections(candidate.diff);
    const patch = getRenderablePatchSections(sections, `arena:${candidate.threadId}`);
    if (patch === null) continue;
    if (patch.kind === "raw") {
      unreadable = true;
      continue;
    }
    truncated ||= isTruncated(candidate.diff);
    let additions = 0;
    let deletions = 0;
    const seen = new Set<string>();
    for (const file of patch.files) {
      const path = resolveFileDiffPath(file);
      if (path.length === 0) continue;
      const stat = getDiffLineStat([file]);
      additions += stat.additions;
      deletions += stat.deletions;
      seen.add(path);
      const entry: ArenaDiffFile = {
        key: path,
        path,
        additions: stat.additions,
        deletions: stat.deletions,
        file,
      };
      const perThread = byPath.get(path) ?? new Map<ThreadId, ArenaDiffFile>();
      perThread.set(candidate.threadId, entry);
      byPath.set(path, perThread);
    }
    summaryByThread.set(candidate.threadId, {
      additions,
      deletions,
      fileCount: seen.size,
    });
  }

  const files = [...byPath.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([path, byThread]) => ({
      key: path,
      path,
      byThread,
    }));

  return { files, summaryByThread, truncated, unreadable };
}

/** Files one side changed and the other did not, plus files both changed. */
export function arenaFilePresence(
  entry: ArenaFileEntry,
  threadIds: ReadonlyArray<ThreadId>,
): { readonly changed: number; readonly missing: number } {
  const changed = threadIds.filter((threadId) => entry.byThread.has(threadId)).length;
  return { changed, missing: threadIds.length - changed };
}
