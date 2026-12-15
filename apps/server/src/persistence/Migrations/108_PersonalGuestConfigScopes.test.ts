import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../Migrations.ts";

const layer = it.layer(Layer.mergeAll(NodeSqliteClient.layer({ filename: ":memory:" })));

layer("108_PersonalGuestConfigScopes", (it) => {
  it.effect("adds settings and provider scopes to live host-key guest sessions once", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations({ toMigrationInclusive: 107 });
      const insert = (sessionId: string, subject: string) => sql`
        INSERT INTO auth_sessions (
          session_id, subject, scopes, method, issued_at, expires_at
        )
        VALUES (
          ${sessionId},
          ${subject},
          '["orchestration:read","filesystem:read"]',
          'bearer-access-token',
          '2026-11-01T00:00:00.000Z',
          '9999-12-31T23:59:59.999Z'
        )
      `;
      yield* insert("guest", "host-key:abc123def456");
      yield* insert("owner", "desktop-bootstrap");

      yield* runMigrations();
      const rows = yield* sql<{ readonly sessionId: string; readonly scopes: string }>`
        SELECT session_id AS "sessionId", scopes FROM auth_sessions ORDER BY session_id
      `;
      const guest = rows.find((row) => row.sessionId === "guest");
      const owner = rows.find((row) => row.sessionId === "owner");
      assert.deepStrictEqual(JSON.parse(guest?.scopes ?? "[]"), [
        "orchestration:read",
        "filesystem:read",
        "settings:write",
        "providers:manage",
      ]);
      assert.deepStrictEqual(JSON.parse(owner?.scopes ?? "[]"), [
        "orchestration:read",
        "filesystem:read",
      ]);
    }),
  );
});
