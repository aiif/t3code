import { assert, it } from "@effect/vitest";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";

import { deriveProviderInstanceEntries, type ProviderInstanceEntry } from "~/providerInstances";
import {
  buildFlatArenaModelList,
  resolveInitialArenaSelections,
  toggleArenaModelSelection,
  updateArenaCandidateOptions,
} from "./arenaModelPicker.logic";

function makeEntry(
  id: string,
  driver: string,
  models: ReadonlyArray<{ slug: string; name: string; isLegacy?: boolean }>,
  overrides: { enabled?: boolean; status?: "ready" | "error" | "disabled" } = {},
): ProviderInstanceEntry {
  return deriveProviderInstanceEntries([
    {
      instanceId: ProviderInstanceId.make(id),
      driver: ProviderDriverKind.make(driver),
      displayName: id[0]!.toUpperCase() + id.slice(1),
      enabled: overrides.enabled ?? true,
      installed: true,
      version: null,
      status: overrides.status ?? "ready",
      auth: { status: "authenticated" },
      checkedAt: "2026-01-01T00:00:00.000Z",
      models: models.map((model) => ({
        slug: model.slug,
        name: model.name,
        isCustom: false,
        ...(model.isLegacy ? { isLegacy: true } : {}),
        capabilities: {},
      })),
      slashCommands: [],
      skills: [],
    },
  ])[0]!;
}

it("lays out models flat across all ready providers and filters across providers on search", () => {
  const codex = makeEntry("codex", "codex", [
    { slug: "gpt-5.4", name: "GPT-5.4" },
    { slug: "gpt-legacy", name: "GPT Legacy", isLegacy: true },
  ]);
  const claude = makeEntry("claude", "claudeAgent", [
    { slug: "opus-4-6", name: "Claude Opus 4.6" },
    { slug: "sonnet-4-6", name: "Claude Sonnet 4.6" },
  ]);
  const disabled = makeEntry("disabled", "pi", [{ slug: "pi-1", name: "Pi 1" }], {
    enabled: false,
  });
  const entries = [codex, claude, disabled];
  const options = new Map(entries.map((entry) => [entry.instanceId, entry.models]));

  const flat = buildFlatArenaModelList({
    instanceEntries: entries,
    modelOptionsByInstance: options,
    selectedSelections: [],
    searchQuery: "",
  });
  assert.deepEqual(
    flat.sections.map((section) => [
      section.entry.instanceId,
      section.items.map((item) => item.slug),
    ]),
    [
      ["codex", ["gpt-5.4"]],
      ["claude", ["opus-4-6", "sonnet-4-6"]],
    ],
  );

  const searched = buildFlatArenaModelList({
    instanceEntries: entries,
    modelOptionsByInstance: options,
    selectedSelections: [],
    searchQuery: "opus",
  });
  assert.deepEqual(
    searched.searchItems.map((item) => `${item.instanceId}:${item.slug}`),
    ["claude:opus-4-6"],
  );
});

it("pre-checks the active single model when opening fresh and toggles models up to the cap", () => {
  const codex = makeEntry("codex", "codex", [{ slug: "gpt-5.4", name: "GPT-5.4" }]);
  const claude = makeEntry("claude", "claudeAgent", [
    { slug: "opus-4-6", name: "Claude Opus 4.6" },
    { slug: "sonnet-4-6", name: "Claude Sonnet 4.6" },
  ]);
  const entries = [codex, claude];
  const options = new Map(entries.map((entry) => [entry.instanceId, entry.models]));

  const initial = resolveInitialArenaSelections({
    multipleModelSelections: null,
    selectedModelSelection: { instanceId: codex.instanceId, model: "gpt-5.4" },
    instanceEntries: entries,
    modelOptionsByInstance: options,
  });
  assert.deepEqual(initial, [{ instanceId: codex.instanceId, model: "gpt-5.4" }]);

  const added = toggleArenaModelSelection({
    current: initial,
    instanceId: claude.instanceId,
    slug: "opus-4-6",
    instanceEntries: entries,
    modelOptionsByInstance: options,
  });
  assert.deepEqual(added, [
    { instanceId: codex.instanceId, model: "gpt-5.4" },
    { instanceId: claude.instanceId, model: "opus-4-6" },
  ]);

  const capped = toggleArenaModelSelection({
    current: added,
    instanceId: claude.instanceId,
    slug: "sonnet-4-6",
    instanceEntries: entries,
    modelOptionsByInstance: options,
    maxCandidates: 2,
  });
  assert.equal(capped.length, 2);

  const removed = toggleArenaModelSelection({
    current: added,
    instanceId: codex.instanceId,
    slug: "gpt-5.4",
    instanceEntries: entries,
    modelOptionsByInstance: options,
  });
  assert.deepEqual(removed, [{ instanceId: claude.instanceId, model: "opus-4-6" }]);
});

it("updates options for a single arena candidate without disturbing the others", () => {
  const codex = makeEntry("codex", "codex", [{ slug: "gpt-5.4", name: "GPT-5.4" }]);
  const claude = makeEntry("claude", "claudeAgent", [
    { slug: "opus-4-6", name: "Claude Opus 4.6" },
  ]);
  const entries = [codex, claude];
  const options = new Map(entries.map((entry) => [entry.instanceId, entry.models]));

  const updated = updateArenaCandidateOptions({
    current: [
      { instanceId: codex.instanceId, model: "gpt-5.4" },
      { instanceId: claude.instanceId, model: "opus-4-6" },
    ],
    instanceId: claude.instanceId,
    slug: "opus-4-6",
    instanceEntries: entries,
    modelOptionsByInstance: options,
    options: [{ id: "effort", value: "max" }],
  });

  assert.deepEqual(updated, [
    { instanceId: codex.instanceId, model: "gpt-5.4" },
    {
      instanceId: claude.instanceId,
      model: "opus-4-6",
      options: [{ id: "effort", value: "max" }],
    },
  ]);
});
