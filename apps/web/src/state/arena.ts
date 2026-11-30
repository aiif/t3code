import { createArenaEnvironmentAtoms } from "@t3tools/client-runtime/state/arena";
import { useAtomValue } from "@effect/atom-react";
import type { ArenaId, ArenaSummary, EnvironmentId } from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";

import { connectionAtomRuntime } from "../connection/runtime";
import { environmentPresentations } from "./presentation";
import { useEnvironmentQuery } from "./query";
import { environmentSession } from "./session";

const arenaEnvironment = createArenaEnvironmentAtoms(connectionAtomRuntime);

export { arenaEnvironment };

function arenaListAtom(environmentId: EnvironmentId) {
  return arenaEnvironment.list({ environmentId, input: { includeArchived: true } });
}

const allEnvironmentsArenasAtom = Atom.make((get) => {
  const configs = get(environmentPresentations.serverConfigsAtom);
  const byEnvironment = new Map<EnvironmentId, ReadonlyArray<ArenaSummary>>();
  for (const [environmentId, config] of configs) {
    if (config.environment.capabilities.arena !== true) continue;
    const session = AsyncResult.getOrElse(
      get(environmentSession.sessionStateAtom(environmentId)),
      () => null,
    );
    if (session?.personalGuest === true) continue;
    const arenas = AsyncResult.getOrElse(get(arenaListAtom(environmentId)), () => null)?.arenas;
    if (arenas && arenas.length > 0) {
      byEnvironment.set(environmentId, arenas);
    }
  }
  return byEnvironment;
}).pipe(Atom.withLabel("all-environments-arenas"));

export function useAllEnvironmentsArenas(): ReadonlyMap<
  EnvironmentId,
  ReadonlyArray<ArenaSummary>
> {
  return useAtomValue(allEnvironmentsArenasAtom);
}

export function useArenaList(environmentId: EnvironmentId | null) {
  return useEnvironmentQuery(environmentId === null ? null : arenaListAtom(environmentId));
}

export function useArenaDetail(environmentId: EnvironmentId | null, arenaId: ArenaId | null) {
  return useEnvironmentQuery(
    environmentId === null || arenaId === null
      ? null
      : arenaEnvironment.detail({ environmentId, input: { arenaId } }),
  );
}
