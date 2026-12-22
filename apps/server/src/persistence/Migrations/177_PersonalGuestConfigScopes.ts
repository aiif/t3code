import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * Host-key guest sessions predate settings and provider access. Add the two
 * scopes to live guest rows so an already-paired client needs no new pairing.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  for (const scope of ["settings:write", "providers:manage"] as const) {
    yield* sql`
      UPDATE auth_sessions
      SET scopes = json_insert(scopes, '$[#]', ${scope})
      WHERE subject LIKE 'host-key:%'
        AND revoked_at IS NULL
        AND json_valid(scopes)
        AND NOT EXISTS (
          SELECT 1 FROM json_each(auth_sessions.scopes) WHERE value = ${scope}
        )
    `;
  }
});
