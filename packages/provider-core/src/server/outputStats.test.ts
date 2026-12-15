import { describe, expect, it } from "vite-plus/test";

import {
  beginOutputResponse,
  makeOutputStatsTracker,
  outputStatsSnapshot,
  recordOutputResponse,
} from "./outputStats.ts";

describe("outputStats", () => {
  it("tracks the latest response and cumulative totals across responses", () => {
    const tracker = makeOutputStatsTracker();
    beginOutputResponse(tracker, "a", 1_000);
    expect(recordOutputResponse(tracker, "a", 120, 2_000)).toBe(true);
    expect(recordOutputResponse(tracker, "a", 120, 2_000)).toBe(false);
    beginOutputResponse(tracker, "b", 5_000);
    expect(recordOutputResponse(tracker, "b", 80, 1_500)).toBe(true);

    expect(outputStatsSnapshot(tracker)).toEqual({
      lastOutputTokens: 80,
      lastDurationMs: 1_500,
      totalOutputTokens: 200,
      totalDurationMs: 3_500,
      responses: 2,
    });
  });

  it("ignores responses without positive output or duration", () => {
    const tracker = makeOutputStatsTracker();
    beginOutputResponse(tracker, "a", 1_000);
    expect(recordOutputResponse(tracker, "a", 0, 1_000)).toBe(false);
    expect(recordOutputResponse(tracker, "a", 10, 0)).toBe(false);
    expect(outputStatsSnapshot(tracker)).toBeUndefined();
  });
});
