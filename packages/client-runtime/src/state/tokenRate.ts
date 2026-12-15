import type {
  OrchestrationV2ProviderTurn,
  OrchestrationV2ProviderTurnTokenUsage,
} from "@t3tools/contracts";

/** Samples older than this behind the newest are dropped: speed is a short-term measure. */
export const TOKEN_RATE_WINDOW_MS = 8_000;
const MAX_SAMPLES = 20;
/** Below this span between the oldest and newest kept sample a rate would only be noise. */
const MIN_SPAN_MS = 1_000;

export interface TokenRateSample {
  readonly outputTokens: number;
  readonly updatedAtMs: number;
}

/** Rate tracking scoped to one provider turn; output token counts are per-response cumulatives. */
export interface TokenRateWindow {
  readonly key: string;
  readonly samples: ReadonlyArray<TokenRateSample>;
}

export function tokenUsageSample(
  usage: Pick<OrchestrationV2ProviderTurnTokenUsage, "outputTokens" | "updatedAt">,
): TokenRateSample | null {
  const updatedAtMs = Date.parse(usage.updatedAt);
  if (usage.outputTokens === undefined || !Number.isFinite(updatedAtMs)) return null;
  return { outputTokens: usage.outputTokens, updatedAtMs };
}

export function pushTokenRateSample(
  window: TokenRateWindow | null,
  key: string,
  sample: TokenRateSample,
): TokenRateWindow {
  if (window?.key === key) {
    const last = window.samples[window.samples.length - 1];
    // Upstream can replay or repeat a snapshot; only newer ones move the rate.
    if (last !== undefined && sample.updatedAtMs <= last.updatedAtMs) return window;
    // A provider turn can contain several assistant responses whose output counts restart.
    if (last !== undefined && sample.outputTokens < last.outputTokens) {
      return { key, samples: [sample] };
    }
  }
  const samples = window?.key === key ? window.samples : [];
  const cutoff = sample.updatedAtMs - TOKEN_RATE_WINDOW_MS;
  const bounded = [...samples.filter((entry) => entry.updatedAtMs >= cutoff), sample].slice(
    -MAX_SAMPLES,
  );
  return { key, samples: bounded };
}

function rateFromSamples(samples: ReadonlyArray<TokenRateSample>): number | null {
  if (samples.length < 2) return null;
  const newest = samples[samples.length - 1]!;
  const oldest = samples[0]!;
  const spanMs = newest.updatedAtMs - oldest.updatedAtMs;
  if (spanMs < MIN_SPAN_MS) return null;
  const delta = newest.outputTokens - oldest.outputTokens;
  if (delta <= 0) return null;
  return delta / (spanMs / 1_000);
}

/**
 * Output tokens per second over the kept window, or null when the window cannot support one:
 * too few or too-near samples, a stalled stream, or counts that went backwards.
 */
export function deriveOutputTokensPerSecond(
  window: TokenRateWindow | null,
  nowMs: number,
): number | null {
  if (window === null || window.samples.length < 2) return null;
  const newest = window.samples[window.samples.length - 1]!;
  if (nowMs - newest.updatedAtMs > TOKEN_RATE_WINDOW_MS) return null;
  return rateFromSamples(window.samples);
}

/** Last rate the kept samples could support, even after the stream has gone quiet. */
export function deriveRetainedOutputTokensPerSecond(window: TokenRateWindow | null): number | null {
  return window === null ? null : rateFromSamples(window.samples);
}

export interface TokenRateSummary {
  readonly latestResponseRate: number | null;
  readonly latestResponseOutputTokens: number | null;
  readonly latestResponseDurationMs: number | null;
  readonly averageRate: number | null;
  readonly totalOutputTokens: number | null;
  readonly totalDurationMs: number | null;
  readonly responses: number;
}

export type TokenRateEntry = Pick<OrchestrationV2ProviderTurn, "tokenUsage"> & {
  readonly providerThreadId?: string | null;
};

/**
 * Latest whole-response rate and the thread's cumulative output rate. Uses per-response stats
 * reported by adapters so both survive quiet periods and reloads.
 */
export function summarizeTokenRates(
  entries: ReadonlyArray<TokenRateEntry>,
  providerThreadId: string | null = null,
): TokenRateSummary {
  let latestRate: number | null = null;
  let latestAtMs: number | null = null;
  let latestOutputTokens: number | null = null;
  let latestDurationMs: number | null = null;
  let totalOutputTokens = 0;
  let totalDurationMs = 0;
  let responses = 0;
  let latestSessionStats: {
    readonly stats: NonNullable<OrchestrationV2ProviderTurnTokenUsage["sessionOutputStats"]>;
    readonly updatedAtMs: number;
  } | null = null;

  for (const entry of entries) {
    if (providerThreadId !== null && entry.providerThreadId !== providerThreadId) continue;
    const usage = entry.tokenUsage;
    if (usage === undefined) continue;
    const parsedUpdatedAt = Date.parse(usage.updatedAt);
    const updatedAtMs = Number.isFinite(parsedUpdatedAt) ? parsedUpdatedAt : 0;
    const sessionStats = usage.sessionOutputStats;
    if (
      sessionStats !== undefined &&
      sessionStats.lastOutputTokens > 0 &&
      sessionStats.lastDurationMs > 0 &&
      (latestSessionStats === null || updatedAtMs >= latestSessionStats.updatedAtMs)
    ) {
      latestSessionStats = { stats: sessionStats, updatedAtMs };
    }
    const stats = usage.outputStats;
    if (stats === undefined) continue;

    if (stats.lastOutputTokens > 0 && stats.lastDurationMs > 0) {
      if (latestAtMs === null || updatedAtMs >= latestAtMs) {
        latestAtMs = updatedAtMs;
        latestOutputTokens = stats.lastOutputTokens;
        latestDurationMs = stats.lastDurationMs;
        latestRate = (stats.lastOutputTokens * 1_000) / stats.lastDurationMs;
      }
    }

    if (stats.responses > 0 && stats.totalOutputTokens > 0 && stats.totalDurationMs > 0) {
      totalOutputTokens += stats.totalOutputTokens;
      totalDurationMs += stats.totalDurationMs;
      responses += stats.responses;
    }
  }

  if (latestSessionStats !== null) {
    const stats = latestSessionStats.stats;
    latestOutputTokens = stats.lastOutputTokens;
    latestDurationMs = stats.lastDurationMs;
    latestRate =
      stats.lastDurationMs > 0 ? (stats.lastOutputTokens * 1_000) / stats.lastDurationMs : null;
    totalOutputTokens = stats.totalOutputTokens;
    totalDurationMs = stats.totalDurationMs;
    responses = stats.responses;
  }

  return {
    latestResponseRate: latestRate,
    latestResponseOutputTokens: latestOutputTokens,
    latestResponseDurationMs: latestDurationMs,
    averageRate:
      totalDurationMs > 0 && totalOutputTokens > 0
        ? (totalOutputTokens * 1_000) / totalDurationMs
        : null,
    totalOutputTokens: totalDurationMs > 0 ? totalOutputTokens : null,
    totalDurationMs: totalDurationMs > 0 ? totalDurationMs : null,
    responses,
  };
}

/**
 * The rate to show as "current": live rolling speed while tokens are arriving, otherwise the
 * latest completed response's speed, falling back to the last rolling samples for adapters that
 * do not report response stats.
 */
export function resolveLatestTokensPerSecond(
  summary: TokenRateSummary,
  window: TokenRateWindow | null,
  nowMs: number,
): number | null {
  if (summary.latestResponseRate !== null) return summary.latestResponseRate;
  const liveRate = deriveOutputTokensPerSecond(window, nowMs);
  if (liveRate !== null) return liveRate;
  return deriveRetainedOutputTokensPerSecond(window);
}

export function formatTokensPerSecond(rate: number): string {
  const value = rate >= 100 ? Math.round(rate) : Math.round(rate * 10) / 10;
  return `${value} tok/s`;
}
