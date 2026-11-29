# Arena

Arena runs one task with several agents at once, each in its own workspace, then puts the results
side by side so you can keep the best one.

## Start an arena

1. Open **Arena** from the sidebar trophy and choose **New arena**.
2. It opens a new worktree draft, preselects two models, and opens the model menu. Check two or
   more models; Shift-click adds or removes one. A regular click returns to a single model.
3. Choose the base branch and send.

Each model starts a separate thread in its own worktree. When the send succeeds, T3 Code opens the
arena. The draft keeps an **Arena mode** banner so it is clear that the send starts several agents.
If the project has fewer than two usable models, T3 Code says so instead of opening a draft.

You can also start from any new-thread draft by selecting two or more models, or open the arena
later from the trophy icon in the sidebar footer or a candidate thread's **Arena** chip.

The models share the prompt, runtime mode, and base branch. They do not share files or Git state.

## Compare

The arena shows one card per candidate with its status, elapsed time, changed files, and diff stat.

- **Overview** compares the candidates in a table.
- **Code compare** shows two candidates at a time. The file list marks every candidate that changed
  each file with a dot (A, B, C, and so on). Click a file to see the same path on both sides.
- **Replies** shows each candidate's latest answer.

A running candidate updates as it works. Its code changes appear after a turn finishes and T3 Code
captures the checkpoint, so the current turn is not in the diff until it completes.

## Keep the best result

Only a candidate that finished or was stopped can be kept. Choose **Keep this**:

- **Create a pull request** commits any pending changes, pushes the branch, and opens a PR.
- **Keep the thread only** marks the result without changing Git. You can create a PR from the
  thread later.

If you archive the other candidates, their threads move to **Archived**. Their branches and
worktrees stay, so nothing is lost. Use **Undo archive** in the success notification to bring them
back.

## Limits

- Arena is available on web and desktop. A connected server must support it; older servers hide it.
- A Git project is required because every candidate runs in its own worktree.
- At most eight candidates run at once. Two to four is the practical range for cost and disk use.
- Deleting an arena removes only its record. Its threads and branches stay.
