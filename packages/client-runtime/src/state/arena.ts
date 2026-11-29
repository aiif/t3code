import { ARENA_WS_METHODS } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "./runtime.ts";

/**
 * Arenas are a small read model over thread ids. The list is a stream so a
 * decision made on one client appears on every client; the detail read only
 * carries the full prompt, which no mutation changes.
 */
export function createArenaEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const list = createEnvironmentRpcSubscriptionAtomFamily(runtime, {
    label: "environment-data:arena:list",
    tag: ARENA_WS_METHODS.subscribe,
  });
  const detail = createEnvironmentRpcQueryAtomFamily(runtime, {
    label: "environment-data:arena:detail",
    tag: ARENA_WS_METHODS.get,
    staleTimeMs: 60_000,
  });
  const create = createEnvironmentRpcCommand(runtime, {
    label: "environment-data:arena:create",
    tag: ARENA_WS_METHODS.create,
    concurrency: {
      mode: "singleFlight",
      key: ({ environmentId, input }) => `${environmentId}:${input.arenaId}`,
    },
  });
  const decide = createEnvironmentRpcCommand(runtime, {
    label: "environment-data:arena:decide",
    tag: ARENA_WS_METHODS.decide,
    concurrency: {
      mode: "serial",
      key: ({ environmentId, input }) => `${environmentId}:${input.arenaId}`,
    },
  });
  const setArchived = createEnvironmentRpcCommand(runtime, {
    label: "environment-data:arena:set-archived",
    tag: ARENA_WS_METHODS.setArchived,
    concurrency: {
      mode: "serial",
      key: ({ environmentId, input }) => `${environmentId}:${input.arenaId}`,
    },
  });
  const remove = createEnvironmentRpcCommand(runtime, {
    label: "environment-data:arena:delete",
    tag: ARENA_WS_METHODS.delete,
    concurrency: {
      mode: "serial",
      key: ({ environmentId, input }) => `${environmentId}:${input.arenaId}`,
    },
  });
  return { list, detail, create, decide, setArchived, delete: remove };
}
