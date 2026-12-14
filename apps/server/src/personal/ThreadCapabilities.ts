import {
  PersonalThreadCapabilitiesError,
  type PersonalThreadCapabilities,
  type PersonalThreadCapabilitiesInput,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import * as ProviderSessionManager from "../orchestration-v2/ProviderSessionManager.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";

/** Asks a thread's running provider session what it loaded. Never starts a session. */
export class ThreadCapabilities extends Context.Service<
  ThreadCapabilities,
  {
    readonly get: (
      input: PersonalThreadCapabilitiesInput,
    ) => Effect.Effect<PersonalThreadCapabilities, PersonalThreadCapabilitiesError>;
  }
>()("t3/personal/ThreadCapabilities") {}

const make = Effect.gen(function* () {
  const threadManagement = yield* ThreadManagementService.ThreadManagementService;
  const providerSessions = yield* ProviderSessionManager.ProviderSessionManagerV2;

  const get = Effect.fn("ThreadCapabilities.get")(
    function* (input: PersonalThreadCapabilitiesInput) {
      const checkedAt = DateTime.formatIso(yield* DateTime.now);
      const empty = (session: PersonalThreadCapabilities["session"]) =>
        ({ session, mcpServers: [], checkedAt }) satisfies PersonalThreadCapabilities;
      const records = yield* threadManagement.getThreadRecords(input.threadId, ["providerThreads"]);
      const providerThread = records.providerThreads.find(
        (candidate) => candidate.id === records.thread.activeProviderThreadId,
      );
      if (providerThread?.providerSessionId == null) return empty("stopped");
      const runtime = Option.getOrUndefined(
        yield* providerSessions.get(providerThread.providerSessionId),
      );
      if (runtime === undefined) return empty("stopped");
      if (runtime.liveCapabilities === undefined) return empty("unsupported");
      const live = yield* runtime
        .liveCapabilities({ providerThread })
        .pipe(Effect.catchTags({ ProviderAdapterSessionStoppedError: () => Effect.succeed(null) }));
      if (live === null) return empty("stopped");
      return { ...live, session: "live", checkedAt } satisfies PersonalThreadCapabilities;
    },
    (effect, input) =>
      effect.pipe(
        Effect.catch((cause) =>
          Effect.logWarning("thread-capabilities.failed", {
            threadId: input.threadId,
            cause:
              typeof cause === "object" && cause !== null && "_tag" in cause
                ? cause._tag
                : "unknown",
          }).pipe(
            Effect.andThen(
              Effect.fail(
                new PersonalThreadCapabilitiesError({
                  threadId: input.threadId,
                  detail: "The agent session didn't report its skills and MCP servers.",
                }),
              ),
            ),
          ),
        ),
      ),
  );

  return ThreadCapabilities.of({ get });
});

export const layer = Layer.effect(ThreadCapabilities, make);
