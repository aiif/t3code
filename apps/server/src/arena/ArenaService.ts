import {
  ARENA_ID_PATTERN,
  AgentId,
  ArenaError,
  ArenaId,
  ModelSelection,
  NonNegativeInt,
  ProjectId,
  ProviderInteractionMode,
  RuntimeMode,
  ThreadId,
  TrimmedNonEmptyString,
  arenaPromptPreview,
  type Arena,
  type ArenaCandidate,
  type ArenaCreateInput,
  type ArenaDecideInput,
  type ArenaDeleteInput,
  type ArenaGetInput,
  type ArenaListInput,
  type ArenaSetArchivedInput,
  type ArenaSubscribeInput,
  type ArenaSummary,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as SqlSchema from "effect/sql/SqlSchema";
import * as Stream from "effect/Stream";

import * as ProjectService from "../project/ProjectService.ts";

const ArenaRow = Schema.Struct({
  id: ArenaId,
  projectId: ProjectId,
  title: TrimmedNonEmptyString,
  prompt: Schema.String,
  baseRef: Schema.NullOr(TrimmedNonEmptyString),
  runtimeMode: Schema.NullOr(RuntimeMode),
  interactionMode: Schema.NullOr(ProviderInteractionMode),
  winnerThreadId: Schema.NullOr(ThreadId),
  archivedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  decidedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  createdAt: Schema.DateTimeUtcFromString,
  updatedAt: Schema.DateTimeUtcFromString,
});
type ArenaRow = typeof ArenaRow.Type;

const CandidateRow = Schema.Struct({
  arenaId: ArenaId,
  threadId: ThreadId,
  modelSelection: Schema.fromJsonString(ModelSelection),
  label: TrimmedNonEmptyString,
  agentId: Schema.NullOr(AgentId),
  sortOrder: NonNegativeInt,
});
type CandidateRow = typeof CandidateRow.Type;

const encodeModelSelection = Schema.encodeSync(Schema.fromJsonString(ModelSelection));

const arenaError = (
  operation: ArenaError["operation"],
  message: string,
  options: { readonly arenaId?: ArenaId; readonly cause?: unknown } = {},
) =>
  new ArenaError({
    operation,
    message,
    ...(options.arenaId === undefined ? {} : { arenaId: options.arenaId }),
    ...(options.cause === undefined ? {} : { cause: options.cause }),
  });

const storeFailure =
  (operation: ArenaError["operation"], message: string, arenaId?: ArenaId) => (cause: unknown) =>
    arenaError(operation, message, {
      ...(arenaId === undefined ? {} : { arenaId }),
      cause,
    });

const rowToCandidate = (row: CandidateRow): ArenaCandidate => ({
  threadId: row.threadId,
  modelSelection: row.modelSelection,
  label: row.label,
  ...(row.agentId === null ? {} : { agentId: row.agentId }),
  sortOrder: row.sortOrder,
});

const rowToSummary = (row: ArenaRow, candidates: ReadonlyArray<ArenaCandidate>): ArenaSummary => ({
  id: row.id,
  projectId: row.projectId,
  title: row.title,
  promptPreview: arenaPromptPreview(row.prompt),
  baseRef: row.baseRef,
  winnerThreadId: row.winnerThreadId,
  archivedAt: row.archivedAt,
  decidedAt: row.decidedAt,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  candidates: [...candidates].sort((left, right) => left.sortOrder - right.sortOrder),
});

const rowToArena = (row: ArenaRow, candidates: ReadonlyArray<ArenaCandidate>): Arena => ({
  ...rowToSummary(row, candidates),
  prompt: row.prompt,
});

const iso = (value: DateTime.DateTime): string => DateTime.formatIso(value);

export class ArenaService extends Context.Service<
  ArenaService,
  {
    readonly list: (
      input: ArenaListInput,
    ) => Effect.Effect<{ readonly arenas: ReadonlyArray<ArenaSummary> }, ArenaError>;
    readonly get: (input: ArenaGetInput) => Effect.Effect<Arena, ArenaError>;
    readonly create: (input: ArenaCreateInput) => Effect.Effect<Arena, ArenaError>;
    readonly decide: (input: ArenaDecideInput) => Effect.Effect<Arena, ArenaError>;
    readonly setArchived: (input: ArenaSetArchivedInput) => Effect.Effect<Arena, ArenaError>;
    readonly delete: (input: ArenaDeleteInput) => Effect.Effect<void, ArenaError>;
    readonly subscribe: (
      input: ArenaSubscribeInput,
    ) => Stream.Stream<{ readonly arenas: ReadonlyArray<ArenaSummary> }, ArenaError>;
  }
>()("t3/arena/ArenaService") {}

const ARENA_LIST_LIMIT = 50;

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const projects = yield* ProjectService.ProjectService;
  const changes = yield* PubSub.sliding<void>(1);

  const candidateRows = Effect.fn("ArenaService.candidateRows")(function* (
    arenaIds: ReadonlyArray<ArenaId>,
    operation: ArenaError["operation"],
  ) {
    if (arenaIds.length === 0) return [] as ReadonlyArray<CandidateRow>;
    return yield* SqlSchema.findAll({
      Request: Schema.Array(ArenaId),
      Result: CandidateRow,
      execute: (ids) => sql`
        SELECT
          arena_id AS "arenaId",
          thread_id AS "threadId",
          model_selection_json AS "modelSelection",
          label,
          agent_id AS "agentId",
          sort_order AS "sortOrder"
        FROM arena_candidates
        WHERE arena_id IN ${sql.in([...ids])}
        ORDER BY arena_id ASC, sort_order ASC
      `,
    })([...arenaIds]).pipe(
      Effect.mapError(storeFailure(operation, "Could not read the arena's candidates.")),
    );
  });

  const arenaRows = Effect.fn("ArenaService.arenaRows")(function* (input: ArenaListInput) {
    return yield* SqlSchema.findAll({
      Request: Schema.Struct({
        projectId: Schema.NullOr(ProjectId),
        includeArchived: Schema.Boolean,
        limit: Schema.Int,
      }),
      Result: ArenaRow,
      execute: (request) => sql`
        SELECT
          id,
          project_id AS "projectId",
          title,
          prompt,
          base_ref AS "baseRef",
          runtime_mode AS "runtimeMode",
          interaction_mode AS "interactionMode",
          winner_thread_id AS "winnerThreadId",
          archived_at AS "archivedAt",
          decided_at AS "decidedAt",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM arenas
        WHERE (${request.projectId} IS NULL OR project_id = ${request.projectId})
          AND (${request.includeArchived ? 1 : 0} = 1 OR archived_at IS NULL)
        ORDER BY updated_at DESC, id DESC
        LIMIT ${request.limit}
      `,
    })({
      projectId: input.projectId ?? null,
      includeArchived: input.includeArchived ?? false,
      limit: input.limit ?? ARENA_LIST_LIMIT,
    }).pipe(Effect.mapError(storeFailure("list", "Could not read arenas.")));
  });

  const load = Effect.fn("ArenaService.load")(function* (
    arenaId: ArenaId,
    operation: ArenaError["operation"],
  ) {
    const rows = yield* SqlSchema.findAll({
      Request: ArenaId,
      Result: ArenaRow,
      execute: (id) => sql`
        SELECT
          id,
          project_id AS "projectId",
          title,
          prompt,
          base_ref AS "baseRef",
          runtime_mode AS "runtimeMode",
          interaction_mode AS "interactionMode",
          winner_thread_id AS "winnerThreadId",
          archived_at AS "archivedAt",
          decided_at AS "decidedAt",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM arenas
        WHERE id = ${id}
      `,
    })(arenaId).pipe(
      Effect.mapError(storeFailure(operation, "Could not read the arena.", arenaId)),
    );
    const row = rows[0];
    if (row === undefined) return null;
    const candidates = yield* candidateRows([arenaId], operation);
    return { row, candidates } satisfies {
      readonly row: ArenaRow;
      readonly candidates: ReadonlyArray<CandidateRow>;
    };
  });

  const notify = PubSub.publish(changes, undefined).pipe(Effect.asVoid);

  const list: ArenaService["Service"]["list"] = Effect.fn("ArenaService.list")(function* (input) {
    const rows = yield* arenaRows(input);
    const candidates = yield* candidateRows(
      rows.map((row) => row.id),
      "list",
    );
    const byArena = new Map<ArenaId, ArenaCandidate[]>();
    for (const candidate of candidates) {
      const bucket = byArena.get(candidate.arenaId) ?? [];
      bucket.push(rowToCandidate(candidate));
      byArena.set(candidate.arenaId, bucket);
    }
    return {
      arenas: rows.map((row) => rowToSummary(row, byArena.get(row.id) ?? [])),
    };
  });

  const get: ArenaService["Service"]["get"] = Effect.fn("ArenaService.get")(function* (input) {
    const loaded = yield* load(input.arenaId, "get");
    if (loaded === null)
      return yield* arenaError("get", "That arena no longer exists.", {
        arenaId: input.arenaId,
      });
    return rowToArena(loaded.row, loaded.candidates.map(rowToCandidate));
  });

  const create: ArenaService["Service"]["create"] = Effect.fn("ArenaService.create")(
    function* (input) {
      if (!ARENA_ID_PATTERN.test(input.arenaId)) {
        return yield* arenaError("create", "That arena id is not valid.", {
          arenaId: input.arenaId,
        });
      }
      const project = yield* projects
        .getById(input.projectId)
        .pipe(
          Effect.mapError(storeFailure("create", "Could not read the project.", input.arenaId)),
        );
      if (Option.isNone(project)) {
        return yield* arenaError("create", "That project no longer exists.", {
          arenaId: input.arenaId,
        });
      }

      const threadIds = input.candidates.map((candidate) => candidate.threadId);
      if (new Set(threadIds).size !== threadIds.length) {
        return yield* arenaError("create", "An arena cannot list the same thread twice.", {
          arenaId: input.arenaId,
        });
      }
      const occupied = yield* SqlSchema.findAll({
        Request: Schema.Array(ThreadId),
        Result: Schema.Struct({ arenaId: ArenaId, threadId: ThreadId }),
        execute: (ids) => sql`
          SELECT arena_id AS "arenaId", thread_id AS "threadId"
          FROM arena_candidates
          WHERE thread_id IN ${sql.in([...ids])}
        `,
      })(threadIds).pipe(
        Effect.mapError(
          storeFailure("create", "Could not check the arena's threads.", input.arenaId),
        ),
      );
      const conflict = occupied.find((row) => row.arenaId !== input.arenaId);
      if (conflict !== undefined) {
        return yield* arenaError("create", "A thread already belongs to another arena.", {
          arenaId: input.arenaId,
        });
      }

      const now = iso(yield* DateTime.now);
      yield* sql
        .withTransaction(
          Effect.gen(function* () {
            yield* sql`
              INSERT INTO arenas (
                id, project_id, title, prompt, base_ref, runtime_mode, interaction_mode,
                winner_thread_id, archived_at, decided_at, created_at, updated_at
              )
              VALUES (
                ${input.arenaId}, ${input.projectId}, ${input.title}, ${input.prompt},
                ${input.baseRef}, ${input.runtimeMode ?? null}, ${input.interactionMode ?? null},
                NULL, NULL, NULL, ${now}, ${now}
              )
              ON CONFLICT (id) DO NOTHING
            `;
            for (const candidate of input.candidates) {
              yield* sql`
                INSERT INTO arena_candidates (
                  arena_id, thread_id, model_selection_json, label, agent_id, sort_order
                )
                VALUES (
                  ${input.arenaId}, ${candidate.threadId},
                  ${encodeModelSelection(candidate.modelSelection)}, ${candidate.label},
                  ${candidate.agentId ?? null}, ${candidate.sortOrder}
                )
                ON CONFLICT (arena_id, thread_id) DO NOTHING
              `;
            }
          }),
        )
        .pipe(Effect.mapError(storeFailure("create", "Could not save the arena.", input.arenaId)));

      const loaded = yield* load(input.arenaId, "create");
      if (loaded === null) {
        return yield* arenaError("create", "Could not read the saved arena.", {
          arenaId: input.arenaId,
        });
      }
      yield* notify;
      return rowToArena(loaded.row, loaded.candidates.map(rowToCandidate));
    },
  );

  const decide: ArenaService["Service"]["decide"] = Effect.fn("ArenaService.decide")(
    function* (input) {
      const loaded = yield* load(input.arenaId, "decide");
      if (loaded === null) {
        return yield* arenaError("decide", "That arena no longer exists.", {
          arenaId: input.arenaId,
        });
      }
      if (
        input.winnerThreadId !== null &&
        !loaded.candidates.some((candidate) => candidate.threadId === input.winnerThreadId)
      ) {
        return yield* arenaError("decide", "That thread is not part of this arena.", {
          arenaId: input.arenaId,
        });
      }
      const now = iso(yield* DateTime.now);
      yield* sql`
        UPDATE arenas
        SET winner_thread_id = ${input.winnerThreadId},
          decided_at = ${input.winnerThreadId === null ? null : now},
          updated_at = ${now}
        WHERE id = ${input.arenaId}
      `.pipe(
        Effect.mapError(storeFailure("decide", "Could not save the decision.", input.arenaId)),
      );
      const updated = yield* load(input.arenaId, "decide");
      if (updated === null) {
        return yield* arenaError("decide", "Could not read the updated arena.", {
          arenaId: input.arenaId,
        });
      }
      yield* notify;
      return rowToArena(updated.row, updated.candidates.map(rowToCandidate));
    },
  );

  const setArchived: ArenaService["Service"]["setArchived"] = Effect.fn("ArenaService.setArchived")(
    function* (input) {
      const loaded = yield* load(input.arenaId, "archive");
      if (loaded === null) {
        return yield* arenaError("archive", "That arena no longer exists.", {
          arenaId: input.arenaId,
        });
      }
      const now = iso(yield* DateTime.now);
      yield* sql`
      UPDATE arenas
      SET archived_at = ${input.archived ? now : null}, updated_at = ${now}
      WHERE id = ${input.arenaId}
    `.pipe(Effect.mapError(storeFailure("archive", "Could not archive the arena.", input.arenaId)));
      const updated = yield* load(input.arenaId, "archive");
      if (updated === null) {
        return yield* arenaError("archive", "Could not read the updated arena.", {
          arenaId: input.arenaId,
        });
      }
      yield* notify;
      return rowToArena(updated.row, updated.candidates.map(rowToCandidate));
    },
  );

  const remove: ArenaService["Service"]["delete"] = Effect.fn("ArenaService.delete")(
    function* (input) {
      yield* sql
        .withTransaction(
          Effect.gen(function* () {
            yield* sql`DELETE FROM arena_candidates WHERE arena_id = ${input.arenaId}`;
            yield* sql`DELETE FROM arenas WHERE id = ${input.arenaId}`;
          }),
        )
        .pipe(
          Effect.mapError(storeFailure("delete", "Could not delete the arena.", input.arenaId)),
        );
      yield* notify;
    },
  );

  const subscribe: ArenaService["Service"]["subscribe"] = (input) =>
    Stream.unwrap(
      Effect.gen(function* () {
        // Subscribe before the first read so a change between them is not lost.
        const subscription = yield* PubSub.subscribe(changes);
        return Stream.concat(
          Stream.fromEffect(list(input)),
          Stream.fromSubscription(subscription).pipe(Stream.mapEffect(() => list(input))),
        );
      }),
    );

  return {
    list,
    get,
    create,
    decide,
    setArchived,
    delete: remove,
    subscribe,
  };
});

export const layer = Layer.effect(ArenaService, make);
