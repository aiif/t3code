import { assert, it } from "@effect/vitest";
import {
  CHECKPOINT_DIFF_TRUNCATED_MARKER,
  type OrchestrationGetFullThreadDiffResult,
  type ThreadId,
} from "@t3tools/contracts";

import { arenaFilePresence, buildArenaFileUnion } from "./arenaCompare.logic";

const thread = (id: string) => id as ThreadId;

const patch = (path: string, added: ReadonlyArray<string>, removed: ReadonlyArray<string> = []) => {
  const oldLines = 1 + removed.length;
  const newLines = 1 + added.length;
  return [
    `diff --git a/${path} b/${path}`,
    "index 0000000..1111111 100644",
    `--- a/${path}`,
    `+++ b/${path}`,
    `@@ -1,${oldLines} +1,${newLines} @@`,
    " const keep = true;",
    ...removed.map((line) => `-${line}`),
    ...added.map((line) => `+${line}`),
  ].join("\n");
};

const diff = (threadId: string, patchText: string): OrchestrationGetFullThreadDiffResult =>
  ({
    threadId: thread(threadId),
    fromTurnCount: 0,
    toTurnCount: 1,
    diff: patchText,
  }) as OrchestrationGetFullThreadDiffResult;

it("unions files and keeps each candidate's stats", () => {
  const a = thread("thread:a");
  const b = thread("thread:b");
  const union = buildArenaFileUnion([
    {
      threadId: a,
      diff: diff(
        "thread:a",
        `${patch("src/a.ts", ["const a = 2;"])}\n${patch("src/b.ts", ["const b = 1;"])}`,
      ),
    },
    { threadId: b, diff: diff("thread:b", patch("src/a.ts", ["const a = 2;"], ["const a = 1;"])) },
  ]);

  assert.deepEqual(
    union.files.map((file) => file.path),
    ["src/a.ts", "src/b.ts"],
  );
  assert.equal(union.summaryByThread.get(a)?.fileCount, 2);
  assert.equal(union.summaryByThread.get(b)?.fileCount, 1);
  assert.equal(union.summaryByThread.get(a)?.additions, 2);
  assert.equal(union.summaryByThread.get(a)?.deletions, 0);
  assert.equal(union.summaryByThread.get(b)?.additions, 1);
  assert.equal(union.summaryByThread.get(b)?.deletions, 1);
  assert.equal(union.files[0]?.byThread.size, 2);
  assert.equal(union.files[1]?.byThread.size, 1);
  assert.deepEqual(arenaFilePresence(union.files[0]!, [a, b]), { changed: 2, missing: 0 });
  assert.deepEqual(arenaFilePresence(union.files[1]!, [a, b]), { changed: 1, missing: 1 });
});

it("prefixes a repository patch so equal paths stay separate", () => {
  const a = thread("thread:a");
  const union = buildArenaFileUnion([
    {
      threadId: a,
      diff: {
        threadId: a,
        fromTurnCount: 0,
        toTurnCount: 1,
        diff: "",
        repositories: [
          {
            name: "pkg",
            repositoryPath: "/repo/pkg",
            relativePath: "pkg",
            diff: patch("src/a.ts", ["const a = 2;"]),
          },
        ],
      } as OrchestrationGetFullThreadDiffResult,
    },
  ]);
  assert.deepEqual(
    union.files.map((file) => file.path),
    ["pkg/src/a.ts"],
  );
});

it("marks a patch the server shortened", () => {
  const a = thread("thread:a");
  const union = buildArenaFileUnion([
    {
      threadId: a,
      diff: diff(
        "thread:a",
        `${patch("src/a.ts", ["const a = 2;"])}${CHECKPOINT_DIFF_TRUNCATED_MARKER}`,
      ),
    },
  ]);
  assert.equal(union.truncated, true);
});

it("returns an empty union when nothing changed", () => {
  const union = buildArenaFileUnion([{ threadId: thread("thread:a"), diff: null }]);
  assert.deepEqual(union.files, []);
  assert.equal(union.truncated, false);
});
