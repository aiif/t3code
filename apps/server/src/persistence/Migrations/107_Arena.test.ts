import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../Migrations.ts";

const layer = it.layer(NodeSqliteClient.layer({ filename: ":memory:" }));

layer("107_Arena", (it) => {
  it.effect("creates the arena tables once and records the migration", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations({ toMigrationInclusive: 106 });
      const before = yield* sql<{ readonly name: string }>`
        SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('arenas', 'arena_candidates')
      `;
      assert.deepEqual(before, []);

      yield* runMigrations();
      const tables = yield* sql<{ readonly name: string }>`
        SELECT name FROM sqlite_master
        WHERE type = 'table' AND name IN ('arenas', 'arena_candidates')
        ORDER BY name
      `;
      assert.deepEqual(
        tables.map((row) => row.name),
        ["arena_candidates", "arenas"],
      );
      const indexes = yield* sql<{ readonly name: string }>`
        SELECT name FROM sqlite_master
        WHERE type = 'index' AND name IN ('idx_arenas_project_updated', 'idx_arena_candidates_thread')
        ORDER BY name
      `;
      assert.deepEqual(
        indexes.map((row) => row.name),
        ["idx_arena_candidates_thread", "idx_arenas_project_updated"],
      );

      // The migration manifest is idempotent: a second run adds nothing and keeps one row.
      yield* runMigrations();
      const recorded = yield* sql<{ readonly count: number }>`
        SELECT COUNT(*) AS count FROM effect_sql_migrations WHERE migration_id = 107
      `;
      assert.equal(recorded[0]?.count, 1);
    }),
  );
});
