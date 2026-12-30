import type { EnvironmentThreadShell } from "./models.ts";
import { adjacentGroupMembers } from "./threadGroups.ts";
import { isThreadWorking } from "./threadInbox.ts";
import {
  hasUnseenCompletion,
  resolveThreadRequest,
  type ThreadListStatusInput,
  type ThreadUnseenCompletionInput,
} from "./threadStatus.ts";

type ActiveStatusInput = Parameters<typeof isThreadWorking>[0] &
  Omit<ThreadListStatusInput, "source"> &
  Omit<ThreadUnseenCompletionInput, "source"> & {
    readonly source?:
      | (Pick<EnvironmentThreadShell["source"], "pendingRuntimeRequest"> &
          Partial<Pick<EnvironmentThreadShell["source"], "latestRunQuiet">>)
      | undefined;
  };

export type ActiveStatusRow = Partial<ActiveStatusInput> &
  Partial<Pick<EnvironmentThreadShell, "group">>;

const DONE = 0;
const WORKING = 1;
const REST = 2;

/**
 * Where Active lists a thread while the Working section is off: Done, then working, then the
 * rest. The connection is ignored, so a reconnect does not move rows. A group keeps its place.
 */
export function personalActiveStatusTier(row: ActiveStatusRow): number {
  if (row.group || row.runtime === undefined || row.latestRun === undefined) return REST;
  const thread = row as ActiveStatusInput;
  if (isThreadWorking(thread)) return WORKING;
  return resolveThreadRequest(thread) === null &&
    thread.runtime?.status !== "failed" &&
    hasUnseenCompletion(thread)
    ? DONE
    : REST;
}

/** Groups first, then ungrouped threads by status. Threads with one status keep their order. */
export function personalActiveStatusOrder<T extends ActiveStatusRow>(
  threads: readonly T[],
): readonly T[] {
  const listed = adjacentGroupMembers(threads, true);
  const done: T[] = [];
  const working: T[] = [];
  for (const thread of listed) {
    const tier = personalActiveStatusTier(thread);
    if (tier === DONE) done.push(thread);
    else if (tier === WORKING) working.push(thread);
  }
  if (done.length + working.length === 0) return listed;
  const promoted = new Set([...done, ...working]);
  return [
    ...listed.filter((thread) => thread.group),
    ...done,
    ...working,
    ...listed.filter((thread) => !thread.group && !promoted.has(thread)),
  ];
}

interface ActiveDropTarget {
  readonly section: string;
  readonly group: string | null;
  readonly activeOrder: readonly string[];
  readonly bounds?: { readonly before: string | null; readonly after: string | null };
}

/**
 * Keeps a drop in Active inside the dropped thread's status. Order keys only increase within one
 * status, so a neighbor with another status cannot bound the new key.
 */
export function personalActiveDropTarget<T extends ActiveDropTarget>(
  target: T,
  activeKey: string,
  threadByKey: ReadonlyMap<string, ActiveStatusRow>,
): T & { readonly activePeers?: readonly string[] } {
  if (target.section !== "active" || target.group !== null) return target;
  const rows = target.activeOrder.map((key) => {
    const row = threadByKey.get(key) ?? {};
    // The drop takes the thread out of its group.
    return { ...row, key, ...(key === activeKey ? { group: null } : {}) };
  });
  const loose = rows.filter((row) => !row.group);
  const tiers = new Map(loose.map((row) => [row.key, personalActiveStatusTier(row)]));
  if (new Set(tiers.values()).size < 2) return target;
  const activePeers = loose
    .map((row) => row.key)
    .filter((key) => tiers.get(key) === tiers.get(activeKey));
  const at = activePeers.indexOf(activeKey);
  return {
    ...target,
    activeOrder: personalActiveStatusOrder(rows).map((row) => row.key),
    activePeers,
    ...(target.bounds
      ? { bounds: { before: activePeers[at - 1] ?? null, after: activePeers[at + 1] ?? null } }
      : {}),
  };
}
