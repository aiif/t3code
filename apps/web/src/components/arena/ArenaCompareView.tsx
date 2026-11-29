import type { ArenaCandidate } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useState } from "react";

import { useRenderedAppearance } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import { resolveDiffThemeName } from "~/lib/diffRendering";
import { StyledDiffCodeView } from "../diffs/StyledDiffCodeView";
import { Switch } from "../ui/switch";
import { DiffStatLabel } from "../chat/DiffStatLabel";
import type { ArenaFileEntry, ArenaFileUnion } from "./arenaCompare.logic";
import { candidateOrdinal } from "./arena.logic";

export interface ArenaCompareViewProps {
  readonly candidates: ReadonlyArray<ArenaCandidate>;
  readonly union: ArenaFileUnion;
  readonly loading: boolean;
}

export function ArenaCompareView({ candidates, union, loading }: ArenaCompareViewProps) {
  const gt = useGT();
  const [leftIndex, setLeftIndex] = useState(0);
  const [rightIndex, setRightIndex] = useState(() => Math.min(1, candidates.length - 1));
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [onlyDifferences, setOnlyDifferences] = useState(false);

  const left = candidates[Math.min(leftIndex, candidates.length - 1)] ?? null;
  const right = candidates[Math.min(rightIndex, candidates.length - 1)] ?? null;
  const files = onlyDifferences
    ? union.files.filter((entry) => {
        if (entry.byThread.size < candidates.length) return true;
        const leftFile = left === null ? undefined : entry.byThread.get(left.threadId);
        const rightFile = right === null ? undefined : entry.byThread.get(right.threadId);
        return (
          leftFile === undefined ||
          rightFile === undefined ||
          leftFile.additions !== rightFile.additions ||
          leftFile.deletions !== rightFile.deletions
        );
      })
    : union.files;
  const selected = files.find((entry) => entry.key === selectedPath) ?? files[0] ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <CandidateSelect
          label={gt("Left")}
          candidates={candidates}
          value={leftIndex}
          onChange={setLeftIndex}
        />
        <CandidateSelect
          label={gt("Right")}
          candidates={candidates}
          value={rightIndex}
          onChange={setRightIndex}
        />
        <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <Switch
            checked={onlyDifferences}
            onCheckedChange={setOnlyDifferences}
            aria-label={gt("Only show files that differ")}
          />
          {gt("Only differences")}
        </label>
      </div>

      {union.truncated ? (
        <p className="text-xs text-warning">
          {gt("Some patches are large and were shortened. Stats may be incomplete.")}
        </p>
      ) : null}
      {union.unreadable ? (
        <p className="text-xs text-warning">
          {gt("Some changes could not be parsed. Open their threads to review them.")}
        </p>
      ) : null}

      {files.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {loading
            ? gt("Loading changes…")
            : gt(
                "No code changes to compare yet. A candidate's first turn is captured when it finishes.",
              )}
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <div className="min-h-0 overflow-auto rounded-lg border">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-muted/70 px-2 py-1.5 text-xs text-muted-foreground backdrop-blur">
              <span>
                {gt("{count, plural, one {# file} other {# files}}", { count: files.length })}
              </span>
              <span className="flex gap-1">
                {candidates.map((candidate, index) => (
                  <span key={candidate.threadId}>{candidateOrdinal(index)}</span>
                ))}
              </span>
            </div>
            <ul className="divide-y">
              {files.map((entry) => {
                const active = selected?.key === entry.key;
                return (
                  <li key={entry.key}>
                    <button
                      type="button"
                      className={cn(
                        "flex w-full min-w-0 items-center gap-2 px-2 py-1.5 text-left text-xs hover:bg-muted",
                        active && "bg-muted",
                      )}
                      onClick={() => setSelectedPath(entry.key)}
                    >
                      <span className="min-w-0 flex-1 truncate font-mono" aria-label={entry.path}>
                        {entry.path}
                      </span>
                      <span className="flex shrink-0 gap-0.5">
                        {candidates.map((candidate, index) => (
                          <span
                            key={candidate.threadId}
                            aria-label={gt("{ordinal} changed this file", {
                              ordinal: candidateOrdinal(index),
                            })}
                            className={cn(
                              "size-1.5 rounded-full",
                              entry.byThread.has(candidate.threadId) ? "bg-primary" : "bg-border",
                            )}
                          />
                        ))}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="grid min-h-0 gap-3 lg:grid-cols-2">
            <ArenaDiffPane
              candidate={left}
              entry={selected}
              side={gt("Left")}
              emptyLabel={gt("This candidate did not change this file.")}
            />
            <ArenaDiffPane
              candidate={right}
              entry={selected}
              side={gt("Right")}
              emptyLabel={gt("This candidate did not change this file.")}
            />
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {gt(
          "Click a file to compare the same path on both sides. Dots mark every candidate that changed it.",
        )}
      </p>
    </div>
  );
}

function CandidateSelect({
  label,
  candidates,
  value,
  onChange,
}: {
  readonly label: string;
  readonly candidates: ReadonlyArray<ArenaCandidate>;
  readonly value: number;
  readonly onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {label}
      <select
        className="h-8 max-w-48 rounded-md border bg-background px-2 text-xs text-foreground"
        value={Math.min(value, candidates.length - 1)}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      >
        {candidates.map((candidate, index) => (
          <option key={candidate.threadId} value={index}>
            {candidateOrdinal(index)} · {candidate.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ArenaDiffPane({
  candidate,
  entry,
  side,
  emptyLabel,
}: {
  readonly candidate: ArenaCandidate | null;
  readonly entry: ArenaFileEntry | null;
  readonly side: string;
  readonly emptyLabel: string;
}) {
  const appearance = useRenderedAppearance();
  const file = candidate === null || entry === null ? null : entry.byThread.get(candidate.threadId);
  return (
    <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border">
      <header className="flex items-center gap-2 border-b bg-muted/60 px-2 py-1.5 text-xs">
        <span className="font-medium">{side}</span>
        <span className="min-w-0 truncate text-muted-foreground">{candidate?.label ?? ""}</span>
        {file != null ? (
          <span className="ml-auto">
            <DiffStatLabel additions={file.additions} deletions={file.deletions} layout="inline" />
          </span>
        ) : null}
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        {file == null ? (
          <p className="p-4 text-xs text-muted-foreground">{emptyLabel}</p>
        ) : (
          <StyledDiffCodeView
            items={[{ id: file.key, type: "diff", fileDiff: file.file }]}
            options={{
              theme: resolveDiffThemeName(appearance),
              diffStyle: "unified",
              overflow: "scroll",
            }}
            className="h-full text-xs"
          />
        )}
      </div>
    </section>
  );
}
