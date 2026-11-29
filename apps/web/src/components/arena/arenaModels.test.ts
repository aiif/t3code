import { assert, it } from "@effect/vitest";
import type { ModelSelection, ProviderInstanceId } from "@t3tools/contracts";

import type { ProviderInstanceEntry } from "~/providerInstances";
import { pickDefaultArenaSelections } from "./arenaModels";

const instanceId = (id: string) => id as ProviderInstanceId;

const entry = (
  id: string,
  models: ReadonlyArray<{ slug: string; isDefault?: boolean }>,
  overrides: Partial<ProviderInstanceEntry> = {},
): ProviderInstanceEntry =>
  ({
    instanceId: instanceId(id),
    driverKind: "codex",
    displayName: id,
    enabled: true,
    installed: true,
    status: "ready",
    isDefault: false,
    isAvailable: true,
    snapshot: { models: [] } as never,
    models: models.map((model) => ({
      slug: model.slug,
      name: model.slug,
      isCustom: false,
      isDefault: model.isDefault,
      capabilities: null,
    })),
    ...overrides,
  }) as unknown as ProviderInstanceEntry;

it("prefers the project default and a different provider", () => {
  const preferred: ModelSelection = {
    instanceId: instanceId("codex"),
    model: "gpt-5.4",
  };
  assert.deepEqual(
    pickDefaultArenaSelections(
      [
        entry("codex", [{ slug: "gpt-5.4" }, { slug: "gpt-5.4-mini" }], { isDefault: true }),
        entry("claude", [{ slug: "opus-5" }]),
      ],
      preferred,
    ),
    [
      { instanceId: instanceId("codex"), model: "gpt-5.4" },
      { instanceId: instanceId("claude"), model: "opus-5" },
    ],
  );
});

it("takes two models from one provider when no other provider is ready", () => {
  assert.deepEqual(
    pickDefaultArenaSelections(
      [entry("codex", [{ slug: "gpt-5.4", isDefault: true }, { slug: "gpt-5.4-mini" }])],
      null,
    ),
    [
      { instanceId: instanceId("codex"), model: "gpt-5.4" },
      { instanceId: instanceId("codex"), model: "gpt-5.4-mini" },
    ],
  );
});

it("returns one model instead of inventing a second", () => {
  assert.deepEqual(pickDefaultArenaSelections([entry("codex", [{ slug: "gpt-5.4" }])], null), [
    { instanceId: instanceId("codex"), model: "gpt-5.4" },
  ]);
});

it("ignores disabled and unavailable providers", () => {
  assert.deepEqual(
    pickDefaultArenaSelections(
      [
        entry("codex", [{ slug: "gpt-5.4" }], { enabled: false }),
        entry("claude", [{ slug: "opus-5" }], { isAvailable: false }),
        entry("pi", [{ slug: "pi-1" }]),
      ],
      null,
    ),
    [{ instanceId: instanceId("pi"), model: "pi-1" }],
  );
});
