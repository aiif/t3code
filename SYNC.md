# SYNC.md — the upstream sync prompt

This file is the standing procedure for absorbing `upstream/main`
([pingdotgg/t3code](https://github.com/pingdotgg/t3code)) into this fork. The
owner triggers a sync by pointing an agent at this file. Read all of it before
merging; do not improvise a different process.

Policy in one line: **absorb as much upstream change as possible; where a
conflict touches fork behavior, this repository wins.**

## Fork purpose and non-negotiable invariants

This fork serves a single use case: **one developer moving between their own
devices.** It is not a team, multi-tenant, or enterprise deployment. Every
sync decision is judged against that use case first.

- **Never merge mechanically.** Upstream's intent must be understood and
  re-applied around fork behavior. A conflict-free hunk can still break this
  fork if it changes assumptions the fork relies on, so review the seam list
  and the affected flows, not just the files git flags as conflicted.
- **Never conflict with existing fork behavior, especially auth.** Upstream's
  login, session, pairing, token, or device-approval changes must not weaken,
  replace, or duplicate the fork's existing personal auth/session design. If
  upstream's auth change does not fit the fork's simple model, keep the fork's
  behavior and adapt only the unrelated upstream intent.
- **No security theatre or team features.** Do not add auth lock-down,
  approval gates, role/permission machinery, team accounts, or similar
  "hardening" to this fork. The owner explicitly does not want them; they are
  friction for a solo developer using their own devices.
- **Keep the existing simple design.** Prefer the smallest change that
  preserves current behavior. Do not introduce new abstraction, configuration,
  or compatibility layers just because upstream did. If a fork behavior is
  intentionally simpler than upstream, that simplicity wins.

## Before you start

- Merge on `main` with a clean tree. Commit or stash other work first.
- Never push, never create or move tags, never start servers, never touch
  `~/.t3/userdata` (the owner's live database). Commit the merge; the owner
  decides when to push.
- `git remote -v` still shows SSH URLs. The machine's global git config
  rewrites GitHub SSH URLs to HTTPS, so fetches work transparently. If a
  transfer dies mid-stream, retry it.

## Derive the fork's surface — never trust a memorized list

Every sync starts from fresh data. No file list in this document is
authoritative; if a remembered list and a command disagree, the command wins.

```sh
git fetch upstream
# Three-dot = since the merge base. After every successful sync the merge
# base moves forward, so these answers refresh themselves.
git diff --name-status upstream/main...main
```

- Rows `A` are fork-added files. The merge must never delete or overwrite
  them. If upstream introduces a file at the same path, stop and ask the owner.
- Rows `M` are upstream files the fork hooks into — the seams. Conflicts can
  only occur here; where both sides appended, keep both.
- Limit that diff to `apps/server/src/persistence/Migrations/` to list the
  fork-owned migrations for the id rule below.

Recognize fork behavior inside any conflict by these conventions:

- paths or imports containing `personal` (`apps/server/src/personal/`,
  `packages/contracts/src/personal.ts`, `apps/web/src/personal/`);
- `PERSONAL_WS_METHODS`, `Personal*` contract types, `personalGuest` and
  host-key session claims;
- `T3CODE_PERSONAL_*` and `VITE_T3CODE_PERSONAL_ONLY` build flags,
  `T3CODE_FRPC_PATH` / `T3CODE_CLOUDFLARED_PATH` connector overrides;
- the `@aiif/` npm scope, bundled `frpc`/`cloudflared`, the fork release
  workflows (`release-fork`, `publish-t3relay`, `publish-t3cf`).

A hunk that matches any of these is fork behavior: keep it intact, re-apply
upstream's intent around it. `GOAL.md` is an untracked working log for the
personal-network project; read it for context, never commit it.

## Procedure

1. Preview the real conflict set (read-only, no working-tree changes):

   ```sh
   git merge-tree --write-tree --name-only main upstream/main
   ```

   The paths printed after the tree OID are the only files needing manual
   resolution; everything else auto-merges. This output supersedes anything
   remembered from previous syncs.

2. Merge:

   ```sh
   git merge upstream/main
   ```

3. Resolve conflicts, most specific rule first:

   - `pnpm-lock.yaml`: take upstream's side wholesale; never hand-merge. After
     resolving everything else, run `vp i` and stage the regenerated lock.
   - Migration id collisions: follow the next section.
   - Append-only registries among the `M` files (RPC dispatch tables, contract
     definitions): union both sides' entries.
   - Everything else: absorb upstream's version, then re-apply only the fork
     lines it displaced, using the recognition criteria above. The fork wins
     only where its behavior is actually at stake. Pay particular attention to
     auth/session paths, even when git reports no textual conflict: if
     upstream's change would add lock-down or break the solo-developer
     multi-device flow, keep the fork's simple behavior and say so in the
     report.

4. Check: `vp run check:changed`, plus the focused suites for every seam you
   touched in step 3.

5. Commit the merge (suggested title: `chore(sync): absorb upstream/main
   through <date>`). Report to the owner: conflicts resolved, migration
   renumbers performed, DB repairs recorded, check results, and every place
   where upstream's change was deliberately not taken to protect the fork's
   simple solo-device auth model. Do not push unless the owner asks.

## Migration id collision rule

Both upstream and this fork number SQLite migrations from 1, so collisions
recur; the rule is the same every time:

- Derive the fork's migrations with the Migrations diff above. If upstream
  shipped an id the fork already uses, renumber the fork's migration above
  upstream's new maximum, preserving the fork's relative order: rename the
  file, the `Migration00XX` symbol, and both `Migrations.ts` entries (the
  import and the `[id, "Name"]` row).
- Never renumber upstream's migrations into fork space. The fork gives way.
- Fork migrations must be idempotent (`CREATE TABLE IF NOT EXISTS` style), so
  a renumber always re-runs as a no-op and table data survives.
- Append the DB repair to the ledger below and name it in your report: every
  database that ran the old id needs that DELETE line before starting the
  merged build. The owner applies it to their machines.

### DB repair ledger

Append-only. Never edit old entries. Pending items live above the entries and
move into the ledger once performed.

Pending: none.

- 2026-11-21: `095_AuthPersonalKeyState` → `106_AuthPersonalKeyState` (upstream's
  `095_TurnItemInlineWorkOutput` took the old slot; upstream's new maximum was
  `105`). A database that ran the old id needs one of two repairs before the
  merged build starts, because `95` now means upstream's migration:
  - `inline_work_output` column absent: delete the old row, then start the merged
    build, which applies `95` and then `96`–`106`:
    `DELETE FROM effect_sql_migrations WHERE migration_id = 95 AND name = 'AuthPersonalKeyState';`
  - `inline_work_output` column already present (the repair was applied by hand):
    record it as upstream's so `95` is not re-run:
    `UPDATE effect_sql_migrations SET name = 'TurnItemInlineWorkOutput' WHERE migration_id = 95;`
    The three databases on this machine — the live `~/.t3/userdata`, `~/.t3/dev`,
    and this checkout's `.t3` — are already in the second state, so nothing else is
    needed here.

- 2026-12-22: `106_AuthPersonalKeyState` → `175_AuthPersonalKeyState`,
  `107_Arena` → `176_Arena`, `108_PersonalGuestConfigScopes` →
  `177_PersonalGuestConfigScopes` (upstream's new migrations took `106`–`174`;
  upstream maximum is `174_DeletedThreadIndex`). The fork's three migrations
  stay idempotent. Every database that ran the old fork ids needs these rows
  removed before the merged build starts, so upstream's `106`–`174` can apply
  and the fork migrations re-run as no-ops under `175`–`177`:
  `DELETE FROM effect_sql_migrations WHERE migration_id = 106 AND name = 'AuthPersonalKeyState';`
  `DELETE FROM effect_sql_migrations WHERE migration_id = 107 AND name = 'Arena';`
  `DELETE FROM effect_sql_migrations WHERE migration_id = 108 AND name = 'PersonalGuestConfigScopes';`
