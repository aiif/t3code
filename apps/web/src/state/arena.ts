import { createArenaEnvironmentAtoms } from "@t3tools/client-runtime/state/arena";
import type { ArenaId, EnvironmentId } from "@t3tools/contracts";

import { connectionAtomRuntime } from "../connection/runtime";
import { useEnvironment } from "./environments";
import { useEnvironmentQuery } from "./query";

const arenaEnvironment = createArenaEnvironmentAtoms(connectionAtomRuntime);

export { arenaEnvironment };

function arenaListAtom(environmentId: EnvironmentId) {
  return arenaEnvironment.list({ environmentId, input: { includeArchived: true } });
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

/** Whether the connected server serves arena.*; older servers hide the whole surface. */
export function useArenaSupported(environmentId: EnvironmentId | null) {
  const environment = useEnvironment(environmentId);
  return environment?.serverConfig?.environment.capabilities.arena === true;
}
