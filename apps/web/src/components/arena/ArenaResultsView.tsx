import type { ArenaCandidate, EnvironmentId, ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useQuietThreadProjection } from "~/state/entities";
import { useGT } from "gt-react";

import ChatMarkdown from "../ChatMarkdown";
import { Badge } from "../ui/badge";
import { candidateOrdinal, candidateState } from "./arena.logic";

export function ArenaResultsView({
  environmentId,
  candidates,
  shells,
  projectCwd,
}: {
  readonly environmentId: EnvironmentId;
  readonly candidates: ReadonlyArray<ArenaCandidate>;
  readonly shells: ReadonlyMap<ThreadId, EnvironmentThreadShell | null>;
  readonly projectCwd: string | null;
}) {
  const gt = useGT();
  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
      {candidates.map((candidate, index) => (
        <ArenaResultColumn
          key={candidate.threadId}
          environmentId={environmentId}
          candidate={candidate}
          index={index}
          shell={shells.get(candidate.threadId) ?? null}
          projectCwd={projectCwd}
        />
      ))}
      {candidates.length === 0 ? (
        <p className="text-sm text-muted-foreground">{gt("No candidates yet.")}</p>
      ) : null}
    </div>
  );
}

function ArenaResultColumn({
  environmentId,
  candidate,
  index,
  shell,
  projectCwd,
}: {
  readonly environmentId: EnvironmentId;
  readonly candidate: ArenaCandidate;
  readonly index: number;
  readonly shell: EnvironmentThreadShell | null;
  readonly projectCwd: string | null;
}) {
  const gt = useGT();
  const ref = scopeThreadRef(environmentId, candidate.threadId);
  const thread = useQuietThreadProjection(ref);
  const messages = thread?.projection.messages ?? [];
  const lastAssistant = [...messages]
    .reverse()
    .find((message) => message.role === "assistant" && message.text.trim().length > 0);
  const state = candidateState(shell);
  return (
    <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border">
      <header className="flex flex-wrap items-center gap-2 border-b bg-muted/60 px-3 py-2 text-xs">
        <span className="font-mono font-semibold">{candidateOrdinal(index)}</span>
        <span className="font-medium">{candidate.label}</span>
        <Badge variant="outline">
          {state === "completed" ? gt("Completed") : gt("In progress")}
        </Badge>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {lastAssistant === undefined ? (
          <p className="text-xs text-muted-foreground">
            {gt("No reply yet. Open the thread to watch it work.")}
          </p>
        ) : (
          <ChatMarkdown
            text={lastAssistant.text}
            cwd={projectCwd ?? undefined}
            environmentId={environmentId}
            threadRef={ref}
            className="text-sm"
          />
        )}
      </div>
    </section>
  );
}
