import type { OrchestrationV2ProviderTurnOutputStats } from "@t3tools/contracts";

export interface OutputStatsTracker {
  lastOutputTokens: number;
  lastDurationMs: number;
  totalOutputTokens: number;
  totalDurationMs: number;
  responses: number;
  activeKey: string | null;
  activeStartedAtMs: number | null;
  readonly completedKeys: Set<string>;
}

export function makeOutputStatsTracker(): OutputStatsTracker {
  return {
    lastOutputTokens: 0,
    lastDurationMs: 0,
    totalOutputTokens: 0,
    totalDurationMs: 0,
    responses: 0,
    activeKey: null,
    activeStartedAtMs: null,
    completedKeys: new Set(),
  };
}

export function beginOutputResponse(
  tracker: OutputStatsTracker,
  key: string,
  startedAtMs: number,
): void {
  if (!Number.isFinite(startedAtMs)) return;
  tracker.activeKey = key;
  tracker.activeStartedAtMs = startedAtMs;
}

export function recordOutputResponse(
  tracker: OutputStatsTracker,
  key: string,
  outputTokens: number,
  durationMs: number,
): boolean {
  if (tracker.completedKeys.has(key)) return false;
  const output = Math.max(0, Math.round(outputTokens));
  const duration = Math.max(0, Math.round(durationMs));
  if (output <= 0 || duration <= 0) return false;
  tracker.completedKeys.add(key);
  tracker.lastOutputTokens = output;
  tracker.lastDurationMs = duration;
  tracker.totalOutputTokens += output;
  tracker.totalDurationMs += duration;
  tracker.responses += 1;
  if (tracker.activeKey === key) {
    tracker.activeKey = null;
    tracker.activeStartedAtMs = null;
  }
  return true;
}

export function outputStatsSnapshot(
  tracker: OutputStatsTracker,
): OrchestrationV2ProviderTurnOutputStats | undefined {
  if (tracker.responses === 0) return undefined;
  return {
    lastOutputTokens: tracker.lastOutputTokens,
    lastDurationMs: tracker.lastDurationMs,
    totalOutputTokens: tracker.totalOutputTokens,
    totalDurationMs: tracker.totalDurationMs,
    responses: tracker.responses,
  };
}
