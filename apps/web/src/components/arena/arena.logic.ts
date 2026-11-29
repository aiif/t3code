import type { ArenaSummary, ThreadId } from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

export type ArenaCandidateState =
  | "not_started"
  | "queued"
  | "preparing"
  | "running"
  | "waiting"
  | "completed"
  | "failed"
  | "stopped";

export type ArenaPhase =
  | "starting"
  | "running"
  | "waiting"
  | "ready"
  | "failed"
  | "decided"
  | "archived"
  | "empty";

const CANDIDATE_ORDINALS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

export function candidateOrdinal(index: number): string {
  return CANDIDATE_ORDINALS[index] ?? String(index + 1);
}

export function candidateState(
  shell: EnvironmentThreadShell | null | undefined,
): ArenaCandidateState {
  if (shell === null || shell === undefined) return "not_started";
  if (shell.hasPendingUserInput || shell.hasPendingApprovals || shell.blockedOnThreadWait) {
    return "waiting";
  }
  const status = shell.runtime?.status ?? shell.latestRun?.status ?? "idle";
  switch (status) {
    case "queued":
      return "queued";
    case "preparing":
    case "starting":
      return "preparing";
    case "running":
      return "running";
    case "waiting":
      return "waiting";
    case "failed":
      return "failed";
    case "interrupted":
    case "cancelled":
    case "rolled_back":
      return "stopped";
    case "idle":
      return shell.latestRun === null ? "not_started" : "completed";
    default:
      return shell.latestRun === null ? "not_started" : "completed";
  }
}

export function arenaPhase(
  arena: Pick<ArenaSummary, "archivedAt" | "winnerThreadId" | "candidates">,
  shells: ReadonlyMap<ThreadId, EnvironmentThreadShell | null>,
): ArenaPhase {
  if (arena.archivedAt !== null) return "archived";
  if (arena.winnerThreadId !== null) return "decided";
  const states = arena.candidates.map((candidate) =>
    candidateState(shells.get(candidate.threadId) ?? null),
  );
  if (states.length === 0) return "empty";
  if (states.every((state) => state === "not_started")) return "starting";
  if (states.some((state) => state === "waiting")) return "waiting";
  if (states.some((state) => state === "queued" || state === "preparing" || state === "running")) {
    return "running";
  }
  if (states.some((state) => state === "completed")) return "ready";
  if (states.every((state) => state === "failed" || state === "stopped")) return "failed";
  return "ready";
}

export function arenaCompletedCount(
  arena: Pick<ArenaSummary, "candidates">,
  shells: ReadonlyMap<ThreadId, EnvironmentThreadShell | null>,
): number {
  return arena.candidates.filter(
    (candidate) => candidateState(shells.get(candidate.threadId) ?? null) === "completed",
  ).length;
}

/** The wall-clock span of a candidate's latest run, when it has both ends. */
export function candidateDurationMs(
  shell: EnvironmentThreadShell | null | undefined,
): number | null {
  if (shell === null || shell === undefined) return null;
  const startedAt = shell.latestRun?.startedAt ?? null;
  const completedAt = shell.latestRun?.completedAt ?? null;
  if (startedAt === null || completedAt === null) return null;
  const started = Date.parse(startedAt);
  const completed = Date.parse(completedAt);
  if (!Number.isFinite(started) || !Number.isFinite(completed) || completed < started) {
    return null;
  }
  return completed - started;
}

export function formatArenaDuration(ms: number): string {
  const totalSeconds = Math.max(1, Math.round(ms / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds}s`;
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes}m ${seconds}s`;
  return `${hours}h ${minutes % 60}m`;
}
