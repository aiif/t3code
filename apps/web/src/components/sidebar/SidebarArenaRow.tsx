import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  ContextMenuSource,
  EnvironmentId,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useGT } from "gt-react";
import { ChevronRightIcon, TrophyIcon } from "lucide-react";
import {
  memo,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

import { cn } from "~/lib/utils";
import { contextMenuSourceOf } from "../../contextMenuSource";
import {
  arenaCompletedCount,
  arenaPhase,
  candidateOrdinal,
  candidateState,
} from "../arena/arena.logic";
import { animateSidebarLayoutChanges } from "../Sidebar.logic";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { type SidebarArenaCandidateItem, type SidebarArenaGroup } from "./sidebarArena.logic";
import { SIDEBAR_SORTABLE_DRAG_DISABLED, type SidebarProviderEntry } from "./SidebarThreadRow";

const PHASE_DOT_CLASS = {
  waiting: "bg-warning",
  running: "bg-info animate-pulse",
  starting: "bg-info animate-pulse",
  failed: "bg-error",
  ready: "bg-success",
  decided: "bg-primary",
  archived: "bg-muted-foreground/50",
  empty: "bg-muted-foreground/40",
} as const;

export interface SidebarArenaRowProps {
  readonly sortableId: string;
  readonly group: SidebarArenaGroup;
  readonly expanded: boolean;
  readonly isActive: boolean;
  readonly isFolderRow: boolean;
  readonly navigationParent?: string | undefined;
  readonly activeCandidateThreadKey: string | null;
  readonly providerEntryByInstanceId: ReadonlyMap<string, SidebarProviderEntry>;
  readonly onToggleExpand: (arenaKey: string) => void;
  readonly onOpenArena: (
    environmentId: EnvironmentId,
    arenaId: SidebarArenaGroup["arena"]["id"],
  ) => void;
  readonly onOpenCandidate: (threadRef: ScopedThreadRef) => void;
  readonly onContextMenu: (
    group: SidebarArenaGroup,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}

export const SidebarArenaRow = memo(function SidebarArenaRow(props: SidebarArenaRowProps) {
  const gt = useGT();
  const { group, expanded } = props;
  const { arena, candidates } = group;
  const { setNodeRef, transform, transition } = useSortable({
    id: props.sortableId,
    disabled: SIDEBAR_SORTABLE_DRAG_DISABLED,
    animateLayoutChanges: animateSidebarLayoutChanges,
  });
  const shellsById = new Map<ThreadId, EnvironmentThreadShell | null>();
  for (const item of candidates) {
    shellsById.set(item.candidate.threadId, item.thread);
  }
  const phase = arenaPhase(arena, shellsById);
  const completed = arenaCompletedCount(arena, shellsById);
  const winner = arena.candidates.find((candidate) => candidate.threadId === arena.winnerThreadId);

  const statusText =
    phase === "waiting"
      ? gt("Needs you")
      : phase === "decided" && winner
        ? gt("Kept {ordinal}", {
            ordinal: candidateOrdinal(
              arena.candidates.findIndex((c) => c.threadId === winner.threadId),
            ),
          })
        : phase === "archived"
          ? gt("Archived")
          : gt("{completed}/{total}", {
              completed,
              total: arena.candidates.length,
            });

  const handleKeyDown = (event: ReactKeyboardEvent) => {
    if ((event.target as HTMLElement).closest("button[data-arena-expand]")) return;
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      props.onContextMenu(group, { x: rect.left, y: rect.bottom }, "keyboard");
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      props.onOpenArena(group.environmentId, arena.id);
    }
  };

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        visibility: transform?.scaleY === 0 ? ("hidden" as const) : undefined,
      }}
      className="list-none"
      data-sidebar-arena={group.arenaKey}
    >
      <div
        role="button"
        tabIndex={0}
        data-sidebar-row={group.arenaKey}
        data-sidebar-parent={props.navigationParent}
        aria-expanded={expanded}
        aria-current={props.isActive ? "page" : undefined}
        onClick={() => props.onOpenArena(group.environmentId, arena.id)}
        onKeyDown={handleKeyDown}
        onContextMenu={(event: ReactMouseEvent) => {
          event.preventDefault();
          props.onContextMenu(
            group,
            { x: event.clientX, y: event.clientY },
            contextMenuSourceOf(event),
          );
        }}
        className={cn(
          "group/sidebar-row relative flex h-9 w-full cursor-pointer items-center gap-1.5 rounded-(--control-radius) px-2 text-left outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          props.isFolderRow && "ps-3",
          props.isActive
            ? "bg-sidebar-row-active text-sidebar-foreground"
            : "bg-transparent text-sidebar-foreground hover:bg-sidebar-row-hover",
          phase === "archived" && "opacity-75",
        )}
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                data-arena-expand="true"
                aria-label={
                  expanded ? gt("Collapse arena candidates") : gt("Expand arena candidates")
                }
                onClick={(event) => {
                  event.stopPropagation();
                  props.onToggleExpand(group.arenaKey);
                }}
                className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
              />
            }
          >
            <ChevronRightIcon
              className={cn("size-3.5 transition-transform", expanded && "rotate-90")}
            />
          </TooltipTrigger>
          <TooltipPopup side="top">{expanded ? gt("Hide models") : gt("Show models")}</TooltipPopup>
        </Tooltip>

        <TrophyIcon
          className={cn(
            "size-3.5 shrink-0",
            phase === "decided" || props.isActive ? "text-primary" : "text-muted-foreground",
          )}
          aria-hidden="true"
        />

        <span className="min-w-0 flex-1 truncate text-sm font-medium">{arena.title}</span>

        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className={cn("size-1.5 shrink-0 rounded-full", PHASE_DOT_CLASS[phase])} />
          <span className="tabular-nums">{statusText}</span>
        </span>
      </div>

      {expanded ? (
        <ul
          className={cn(
            "mt-0.5 flex flex-col gap-px border-l border-sidebar-border/70 ps-2",
            props.isFolderRow ? "ms-5" : "ms-4",
          )}
        >
          {candidates.map((item) => (
            <SidebarArenaCandidateRow
              key={item.threadKey}
              item={item}
              arena={arena}
              arenaKey={group.arenaKey}
              environmentId={group.environmentId}
              isActive={props.activeCandidateThreadKey === item.threadKey}
              providerEntry={
                props.providerEntryByInstanceId.get(item.candidate.modelSelection.instanceId) ??
                null
              }
              onOpen={() =>
                props.onOpenCandidate(scopeThreadRef(group.environmentId, item.candidate.threadId))
              }
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
});

function SidebarArenaCandidateRow({
  item,
  arena,
  arenaKey,
  isActive,
  providerEntry,
  onOpen,
}: {
  readonly item: SidebarArenaCandidateItem;
  readonly arena: SidebarArenaGroup["arena"];
  readonly arenaKey: string;
  readonly environmentId: EnvironmentId;
  readonly isActive: boolean;
  readonly providerEntry: SidebarProviderEntry | null;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const state = candidateState(item.thread);
  const isWinner = item.candidate.threadId === arena.winnerThreadId;
  const isArchived = item.thread === null || item.thread.archivedAt !== null;

  const stateBadge =
    state === "running" || state === "preparing" || state === "queued"
      ? gt("Running")
      : state === "waiting"
        ? gt("Needs you")
        : state === "failed"
          ? gt("Failed")
          : state === "stopped"
            ? gt("Stopped")
            : isArchived
              ? gt("Archived")
              : null;

  return (
    <li className="list-none">
      <button
        type="button"
        data-sidebar-row={item.threadKey}
        data-sidebar-parent={arenaKey}
        aria-current={isActive ? "page" : undefined}
        onClick={onOpen}
        className={cn(
          "flex h-7.5 w-full cursor-pointer items-center gap-1.5 rounded-(--control-radius) px-2 text-left text-xs outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          isActive
            ? "bg-sidebar-row-active text-sidebar-foreground font-medium"
            : "text-sidebar-foreground/85 hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
          isArchived && !isActive && "opacity-60",
        )}
      >
        <span className="w-3.5 shrink-0 font-mono text-2xs text-muted-foreground">
          {candidateOrdinal(item.index)}
        </span>
        {providerEntry ? (
          <ProviderInstanceIcon
            driverKind={providerEntry.driverKind}
            displayName={providerEntry.displayName}
            accentColor={providerEntry.accentColor}
            acpRegistryAgentId={providerEntry.acpRegistryAgentId}
            acpRegistryIconUrl={providerEntry.acpRegistryIconUrl}
            className="size-3.5 shrink-0"
            iconClassName="size-3.5"
          />
        ) : null}
        <span className="min-w-0 flex-1 truncate">{item.candidate.label}</span>
        {isWinner ? (
          <TrophyIcon className="size-3 shrink-0 text-primary" aria-label={gt("Kept")} />
        ) : null}
        {stateBadge ? (
          <span
            className={cn(
              "shrink-0 text-2xs",
              state === "waiting"
                ? "text-warning-foreground"
                : state === "failed"
                  ? "text-error-foreground"
                  : state === "running" || state === "preparing"
                    ? "text-info-foreground"
                    : "text-muted-foreground",
            )}
          >
            {stateBadge}
          </span>
        ) : null}
      </button>
    </li>
  );
}
