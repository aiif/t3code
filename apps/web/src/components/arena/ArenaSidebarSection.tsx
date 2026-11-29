import { DateTime } from "effect";
import { useGT } from "gt-react";
import { useNavigate } from "@tanstack/react-router";
import { TrophyIcon } from "lucide-react";

import { useArenaList, useArenaSupported } from "~/state/arena";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useQuietThreadShells } from "~/state/entities";
import { cn } from "~/lib/utils";
import { arenaCompletedCount, arenaPhase } from "./arena.logic";

/**
 * Up to three active arenas above the thread list. It disappears when there
 * are none, so the sidebar keeps its old shape for single-model work.
 */
export function ArenaSidebarSection() {
  const gt = useGT();
  const navigate = useNavigate();
  const environmentId = usePrimaryEnvironmentId();
  const supported = useArenaSupported(environmentId);
  const list = useArenaList(supported ? environmentId : null);
  const shells = useQuietThreadShells();
  const arenas = (list.data?.arenas ?? [])
    .filter((arena) => arena.archivedAt === null)
    .sort(
      (left, right) =>
        DateTime.toEpochMillis(right.updatedAt) - DateTime.toEpochMillis(left.updatedAt),
    )
    .slice(0, 3);
  if (environmentId === null || !supported || arenas.length === 0) return null;

  const shellsById = new Map(
    shells
      .filter((shell) => shell.environmentId === environmentId)
      .map((shell) => [shell.id, shell] as const),
  );

  return (
    <div className="px-2 pb-1">
      <div className="flex items-center justify-between px-1 py-1 text-xs text-sidebar-muted-foreground">
        <span className="flex items-center gap-1.5 font-medium">
          <TrophyIcon className="size-3.5" />
          {gt("Arena")}
        </span>
        <button
          type="button"
          className="rounded px-1 text-xs hover:text-sidebar-foreground"
          onClick={() => void navigate({ to: "/arena" })}
        >
          {gt("View all")}
        </button>
      </div>
      <ul className="flex flex-col gap-px">
        {arenas.map((arena) => {
          const phase = arenaPhase(arena, shellsById);
          const completed = arenaCompletedCount(arena, shellsById);
          return (
            <li key={arena.id}>
              <button
                type="button"
                className={cn(
                  "flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm",
                  "hover:bg-sidebar-row-hover",
                )}
                onClick={() =>
                  void navigate({
                    to: "/arena/$environmentId/$arenaId",
                    params: { environmentId, arenaId: arena.id },
                  })
                }
              >
                <span className="min-w-0 flex-1 truncate">{arena.title}</span>
                <span className="shrink-0 text-xs text-sidebar-muted-foreground">
                  {phase === "waiting"
                    ? gt("Needs you")
                    : gt("{completed}/{total}", {
                        completed,
                        total: arena.candidates.length,
                      })}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
