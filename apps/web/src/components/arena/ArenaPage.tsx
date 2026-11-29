import type { ArenaSummary, EnvironmentId, ModelSelection, ThreadId } from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import { useGT } from "gt-react";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { DateTime } from "effect";
import { ArrowRightIcon, PlusIcon, TrophyIcon } from "lucide-react";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { draftFanoutSelectionsAtom } from "~/components/chat/chatViewSend";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { usePrimarySettings } from "~/hooks/useSettings";
import { providerInstanceEntriesFor } from "~/providerInstances";
import { useArenaList, useArenaSupported } from "~/state/arena";
import { useProjects, useQuietThreadShells } from "~/state/entities";
import {
  useEnvironmentProviders,
  useEnvironments,
  usePrimaryEnvironmentId,
} from "~/state/environments";
import { useEnvironmentSessionState } from "~/state/session";
import { markArenaDraft } from "~/arenaDraftStore";
import { resolveProvidersForCwd } from "@t3tools/client-runtime/providerSkills";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { pickDefaultArenaSelections } from "./arenaModels";
import { formatRelativeTimeLabel } from "~/timestampFormat";
import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { isElectron } from "~/env";
import { arenaCompletedCount, arenaPhase, candidateOrdinal } from "./arena.logic";

export function ArenaPage() {
  const gt = useGT();
  const { environments } = useEnvironments();
  const projects = useProjects();
  const shells = useQuietThreadShells();
  const [showArchived, setShowArchived] = useState(false);
  const handleNewThread = useNewThreadHandler();
  const navigate = useNavigate();
  const primaryEnvironmentId = environments[0]?.environmentId ?? null;
  const mostRecentProject =
    projects
      .filter((project) => project.archivedAt === null && project.isScratch !== true)
      .at(-1) ?? null;
  const presetEnvironmentId = mostRecentProject?.environmentId ?? primaryEnvironmentId;
  const presetArenaSupported = useArenaSupported(presetEnvironmentId);
  const latestList = useArenaList(presetArenaSupported ? presetEnvironmentId : null);
  const primarySession = useEnvironmentSessionState(usePrimaryEnvironmentId());
  const providersByEnvironment = useEnvironmentProviders();
  const settings = usePrimarySettings();
  const providerEnvironmentId = mostRecentProject?.environmentId ?? presetEnvironmentId;
  const providerStatuses =
    providerEnvironmentId === null
      ? []
      : resolveProvidersForCwd(
          providersByEnvironment.get(providerEnvironmentId) ?? [],
          mostRecentProject?.workspaceRoot ?? null,
        );
  const providerEntries = providerInstanceEntriesFor(
    providerStatuses,
    settings,
    mostRecentProject?.id ?? null,
  );
  const defaults = pickDefaultArenaSelections(
    providerEntries,
    mostRecentProject?.defaultModelSelection ?? null,
  );
  const presets = dedupeSelections([
    ...(latestList.data?.arenas[0]?.candidates.map((candidate) => candidate.modelSelection) ?? []),
    ...defaults,
  ]).slice(0, 4);

  const projectByKey = new Map<string, EnvironmentProject>();
  for (const project of projects) {
    projectByKey.set(`${project.environmentId}:${project.id}`, project);
  }

  const startArena = async () => {
    if (mostRecentProject === null) return;
    if (presets.length < 2) {
      toastManager.add(
        stackedThreadToast({
          type: "warning",
          title: gt("Arena needs two models"),
          description: gt("Enable at least two models in Settings → Providers, then try again."),
        }),
      );
      return;
    }
    const opened = await handleNewThread(
      scopeProjectRef(mostRecentProject.environmentId, mostRecentProject.id),
      { envMode: "worktree" },
    );
    if (opened === null) return;
    const draftKey = scopedThreadKey(
      scopeThreadRef(mostRecentProject.environmentId, opened.threadId),
    );
    markArenaDraft(draftKey);
    appAtomRegistry.set(draftFanoutSelectionsAtom(draftKey), presets);
  };

  if (primarySession.data?.personalGuest === true) {
    return (
      <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
        <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
          {gt("Arena is not available in guest sessions.")}
        </div>
      </SidebarInset>
    );
  }

  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      {isElectron ? <WorkspacePageHeader electron /> : null}
      <div className="flex h-full min-h-0 flex-col overflow-auto">
        <header className="border-b px-4 py-5 md:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 text-xl font-semibold">
                <TrophyIcon className="size-5 text-primary" />
                {gt("Arena")}
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                {gt(
                  "Run the same task with several agents, each in its own workspace. Compare the code, keep the best result, and open a PR.",
                )}
              </p>
            </div>
            <Button onClick={() => void startArena()} disabled={mostRecentProject === null}>
              <PlusIcon />
              {gt("New arena")}
            </Button>
          </div>
          <label className="mt-4 inline-flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => setShowArchived(event.currentTarget.checked)}
            />
            {gt("Show archived arenas")}
          </label>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-6 px-4 py-4 md:px-6">
          {environments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{gt("Connect an environment first.")}</p>
          ) : null}
          {environments.map((environment) => (
            <ArenaEnvironmentSection
              key={environment.environmentId}
              environmentId={environment.environmentId}
              environmentLabel={environment.label}
              showEnvironmentLabel={environments.length > 1}
              showArchived={showArchived}
              projects={projectByKey}
              shells={shells}
              onOpen={(arena) =>
                void navigate({
                  to: "/arena/$environmentId/$arenaId",
                  params: { environmentId: environment.environmentId, arenaId: arena.id },
                })
              }
            />
          ))}
          {environments.length > 0 ? (
            <ArenaOnboarding
              visible={mostRecentProject !== null}
              onStart={() => void startArena()}
            />
          ) : null}
        </div>
      </div>
    </SidebarInset>
  );
}

function dedupeSelections(selections: ReadonlyArray<ModelSelection>): ModelSelection[] {
  const seen = new Set<string>();
  return selections.filter((selection) => {
    const key = `${selection.instanceId}:${selection.model}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function ArenaEnvironmentSection({
  environmentId,
  environmentLabel,
  showEnvironmentLabel,
  showArchived,
  projects,
  shells,
  onOpen,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly showEnvironmentLabel: boolean;
  readonly showArchived: boolean;
  readonly projects: ReadonlyMap<string, EnvironmentProject>;
  readonly shells: ReadonlyArray<EnvironmentThreadShell>;
  readonly onOpen: (arena: ArenaSummary) => void;
}) {
  const gt = useGT();
  const supported = useArenaSupported(environmentId);
  const list = useArenaList(supported ? environmentId : null);
  const arenas = (list.data?.arenas ?? [])
    .filter((arena) => showArchived || arena.archivedAt === null)
    .sort(
      (left, right) =>
        DateTime.toEpochMillis(right.updatedAt) - DateTime.toEpochMillis(left.updatedAt),
    );
  const shellsById = new Map<ThreadId, EnvironmentThreadShell>();
  for (const shell of shells) {
    if (shell.environmentId === environmentId) shellsById.set(shell.id, shell);
  }

  if (!supported) return null;
  if (arenas.length === 0) {
    return list.data === null ? (
      <p className="text-sm text-muted-foreground">{gt("Loading arenas…")}</p>
    ) : null;
  }

  return (
    <section className="flex flex-col gap-2">
      {showEnvironmentLabel ? (
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {environmentLabel}
        </h2>
      ) : null}
      <div className="grid gap-2 md:grid-cols-2">
        {arenas.map((arena) => {
          const phase = arenaPhase(arena, shellsById);
          const completed = arenaCompletedCount(arena, shellsById);
          const project = projects.get(`${environmentId}:${arena.projectId}`);
          const winner = arena.candidates.find(
            (candidate) => candidate.threadId === arena.winnerThreadId,
          );
          return (
            <button
              key={arena.id}
              type="button"
              onClick={() => onOpen(arena)}
              className={cn(
                "flex min-w-0 flex-col rounded-lg border bg-card p-3 text-left transition-colors hover:bg-muted/40",
                arena.archivedAt !== null && "opacity-70",
              )}
            >
              <div className="flex min-w-0 items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-medium">{arena.title}</span>
                    {winner === undefined ? null : (
                      <TrophyIcon className="size-3.5 shrink-0 text-primary" />
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {arena.promptPreview.length === 0
                      ? gt("(No text prompt)")
                      : arena.promptPreview}
                  </p>
                </div>
                <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {arena.candidates.slice(0, 4).map((candidate, index) => (
                  <Badge key={candidate.threadId} variant="outline" title={candidate.label}>
                    {candidateOrdinal(index)} · {candidate.label}
                  </Badge>
                ))}
                {arena.candidates.length > 4 ? (
                  <Badge variant="outline">+{arena.candidates.length - 4}</Badge>
                ) : null}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>{phaseText(phase, gt)}</span>
                <span>·</span>
                <span>
                  {gt("{completed}/{total} completed", {
                    completed,
                    total: arena.candidates.length,
                  })}
                </span>
                {project === undefined ? null : (
                  <>
                    <span>·</span>
                    <span className="truncate">{project.title}</span>
                  </>
                )}
                <span className="ml-auto">
                  {formatRelativeTimeLabel(DateTime.formatIso(arena.updatedAt))}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function ArenaOnboarding({
  visible,
  onStart,
}: {
  readonly visible: boolean;
  readonly onStart: () => void;
}) {
  const gt = useGT();
  return (
    <section className="rounded-lg border border-dashed p-4">
      <h2 className="text-sm font-medium">{gt("How the arena works")}</h2>
      <ol className="mt-2 grid gap-2 text-sm text-muted-foreground md:grid-cols-3">
        <li>
          <span className="font-medium text-foreground">1. </span>
          {gt("Write one task.")}
        </li>
        <li>
          <span className="font-medium text-foreground">2. </span>
          {gt("New arena preselects two models. Add or remove models in the picker.")}
        </li>
        <li>
          <span className="font-medium text-foreground">3. </span>
          {gt("Compare their changes, keep the best, and create a PR.")}
        </li>
      </ol>
      {visible ? null : (
        <p className="mt-2 text-xs text-muted-foreground">
          {gt("Add a project to start an arena.")}
        </p>
      )}
      <Button className="mt-3" size="sm" onClick={onStart} disabled={!visible}>
        <PlusIcon />
        {gt("Start an arena")}
      </Button>
    </section>
  );
}

type Gt = ReturnType<typeof useGT>;

function phaseText(phase: ReturnType<typeof arenaPhase>, gt: Gt): string {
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
