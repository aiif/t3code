# Arena

An arena groups threads that race one prompt in separate worktrees. It is a read model over
orchestration threads, not orchestration state.

## Why a side table

Arena membership is written once, when the user starts the race, and never changes the thread's
lifecycle. Adding arena events would put a UI grouping into the event store and force every
projection to carry it. Instead `arenas` and `arena_candidates` live beside `scheduled_tasks` and
`issue_tracker_bindings`, and the shell stays unchanged. The client joins arenas to shells by thread
id, which also keeps the sidebar and thread chips working for archived or deleted threads.

`arena_candidates.thread_id` is unique, so one thread belongs to at most one arena. There is no
foreign key to the thread projection: deleting an arena never touches its threads, and deleting a
thread leaves the arena row so the history still shows what ran.

## Starting a race

The web client already starts one thread per selected model. Arena reuses that path:

1. The client chooses the arena id and one thread id per candidate.
2. It calls `arena.create`. A failure here does not block the threads; the user still gets the normal
   multi-model send.
3. It launches the threads with those ids, so a socket-loss retry cannot create a second arena or
   orphan a candidate.

All candidates use the same prompt, runtime mode, and base ref string. They resolve that ref when
their worktree is created, so a fetch between launches can still give two candidates different
commits. Pinning one resolved commit for every candidate is the next fairness improvement.

## Keeping a result

`arena.decide` records the winner. The PR is a normal `commit_push_pr` stacked action on the winner's
worktree, not a new Git path. V1 does not merge into the base branch; merge conflicts and dirty
checkouts need their own flow. Archiving losers is an ordinary `thread.archive`, and branches and
worktrees are kept.

## Reading changes

The comparison reads the same full-thread checkpoint diff as the Diff panel. A running turn has no
checkpoint yet, so its changes are absent until it finishes. Large patches are truncated by the
server; the compare view says so and keeps the truncated stats rather than pretending they are exact.

## Access

`arena.*` is a normal WS namespace with read and operate scopes. The server advertises
`capabilities.arena`; older servers hide the UI, and clients that meet one fall back to the existing
multi-model send. The personal guest allowlist does not include arena methods, so a guest can read a
shared thread but not its arena record.
