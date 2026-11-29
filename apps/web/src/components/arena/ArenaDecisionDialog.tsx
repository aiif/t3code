import {
  type Arena,
  type ArenaCandidate,
  type EnvironmentId,
  type ThreadId,
  AuthSourceControlWriteScope,
} from "@t3tools/contracts";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import { useState } from "react";
import { newThreadId } from "~/lib/utils";

import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { arenaEnvironment } from "~/state/arena";
import { threadEnvironment } from "~/state/threads";
import { useGitStackedAction } from "~/state/sourceControlActions";
import { candidateState } from "./arena.logic";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group";
import { Switch } from "../ui/switch";

export function ArenaDecisionDialog({
  open,
  onOpenChange,
  environmentId,
  arena,
  candidate,
  project,
  shells,
  onDone,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly environmentId: EnvironmentId;
  readonly arena: Arena;
  readonly candidate: ArenaCandidate | null;
  readonly project: EnvironmentProject | null;
  readonly shells: ReadonlyMap<ThreadId, EnvironmentThreadShell | null>;
  readonly onDone: () => void;
}) {
  const gt = useGT();
  const canWriteSourceControl = useEnvironmentScope(environmentId, AuthSourceControlWriteScope);
  const decide = useAtomCommand(arenaEnvironment.decide);
  const archive = useOrchestrationCommand(threadEnvironment.archive, {
    reportFailure: false,
  });
  const unarchive = useOrchestrationCommand(threadEnvironment.unarchive, {
    reportFailure: false,
  });
  const winnerShell = candidate === null ? null : (shells.get(candidate.threadId) ?? null);
  const worktreePath = winnerShell?.worktreePath ?? null;
  const gitAction = useGitStackedAction({ environmentId, cwd: worktreePath });
  const [mode, setMode] = useState<"pr" | "keep">(() =>
    worktreePath !== null && canWriteSourceControl ? "pr" : "keep",
  );
  const [archiveLosers, setArchiveLosers] = useState(true);
  const [pending, setPending] = useState(false);

  if (candidate === null) return null;
  const losers = arena.candidates.filter((entry) => entry.threadId !== candidate.threadId);
  const runningLosers = losers.filter((entry) => {
    const state = candidateState(shells.get(entry.threadId) ?? null);
    return state === "queued" || state === "preparing" || state === "running";
  });
  const canCreatePr = worktreePath !== null && canWriteSourceControl;

  const submit = async () => {
    setPending(true);
    try {
      const decided = await decide({
        environmentId,
        input: { arenaId: arena.id, winnerThreadId: candidate.threadId },
      });
      if (decided._tag === "Failure") {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt("Could not keep this candidate"),
            description: gt("Refresh the arena and try again."),
          }),
        );
        return;
      }

      let prUrl: string | null = null;
      if (mode === "pr" && canCreatePr) {
        const result = await gitAction.run({
          actionId: newThreadId(),
          action: "commit_push_pr",
          commitMessage: gt("Arena: {title}", { title: arena.title }),
          threadId: candidate.threadId,
          projectId: arena.projectId,
        });
        if (result._tag === "Failure") {
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt("Candidate kept, but the PR could not be created"),
              description: gt("Open its thread and use the normal Git actions to retry."),
            }),
          );
          onDone();
          onOpenChange(false);
          return;
        }
        prUrl = result.value.pr.url ?? null;
      }

      const archived: ThreadId[] = [];
      if (archiveLosers) {
        for (const loser of losers) {
          if (runningLosers.some((entry) => entry.threadId === loser.threadId)) continue;
          const result = await archive({
            environmentId,
            input: { threadId: loser.threadId },
          });
          if (result._tag === "Success") archived.push(loser.threadId);
        }
      }

      const toastId = toastManager.add(
        stackedThreadToast({
          type: "success",
          title: prUrl === null ? gt("Candidate kept") : gt("Candidate kept and PR created"),
          description:
            prUrl ?? gt("Other candidates keep their branches and can be archived later."),
          ...(archived.length > 0
            ? {
                actionProps: {
                  children: gt("Undo archive"),
                  onClick: () => {
                    for (const threadId of archived) {
                      void unarchive({ environmentId, input: { threadId } });
                    }
                    toastManager.close(toastId);
                  },
                },
              }
            : {}),
        }),
      );
      onDone();
      onOpenChange(false);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{gt("Keep {label}?", { label: candidate.label })}</DialogTitle>
          <DialogDescription>
            {gt(
              "This marks the candidate as the result of the arena. Other candidates keep their branches and changes.",
            )}
          </DialogDescription>
        </DialogHeader>

        <RadioGroup value={mode} onValueChange={(value) => setMode(value as "pr" | "keep")}>
          <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm">
            <RadioGroupItem value="pr" disabled={!canCreatePr} className="mt-0.5" />
            <span className="min-w-0">
              <span className="block font-medium">{gt("Create a pull request (recommended)")}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {canCreatePr
                  ? gt("Commits pending changes, pushes the branch, and opens a PR.")
                  : gt("This candidate needs a worktree and source control access.")}
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm">
            <RadioGroupItem value="keep" className="mt-0.5" />
            <span className="min-w-0">
              <span className="block font-medium">{gt("Keep the thread only")}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {gt("You can create a PR from the thread later.")}
              </span>
            </span>
          </label>
        </RadioGroup>

        <label className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm">
          <span className="min-w-0">
            <span className="block font-medium">{gt("Archive the other candidates")}</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {runningLosers.length > 0
                ? gt(
                    "{count, plural, one {# candidate is still running and stays where it is.} other {# candidates are still running and stay where they are.}}",
                    { count: runningLosers.length },
                  )
                : gt("Their threads move to Archived. Branches and worktrees are kept.")}
            </span>
          </span>
          <Switch
            checked={archiveLosers}
            onCheckedChange={setArchiveLosers}
            aria-label={gt("Archive the other candidates")}
          />
        </label>

        {project === null ? null : (
          <p className="text-xs text-muted-foreground">
            {gt("Project: {project}", { project: project.title })}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            {gt("Cancel")}
          </Button>
          <Button onClick={() => void submit()} disabled={pending}>
            {pending
              ? gt("Working…")
              : mode === "pr"
                ? gt("Keep and create PR")
                : gt("Keep this candidate")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
