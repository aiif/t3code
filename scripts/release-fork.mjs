#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalProcessRuntime:off no-global-process-runtime:off globalConsole:off -- Standalone release helper outside the Effect runtime.
import * as NodeChildProcess from "node:child_process";

const USAGE = `Cut a fork release from the current commit.

Usage: node scripts/release-fork.mjs --version <x.y.z> [options]

Options:
  --version <x.y.z>   Version to tag, without the leading v
  --tag <vX.Y.Z>      Tag to create; overrides --version
  --macos             Build the macOS arm64 DMG for this release
  --no-macos          Skip the macOS arm64 DMG for this release
  --dispatch          Also dispatch the workflow; use only when a tag push could not run it
  --dry-run           Print the steps without changing anything
  --repo <owner/name> GitHub repository (default aiif/t3code)
  --help              Show this message

The script refuses to run with a dirty worktree, pushes the current branch,
creates the tag, pushes it, and lets the tag start the "Fork release" workflow.
It never reuses a local or remote tag.
`;

function argValue(argv, name) {
  const index = argv.indexOf(`--${name}`);
  return index === -1 ? undefined : argv[index + 1];
}

function parseArgs(argv) {
  const options = {
    version: argValue(argv, "version"),
    tag: argValue(argv, "tag"),
    macos: argv.includes("--macos") ? "1" : argv.includes("--no-macos") ? "0" : undefined,
    dispatch: argv.includes("--dispatch"),
    dryRun: argv.includes("--dry-run"),
    repo: argValue(argv, "repo") ?? "aiif/t3code",
    help: argv.includes("--help") || argv.includes("-h"),
  };
  const tag = options.tag ?? (options.version === undefined ? undefined : `v${options.version}`);
  if (tag !== undefined && !/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(tag)) {
    throw new Error(`Invalid release tag: ${tag}`);
  }
  return { ...options, tag };
}

function run(command, args, options = {}) {
  if (options.dryRun) {
    console.log(`[dry run] ${command} ${args.join(" ")}`);
    return "";
  }
  const result = NodeChildProcess.spawnSync(command, args, {
    encoding: "utf8",
    stdio: options.capture ? "pipe" : "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited ${result.status}.`);
  }
  return result.stdout ?? "";
}

function enableWorkflow(name, options) {
  try {
    run("gh", ["workflow", "enable", name, "-R", options.repo], options);
  } catch (cause) {
    // An already-enabled workflow can make `gh workflow enable` exit non-zero; the
    // tag push is what starts the build.
    console.warn(
      `Could not enable ${name}: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(USAGE);
    return;
  }
  if (options.tag === undefined) {
    throw new Error("Pass --version <x.y.z> or --tag <vX.Y.Z>.");
  }

  const dirty = run("git", ["status", "--porcelain"], { capture: true }).trim();
  if (dirty.length > 0) {
    throw new Error("The worktree is not clean; commit or stash first.");
  }
  const branch = run("git", ["branch", "--show-current"], { capture: true }).trim();
  if (!options.dryRun && branch.length === 0) {
    throw new Error("Detached HEAD; check out the branch to release before tagging.");
  }

  if (!options.dryRun) {
    const localTag = NodeChildProcess.spawnSync("git", [
      "rev-parse",
      "--verify",
      `refs/tags/${options.tag}`,
    ]);
    if (localTag.status === 0) throw new Error(`Tag ${options.tag} already exists.`);
    const remoteTags = run("git", ["ls-remote", "--tags", "origin", options.tag], {
      capture: true,
    });
    if (remoteTags.trim().length > 0)
      throw new Error(`Tag ${options.tag} already exists on origin.`);
  }

  console.log(`Releasing ${options.tag} from ${options.repo}.`);
  enableWorkflow("release-fork.yml", options);
  enableWorkflow("release-desktop.yml", options);
  if (options.macos !== undefined) {
    run(
      "gh",
      ["variable", "set", "T3CODE_FORK_BUILD_MACOS", "--body", options.macos, "-R", options.repo],
      options,
    );
  }

  // Push the branch first so the tag never points at a commit GitHub cannot build.
  run("git", ["push", "origin", "HEAD"], options);
  run("git", ["tag", options.tag], options);
  run("git", ["push", "origin", options.tag], options);

  // The tag push starts the workflow. Dispatch only as an explicit recovery path.
  if (options.dispatch) {
    run(
      "gh",
      ["workflow", "run", "Fork release", "--ref", options.tag, "-R", options.repo],
      options,
    );
  }

  if (options.dryRun) {
    console.log("[dry run] Nothing was pushed, tagged, or dispatched.");
    return;
  }

  console.log(
    `Tag pushed. Workflow: https://github.com/${options.repo}/actions/workflows/release-fork.yml`,
  );
  console.log(`Release: https://github.com/${options.repo}/releases/tag/${options.tag}`);
}

try {
  main();
} catch (cause) {
  console.error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
}
