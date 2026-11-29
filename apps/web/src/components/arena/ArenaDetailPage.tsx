import {
  type Arena,
  type ArenaCandidate,
  type ArenaId,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useGT } from "gt-react";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, ArchiveIcon, SquareIcon, Trash2Icon, TrophyIcon } from "lucide-react";

import { buildThreadRouteParams } from "~/threadRoutes";
import { readLocalApi } from "~/localApi";
import { useArenaDetail, useArenaList, arenaEnvironment } from "~/state/arena";
import { useProjects, useThreadShells } from "~/state/entities";
import { useAtomCommand } from "~/state/use-atom-command";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { useEnvironmentSessionState } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { isElectron } from "~/env";
import { Button } from "../ui/button";
import { ArenaCandidateCard } from "./ArenaCandidateCard";
import { ArenaCompareView } from "./ArenaCompareView";
import { ArenaDecisionDialog } from "./ArenaDecisionDialog";
import { ArenaResultsView } from "./ArenaResultsView";
import {
  arenaCompletedCount,
  arenaPhase,
  candidateDurationMs,
  candidateOrdinal,
  candidateState,
  formatArenaDuration,
} from "./arena.logic";
import { useArenaCandidateDiffs } from "./useArenaCandidateDiffs";
import { DiffStatLabel } from "../chat/DiffStatLabel";

type ArenaTab = "overview" | "compare" | "replies";

export function ArenaDetailPage({
  environmentId,
  arenaId,
}: {
  readonly environmentId: EnvironmentId;
  readonly arenaId: ArenaId;
}) {
  const gt = useGT();
  const list = useArenaList(environmentId);
  const detail = useArenaDetail(environmentId, arenaId);
  const session = useEnvironmentSessionState(environmentId);
  const summary = list.data?.arenas.find((entry) => entry.id === arenaId) ?? null;
  const base = detail.data ?? summary;
  const arena: Arena | null =
    base === null
      ? null
      : {
          ...base,
          prompt: detail.data?.prompt ?? "",
          winnerThreadId: summary?.winnerThreadId ?? base.winnerThreadId,
          archivedAt: summary?.archivedAt ?? base.archivedAt,
          decidedAt: summary?.decidedAt ?? base.decidedAt,
          candidates: summary?.candidates ?? base.candidates,
        };

  if (session.data?.personalGuest === true) {
    return (
      <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
        <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
          {gt("Arena is not available in guest sessions.")}
        </div>
      </SidebarInset>
    );
  }

  if (arena === null) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        {list.data === null && detail.data === null
          ? gt("Loading arena…")
          : gt("This arena no longer exists.")}
      </div>
    );
  }

  return <ArenaDetailContent environmentId={environmentId} arena={arena} refresh={list.refresh} />;
}

function ArenaDetailContent({
  environmentId,
  arena,
  refresh,
}: {
  readonly environmentId: EnvironmentId;
  readonly arena: Arena;
  readonly refresh: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const shells = useThreadShells();
  const projects = useProjects();
  const [tab, setTab] = useState<ArenaTab>("overview");
  const [decisionCandidate, setDecisionCandidate] = useState<ArenaCandidate | null>(null);
  const [stopping, setStopping] = useState(false);
  const interrupt = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  const setArchived = useAtomCommand(arenaEnvironment.setArchived, { reportFailure: false });
  const deleteArena = useAtomCommand(arenaEnvironment.delete, { reportFailure: false });
  const project =
    projects.find(
      (entry) => entry.environmentId === environmentId && entry.id === arena.projectId,
    ) ?? null;

  const candidateIds = new Set(arena.candidates.map((candidate) => candidate.threadId));
  const shellsById = new Map<ThreadId, EnvironmentThreadShell | null>();
  for (const shell of shells) {
    if (shell.environmentId === environmentId && candidateIds.has(shell.id)) {
      shellsById.set(shell.id, shell);
    }
  }
  for (const threadId of candidateIds) {
    if (!shellsById.has(threadId)) shellsById.set(threadId, null);
  }

  const phase = arenaPhase(arena, shellsById);
  const completed = arenaCompletedCount(arena, shellsById);
  const winner = arena.candidates.find((candidate) => candidate.threadId === arena.winnerThreadId);
  const running = arena.candidates.filter((candidate) => {
    const state = candidateState(shellsById.get(candidate.threadId) ?? null);
    return state === "queued" || state === "preparing" || state === "running";
  });

  const openThread = (threadId: ThreadId) => {
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
    });
  };

  const stopAll = async () => {
    setStopping(true);
    try {
      await Promise.all(
        running.map((candidate) =>
          interrupt({ environmentId, input: { threadId: candidate.threadId } }),
        ),
      );
    } finally {
      setStopping(false);
    }
  };

  const toggleArchived = async () => {
    await setArchived({
      environmentId,
      input: { arenaId: arena.id, archived: arena.archivedAt === null },
    });
    refresh();
  };

  const remove = async () => {
    const api = readLocalApi();
    if (api === null || api === undefined) return;
    const confirmed = await api.dialogs.confirm(
      gt("Delete this arena? Its threads and branches stay."),
      { variant: "destructive" },
    );
    if (!confirmed) return;
    const result = await deleteArena({ environmentId, input: { arenaId: arena.id } });
    if (result._tag === "Success") {
      void navigate({ to: "/arena" });
    }
  };

  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      {isElectron ? <WorkspacePageHeader electron /> : null}
      <div className="flex h-full min-h-0 flex-col overflow-auto">
        <header className="border-b px-4 py-4 md:px-6">
          <div className="flex min-w-0 flex-wrap items-start gap-3">
            <Button variant="ghost" size="icon-sm" onClick={() => void navigate({ to: "/arena" })}>
              <ArrowLeftIcon />
              <span className="sr-only">{gt("Back to arenas")}</span>
            </Button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="min-w-0 truncate text-lg font-semibold">{arena.title}</h1>
                <Badge variant={phase === "ready" || phase === "decided" ? "secondary" : "outline"}>
                  {phaseLabel(phase, gt)}
                </Badge>
                {arena.baseRef === null ? null : (
                  <Badge variant="outline">{gt("Base: {base}", { base: arena.baseRef })}</Badge>
                )}
                {project === null ? null : <Badge variant="outline">{project.title}</Badge>}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {gt("{completed} of {total} candidates completed · {running} running", {
                  completed,
                  total: arena.candidates.length,
                  running: running.length,
                })}
              </p>
              <details className="mt-2 text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none">{gt("Show prompt")}</summary>
                <p className="mt-1 whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-2">
                  {arena.prompt.trim().length === 0 ? gt("(No text prompt)") : arena.prompt}
                </p>
              </details>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {running.length > 0 ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={stopping}
                  onClick={() => void stopAll()}
                >
                  <SquareIcon />
                  {stopping ? gt("Stopping…") : gt("Stop all")}
                </Button>
              ) : null}
              <Button variant="outline" size="sm" onClick={() => void toggleArchived()}>
                <ArchiveIcon />
                {arena.archivedAt === null ? gt("Archive") : gt("Unarchive")}
              </Button>
              <Button variant="ghost" size="icon-sm" onClick={() => void remove()}>
                <Trash2Icon />
                <span className="sr-only">{gt("Delete arena")}</span>
              </Button>
            </div>
          </div>
        </header>

        <div className="grid gap-3 px-4 py-4 md:grid-cols-2 md:px-6 xl:grid-cols-3">
          {arena.candidates.map((candidate, index) => (
            <ArenaCandidateCard
              key={candidate.threadId}
              environmentId={environmentId}
              candidate={candidate}
              index={index}
              shell={shellsById.get(candidate.threadId) ?? null}
              isWinner={candidate.threadId === arena.winnerThreadId}
              isArchived={(shellsById.get(candidate.threadId)?.archivedAt ?? null) !== null}
              showChanges={tab !== "replies"}
              onOpen={() => openThread(candidate.threadId)}
              onKeep={() => setDecisionCandidate(candidate)}
            />
          ))}
        </div>

        {winner !== undefined ? (
          <div className="mx-4 mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm md:mx-6">
            <TrophyIcon className="size-4 text-primary" />
            <span>{gt("Kept: {label}", { label: winner.label })}</span>
            <Button variant="link" size="sm" onClick={() => openThread(winner.threadId)}>
              {gt("Open thread")}
            </Button>
          </div>
        ) : null}

        <div
          className="sticky top-0 z-10 flex items-center gap-1 border-b bg-background/95 px-4 backdrop-blur md:px-6"
          role="tablist"
        >
          {(
            [
              ["overview", gt("Overview")],
              ["compare", gt("Code compare")],
              ["replies", gt("Replies")],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={cn(
                "border-b-2 px-3 py-2 text-sm text-muted-foreground",
                tab === value
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent hover:text-foreground",
              )}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-4 py-4 md:px-6">
          {tab === "overview" ? (
            <ArenaOverview
              environmentId={environmentId}
              candidates={arena.candidates}
              shells={shellsById}
              winnerThreadId={arena.winnerThreadId}
              onOpen={openThread}
            />
          ) : null}
          {tab === "compare" ? (
            <ArenaCompareTab environmentId={environmentId} candidates={arena.candidates} />
          ) : null}
          {tab === "replies" ? (
            <ArenaResultsView
              environmentId={environmentId}
              candidates={arena.candidates}
              shells={shellsById}
              projectCwd={project?.workspaceRoot ?? null}
            />
          ) : null}
        </div>

        <ArenaDecisionDialog
          key={decisionCandidate?.threadId ?? "none"}
          open={decisionCandidate !== null}
          onOpenChange={(open) => {
            if (!open) setDecisionCandidate(null);
          }}
          environmentId={environmentId}
          arena={arena}
          candidate={decisionCandidate}
          project={project}
          shells={shellsById}
          onDone={refresh}
        />
      </div>
    </SidebarInset>
  );
}

function ArenaCompareTab({
  environmentId,
  candidates,
}: {
  readonly environmentId: EnvironmentId;
  readonly candidates: ReadonlyArray<ArenaCandidate>;
}) {
  const diffs = useArenaCandidateDiffs(environmentId, candidates);
  return (
    <ArenaCompareView
      candidates={candidates}
      union={diffs.union}
      loading={diffs.slots.some((slot) => slot.query.isPending)}
    />
  );
}

function ArenaOverview({
  environmentId,
  candidates,
  shells,
  winnerThreadId,
  onOpen,
}: {
  readonly environmentId: EnvironmentId;
  readonly candidates: ReadonlyArray<ArenaCandidate>;
  readonly shells: ReadonlyMap<ThreadId, EnvironmentThreadShell | null>;
  readonly winnerThreadId: ThreadId | null;
  readonly onOpen: (threadId: ThreadId) => void;
}) {
  const gt = useGT();
  const diffs = useArenaCandidateDiffs(environmentId, candidates);
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left font-medium">{gt("Candidate")}</th>
            <th className="px-3 py-2 text-left font-medium">{gt("Status")}</th>
            <th className="px-3 py-2 text-right font-medium">{gt("Time")}</th>
            <th className="px-3 py-2 text-right font-medium">{gt("Files")}</th>
            <th className="px-3 py-2 text-right font-medium">{gt("Changes")}</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y">
          {candidates.map((candidate, index) => {
            const shell = shells.get(candidate.threadId) ?? null;
            const summary = diffs.union.summaryByThread.get(candidate.threadId) ?? null;
            const duration = candidateDurationMs(shell);
            return (
              <tr
                key={candidate.threadId}
                className={cn(candidate.threadId === winnerThreadId && "bg-primary/5")}
              >
                <td className="px-3 py-2">
                  <span className="me-2 font-mono text-xs text-muted-foreground">
                    {candidateOrdinal(index)}
                  </span>
                  <span className="font-medium">{candidate.label}</span>
                  {candidate.threadId === winnerThreadId ? (
                    <TrophyIcon className="ms-1.5 inline size-3.5 text-primary" />
                  ) : null}
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {stateLabel(candidateState(shell), gt)}
                </td>
                <td className="px-3 py-2 text-right text-xs tabular-nums text-muted-foreground">
                  {duration === null ? "-" : formatArenaDuration(duration)}
                </td>
                <td className="px-3 py-2 text-right text-xs tabular-nums">
                  {summary?.fileCount ?? "-"}
                </td>
                <td className="px-3 py-2 text-right">
                  {summary === null ? (
                    "-"
                  ) : (
                    <DiffStatLabel
                      additions={summary.additions}
                      deletions={summary.deletions}
                      layout="inline"
                    />
                  )}
                </td>
                <td className="px-3 py-2 text-right">
                  <Button variant="link" size="sm" onClick={() => onOpen(candidate.threadId)}>
                    {gt("Open")}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type Gt = ReturnType<typeof useGT>;

function phaseLabel(phase: ReturnType<typeof arenaPhase>, gt: Gt): string {
  switch (phase) {
    case "starting":
      return gt("Starting");
    case "running":
      return gt("Running");
    case "waiting":
      return gt("Needs your reply");
    case "ready":
      return gt("Ready to choose");
    case "failed":
      return gt("All candidates failed");
    case "decided":
      return gt("Kept");
    case "archived":
      return gt("Archived");
    case "empty":
      return gt("No candidates");
  }
}

function stateLabel(state: ReturnType<typeof candidateState>, gt: Gt): string {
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
}
