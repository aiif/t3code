import * as Schema from "effect/Schema";

import { AgentId } from "./agentDefinition.ts";
import {
  NonNegativeInt,
  PositiveInt,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";
import { ProviderInteractionMode, RuntimeMode } from "./providerPolicy.ts";

export const ARENA_ID_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9._:-]{0,127}$/;

export const ArenaId = TrimmedNonEmptyString.check(Schema.isPattern(ARENA_ID_PATTERN)).pipe(
  Schema.brand("ArenaId"),
);
export type ArenaId = typeof ArenaId.Type;

/** A group of threads racing the same prompt in separate worktrees. */
export const ARENA_WS_METHODS = {
  list: "arena.list",
  get: "arena.get",
  create: "arena.create",
  decide: "arena.decide",
  setArchived: "arena.setArchived",
  delete: "arena.delete",
  subscribe: "arena.subscribe",
} as const;

export const ARENA_MAX_CANDIDATES = 8;
const ARENA_MIN_CANDIDATES = 2;

const ArenaTitle = TrimmedNonEmptyString.check(Schema.isMaxLength(200));
const ArenaCandidateLabel = TrimmedNonEmptyString.check(Schema.isMaxLength(160));
const ArenaPromptPreviewLength = 240;

/** One thread in an arena, with the provider/model it runs. */
export const ArenaCandidate = Schema.Struct({
  threadId: ThreadId,
  modelSelection: ModelSelection,
  /** What the client showed when it created the arena, so every client can name it. */
  label: ArenaCandidateLabel,
  agentId: Schema.optional(AgentId),
  sortOrder: NonNegativeInt,
});
export type ArenaCandidate = typeof ArenaCandidate.Type;

export const ArenaCandidateInput = ArenaCandidate;
export type ArenaCandidateInput = typeof ArenaCandidateInput.Type;

/** What a list can render without the full prompt or any diff. */
export const ArenaSummary = Schema.Struct({
  id: ArenaId,
  projectId: ProjectId,
  title: ArenaTitle,
  promptPreview: Schema.String,
  baseRef: Schema.NullOr(TrimmedNonEmptyString),
  winnerThreadId: Schema.NullOr(ThreadId),
  archivedAt: Schema.NullOr(Schema.DateTimeUtc),
  decidedAt: Schema.NullOr(Schema.DateTimeUtc),
  createdAt: Schema.DateTimeUtc,
  updatedAt: Schema.DateTimeUtc,
  candidates: Schema.Array(ArenaCandidate),
});
export type ArenaSummary = typeof ArenaSummary.Type;

export const Arena = Schema.Struct({
  ...ArenaSummary.fields,
  prompt: Schema.String,
});
export type Arena = typeof Arena.Type;

export const ArenaList = Schema.Struct({
  arenas: Schema.Array(ArenaSummary),
});
export type ArenaList = typeof ArenaList.Type;

export const ArenaListInput = Schema.Struct({
  projectId: Schema.optional(ProjectId),
  includeArchived: Schema.optional(Schema.Boolean),
  limit: Schema.optional(PositiveInt.check(Schema.isLessThanOrEqualTo(200))),
});
export type ArenaListInput = typeof ArenaListInput.Type;

export const ArenaGetInput = Schema.Struct({
  arenaId: ArenaId,
});
export type ArenaGetInput = typeof ArenaGetInput.Type;

export const ArenaCreateInput = Schema.Struct({
  /** The client chooses it so a resend after a socket loss returns the same arena. */
  arenaId: ArenaId,
  projectId: ProjectId,
  title: ArenaTitle,
  prompt: Schema.String,
  baseRef: Schema.NullOr(TrimmedNonEmptyString),
  runtimeMode: Schema.optional(RuntimeMode),
  interactionMode: Schema.optional(ProviderInteractionMode),
  candidates: Schema.Array(ArenaCandidateInput).check(
    Schema.isMinLength(ARENA_MIN_CANDIDATES),
    Schema.isMaxLength(ARENA_MAX_CANDIDATES),
  ),
});
export type ArenaCreateInput = typeof ArenaCreateInput.Type;

export const ArenaDecideInput = Schema.Struct({
  arenaId: ArenaId,
  /** Null clears the decision. */
  winnerThreadId: Schema.NullOr(ThreadId),
});
export type ArenaDecideInput = typeof ArenaDecideInput.Type;

export const ArenaSetArchivedInput = Schema.Struct({
  arenaId: ArenaId,
  archived: Schema.Boolean,
});
export type ArenaSetArchivedInput = typeof ArenaSetArchivedInput.Type;

export const ArenaDeleteInput = Schema.Struct({
  arenaId: ArenaId,
});
export type ArenaDeleteInput = typeof ArenaDeleteInput.Type;

export const ArenaSubscribeInput = Schema.Struct({
  projectId: Schema.optional(ProjectId),
  includeArchived: Schema.optional(Schema.Boolean),
});
export type ArenaSubscribeInput = typeof ArenaSubscribeInput.Type;

export class ArenaError extends Schema.TaggedError<ArenaError>()("ArenaError", {
  operation: Schema.Literals(["list", "get", "create", "decide", "archive", "delete", "subscribe"]),
  message: TrimmedNonEmptyString,
  arenaId: Schema.optional(ArenaId),
  cause: Schema.optional(Schema.Defect()),
}) {}

export function arenaPromptPreview(prompt: string): string {
  const singleLine = prompt.replace(/\s+/g, " ").trim();
  return singleLine.length <= ArenaPromptPreviewLength
    ? singleLine
    : `${singleLine.slice(0, ArenaPromptPreviewLength - 1)}…`;
}
