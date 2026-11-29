import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { TrophyIcon } from "lucide-react";

import { useArenaList } from "~/state/arena";
import { useEnvironmentSessionState } from "~/state/session";
import { candidateOrdinal } from "./arena.logic";

/** Names the arena a thread belongs to, and links straight back to it. */
export function ArenaThreadChip({
  environmentId,
  threadId,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const gt = useGT();
  const session = useEnvironmentSessionState(environmentId);
  const list = useArenaList(session.data?.personalGuest === true ? null : environmentId);
  const arena = list.data?.arenas.find((entry) =>
    entry.candidates.some((candidate) => candidate.threadId === threadId),
  );
  if (arena === undefined) return null;
  const index = arena.candidates.findIndex((candidate) => candidate.threadId === threadId);
  return (
    <Link
      to="/arena/$environmentId/$arenaId"
      params={{ environmentId, arenaId: arena.id }}
      className="inline-flex shrink-0 items-center gap-1 rounded-md border bg-muted/50 px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      title={gt("Arena: {title}", { title: arena.title })}
    >
      <TrophyIcon className="size-3" />
      {gt("Arena {ordinal}", { ordinal: candidateOrdinal(index) })}
    </Link>
  );
}
