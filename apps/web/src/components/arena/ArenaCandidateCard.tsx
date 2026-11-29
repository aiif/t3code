import type { ArenaCandidate, EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import {
  ArrowUpRightIcon,
  CheckIcon,
  ClockIcon,
  MessageCircleQuestionIcon,
  TrophyIcon,
} from "lucide-react";

import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { DiffStatLabel } from "../chat/DiffStatLabel";
import {
  candidateDurationMs,
  candidateOrdinal,
  candidateState,
  formatArenaDuration,
} from "./arena.logic";
import { useArenaCandidateDiff } from "./useArenaCandidateDiff";

export interface ArenaCandidateCardProps {
  readonly environmentId: EnvironmentId;
  readonly candidate: ArenaCandidate;
  readonly index: number;
  readonly shell: EnvironmentThreadShell | null;
  readonly isWinner: boolean;
  readonly isArchived: boolean;
  readonly showChanges: boolean;
  readonly onOpen: () => void;
  readonly onKeep: () => void;
}

export function ArenaCandidateCard({
  environmentId,
  candidate,
  index,
  shell,
  isWinner,
  isArchived,
  showChanges,
  onOpen,
  onKeep,
}: ArenaCandidateCardProps) {
  const gt = useGT();
  const threadId: ThreadId = candidate.threadId;
  const state = candidateState(shell);
  const duration = candidateDurationMs(shell);
  const { latest, union } = useArenaCandidateDiff(environmentId, threadId, showChanges);
  const summary = union?.summaryByThread.get(threadId) ?? null;
  const canKeep = state === "completed" || state === "stopped";
  const waiting = state === "waiting";

  const statusLabel = (() => {
    switch (state) {
      case "not_started":
        return gt("Not started");
      case "queued":
        return gt("Queued");
      case "preparing":
        return gt("Preparing workspace");
      case "running":
        return gt("Running");
      case "waiting":
        return gt("Needs your reply");
      case "completed":
        return gt("Completed");
      case "failed":
        return gt("Failed");
      case "stopped":
        return gt("Stopped");
    }
  })();

  return (
    <article
      className={cn(
        "flex min-w-0 flex-col rounded-lg border bg-card p-3 text-card-foreground",
        waiting && "border-warning/60",
        isWinner && "border-primary/70 ring-1 ring-primary/30",
      )}
      aria-label={gt("Arena candidate {ordinal}: {label}", {
        ordinal: candidateOrdinal(index),
        label: candidate.label,
      })}
    >
      <div className="flex min-w-0 items-start gap-2">
        <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-xs font-semibold">
          {candidateOrdinal(index)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-medium">{candidate.label}</span>
            {isWinner ? (
              <TrophyIcon className="size-3.5 shrink-0 text-primary" aria-label={gt("Kept")} />
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className={cn(
                "inline-flex items-center gap-1",
                waiting && "font-medium text-warning",
              )}
            >
              {waiting ? <MessageCircleQuestionIcon className="size-3" /> : null}
              {statusLabel}
            </span>
            {duration !== null ? (
              <span className="inline-flex items-center gap-1">
                <ClockIcon className="size-3" />
                {formatArenaDuration(duration)}
              </span>
            ) : null}
            {isArchived ? <Badge variant="outline">{gt("Archived")}</Badge> : null}
          </div>
        </div>
      </div>

      {showChanges ? (
        <div className="mt-2 flex min-h-5 items-center justify-between gap-2 text-xs text-muted-foreground">
          {summary !== null ? (
            <span className="flex items-center gap-2">
              <span>
                {gt("{count, plural, one {# file} other {# files}}", { count: summary.fileCount })}
              </span>
              <DiffStatLabel
                additions={summary.additions}
                deletions={summary.deletions}
                layout="inline"
              />
            </span>
          ) : latest === null ? (
            <span>{gt("No changes yet")}</span>
          ) : (
            <span>{gt("Loading changes…")}</span>
          )}
        </div>
      ) : null}

      <div className="mt-3 flex items-center gap-1.5">
        <Button size="sm" variant="outline" onClick={onOpen}>
          <ArrowUpRightIcon />
          {gt("Open")}
        </Button>
        {canKeep || isWinner ? (
          <Button size="sm" variant={isWinner ? "secondary" : "default"} onClick={onKeep}>
            {isWinner ? <CheckIcon /> : <TrophyIcon />}
            {isWinner ? gt("Kept") : gt("Keep this")}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
