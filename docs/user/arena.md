# Arena

Arena runs one task with several agents at once, each in its own workspace, then puts the results
side by side so you can keep the best one.

## Start an arena

1. Start a new thread in a Git project.
2. Open the model picker and **Shift-click** two or more models. A regular click returns to one.
3. Choose the base branch and send.

Each model starts a separate thread in its own worktree. When the send succeeds, T3 Code opens the
arena. You can also open it later from the trophy icon in the sidebar footer, or from a candidate
thread's **Arena** chip.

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
