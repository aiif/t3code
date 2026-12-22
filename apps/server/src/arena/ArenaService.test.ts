// oxlint-disable t3code/no-mock-soup-in-tests -- legacy fork copy/test patterns kept during upstream sync; follow-up cleanup
import { assert, it } from "@effect/vitest";
import {
  ArenaId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  type ArenaCreateInput,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Deferred from "effect/Deferred";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ProjectService from "../project/ProjectService.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ArenaService from "./ArenaService.ts";

const projectId = ProjectId.make("project:arena");
const modelSelection = {
  instanceId: ProviderInstanceId.make("codex"),
  model: "gpt-5.4",
} as const;

const createInput = (overrides: Partial<ArenaCreateInput> = {}): ArenaCreateInput => ({
  arenaId: ArenaId.make("arena:one"),
  projectId,
  title: "Fix the coupon test",
  prompt: "Fix the failing coupon test and do not change the test.",
  baseRef: "main",
  runtimeMode: "full-access",
  interactionMode: "default",
  candidates: [
    {
      threadId: ThreadId.make("thread:codex"),
      modelSelection,
      label: "Codex · GPT-5.4",
      sortOrder: 0,
    },
    {
      threadId: ThreadId.make("thread:claude"),
      modelSelection: {
        instanceId: ProviderInstanceId.make("claude"),
        model: "opus-5",
      },
      label: "Claude · Opus 5",
      sortOrder: 1,
    },
  ],
  ...overrides,
});

const availableProject = Layer.mock(ProjectService.ProjectService)({
  getById: () => Effect.succeedSome({ id: projectId } as never),
});

const layer = ArenaService.layer.pipe(
  Layer.provide(availableProject),
  Layer.provide(SqlitePersistence.layerMemory),
);

const provide = <A, E>(effect: Effect.Effect<A, E, ArenaService.ArenaService>) =>
  effect.pipe(Effect.provide(layer));

it.effect("creates an arena once and lists it with its candidates", () =>
  provide(
    Effect.gen(function* () {
      const arenas = yield* ArenaService.ArenaService;
      const created = yield* arenas.create(createInput());
      assert.equal(created.id, "arena:one");
      assert.equal(created.candidates.length, 2);
      assert.equal(created.candidates[0]?.threadId, "thread:codex");
      assert.equal(created.candidates[1]?.label, "Claude · Opus 5");
      assert.equal(created.winnerThreadId, null);
      assert.equal(created.decidedAt, null);

      // A resend after a lost socket returns the same record, not a second one.
      const again = yield* arenas.create(createInput());
      assert.equal(again.id, "arena:one");
      const listed = yield* arenas.list({});
      assert.lengthOf(listed.arenas, 1);
      assert.equal(listed.arenas[0]?.promptPreview, createInput().prompt);
      assert.lengthOf(listed.arenas[0]?.candidates ?? [], 2);

      const detail = yield* arenas.get({ arenaId: created.id });
      assert.equal(detail.prompt, createInput().prompt);
    }),
  ),
);

it.effect("refuses a thread that already belongs to another arena", () =>
  provide(
    Effect.gen(function* () {
      const arenas = yield* ArenaService.ArenaService;
      yield* arenas.create(createInput());
      const failure = yield* arenas
        .create(
          createInput({
            arenaId: ArenaId.make("arena:two"),
            candidates: [
              {
                threadId: ThreadId.make("thread:codex"),
                modelSelection,
                label: "Codex · GPT-5.4",
                sortOrder: 0,
              },
              {
                threadId: ThreadId.make("thread:other"),
                modelSelection,
                label: "Codex · GPT-5.4",
                sortOrder: 1,
              },
            ],
          }),
        )
        .pipe(Effect.flip);
      assert.equal(failure.message, "A thread already belongs to another arena.");
    }),
  ),
);

it.effect("decides, clears, and archives without touching threads", () =>
  provide(
    Effect.gen(function* () {
      const arenas = yield* ArenaService.ArenaService;
      yield* arenas.create(createInput());
      const decided = yield* arenas.decide({
        arenaId: ArenaId.make("arena:one"),
        winnerThreadId: ThreadId.make("thread:claude"),
      });
      assert.equal(decided.winnerThreadId, "thread:claude");
      assert.notEqual(decided.decidedAt, null);

      const invalid = yield* arenas
        .decide({
          arenaId: ArenaId.make("arena:one"),
          winnerThreadId: ThreadId.make("thread:outsider"),
        })
        .pipe(Effect.flip);
      assert.equal(invalid.message, "That thread is not part of this arena.");

      const cleared = yield* arenas.decide({
        arenaId: ArenaId.make("arena:one"),
        winnerThreadId: null,
      });
      assert.equal(cleared.winnerThreadId, null);
      assert.equal(cleared.decidedAt, null);

      yield* arenas.setArchived({ arenaId: ArenaId.make("arena:one"), archived: true });
      assert.lengthOf((yield* arenas.list({})).arenas, 0);
      assert.lengthOf((yield* arenas.list({ includeArchived: true })).arenas, 1);
      yield* arenas.setArchived({ arenaId: ArenaId.make("arena:one"), archived: false });
      assert.lengthOf((yield* arenas.list({})).arenas, 1);
    }),
  ),
);

it.effect("subscribes to the current list and every change", () =>
  provide(
    Effect.gen(function* () {
      const arenas = yield* ArenaService.ArenaService;
      const first = yield* Deferred.make<void>();
      const second = yield* Deferred.make<number>();
      let emitted = false;
      yield* arenas.subscribe({}).pipe(
        Stream.take(2),
        Stream.runForEach(({ arenas: list }) => {
          if (!emitted) {
            emitted = true;
            return Deferred.succeed(first, undefined);
          }
          return Deferred.succeed(second, list.length);
        }),
        Effect.forkChild,
      );
      yield* Deferred.await(first);
      yield* arenas.create(createInput());
      assert.equal(yield* Deferred.await(second), 1);
    }),
  ),
);

it.effect("deletes only the arena record", () =>
  provide(
    Effect.gen(function* () {
      const arenas = yield* ArenaService.ArenaService;
      yield* arenas.create(createInput());
      yield* arenas.delete({ arenaId: ArenaId.make("arena:one") });
      assert.lengthOf((yield* arenas.list({ includeArchived: true })).arenas, 0);
      const failure = yield* arenas.get({ arenaId: ArenaId.make("arena:one") }).pipe(Effect.flip);
      assert.equal(failure.message, "That arena no longer exists.");
    }),
  ),
);
