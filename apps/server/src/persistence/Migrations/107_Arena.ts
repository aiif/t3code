import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * Arenas group threads that race one prompt in separate worktrees. They are a
 * view over orchestration threads, not orchestration state: deleting an arena
 * or a thread here never touches the other.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    CREATE TABLE IF NOT EXISTS arenas (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      base_ref TEXT,
      runtime_mode TEXT,
      interaction_mode TEXT,
      winner_thread_id TEXT,
      archived_at TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;

  yield* sql`
    CREATE INDEX IF NOT EXISTS idx_arenas_project_updated
    ON arenas (project_id, updated_at DESC)
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS arena_candidates (
      arena_id TEXT NOT NULL,
      thread_id TEXT NOT NULL,
      model_selection_json TEXT NOT NULL,
      label TEXT NOT NULL,
      agent_id TEXT,
      sort_order INTEGER NOT NULL,
      PRIMARY KEY (arena_id, thread_id)
    )
  `;

  yield* sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_arena_candidates_thread
    ON arena_candidates (thread_id)
  `;
});
