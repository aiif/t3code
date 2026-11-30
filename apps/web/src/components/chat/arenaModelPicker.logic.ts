import {
  ANTIGRAVITY_DEFAULT_MODEL,
  ARENA_MAX_CANDIDATES,
  type ModelSelection,
  type ProviderDriverKind,
  type ProviderInstanceId,
  type ProviderOptionSelection,
} from "@t3tools/contracts";
import { createModelSelection, withImplicitFastModeDefault } from "@t3tools/shared/model";
import { rankModelPickerSearch } from "@t3tools/client-runtime/model-search";

import { providerModelKey } from "~/modelOrdering";
import { isProviderInstancePickerReady, type ProviderInstanceEntry } from "~/providerInstances";
import { getProviderModelCapabilities } from "~/providerModels";
import type { ModelEsque } from "./providerIconUtils";
import { resolveModelPickerSelectedModel } from "./ModelPickerContent";

export interface ArenaFlatModelItem {
  readonly key: string;
  readonly slug: string;
  readonly name: string;
  readonly shortName?: string;
  readonly subProvider?: string;
  readonly badge?: "new";
  readonly isUnavailable?: boolean;
  readonly instanceId: ProviderInstanceId;
  readonly driverKind: ProviderDriverKind;
  readonly entry: ProviderInstanceEntry;
}

export interface ArenaFlatModelSection {
  readonly entry: ProviderInstanceEntry;
  readonly items: ReadonlyArray<ArenaFlatModelItem>;
}

export function selectionMatchesArenaModel(
  selection: ModelSelection,
  instanceId: ProviderInstanceId,
  slug: string,
  entry: ProviderInstanceEntry | undefined,
  options: ReadonlyArray<ModelEsque>,
): boolean {
  if (selection.instanceId !== instanceId) return false;
  const resolved = resolveModelPickerSelectedModel({
    driverKind: entry?.driverKind,
    model: selection.model,
    options,
  });
  return (resolved?.slug ?? selection.model) === slug;
}

export function resolveInitialArenaSelections(input: {
  readonly multipleModelSelections: ReadonlyArray<ModelSelection> | null;
  readonly selectedModelSelection: ModelSelection;
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  readonly getModelDisabledReason?: (
    instanceId: ProviderInstanceId,
    model: string,
  ) => string | null;
}): ModelSelection[] {
  if (input.multipleModelSelections !== null && input.multipleModelSelections.length > 0) {
    return [...input.multipleModelSelections];
  }
  const entry = input.instanceEntries.find(
    (candidate) => candidate.instanceId === input.selectedModelSelection.instanceId,
  );
  if (!entry || !isProviderInstancePickerReady(entry)) return [];
  const options = input.modelOptionsByInstance.get(entry.instanceId) ?? [];
  const resolved = resolveModelPickerSelectedModel({
    driverKind: entry.driverKind,
    model: input.selectedModelSelection.model,
    options,
  });
  if (!resolved || resolved.isUnavailable) return [];
  if (entry.driverKind === "antigravity" && resolved.slug === ANTIGRAVITY_DEFAULT_MODEL) {
    return [];
  }
  if (input.getModelDisabledReason?.(entry.instanceId, resolved.slug)) return [];
  return [
    createModelSelection(entry.instanceId, resolved.slug, input.selectedModelSelection.options),
  ];
}

export function toggleArenaModelSelection(input: {
  readonly current: ReadonlyArray<ModelSelection>;
  readonly instanceId: ProviderInstanceId;
  readonly slug: string;
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  readonly maxCandidates?: number;
}): ModelSelection[] {
  const max = input.maxCandidates ?? ARENA_MAX_CANDIDATES;
  const entry = input.instanceEntries.find(
    (candidate) => candidate.instanceId === input.instanceId,
  );
  const options = input.modelOptionsByInstance.get(input.instanceId) ?? [];
  const exists = input.current.some((selection) =>
    selectionMatchesArenaModel(selection, input.instanceId, input.slug, entry, options),
  );
  if (exists) {
    return input.current.filter(
      (selection) =>
        !selectionMatchesArenaModel(selection, input.instanceId, input.slug, entry, options),
    );
  }
  if (input.current.length >= max) {
    return [...input.current];
  }
  const defaultOptions = entry
    ? withImplicitFastModeDefault(
        getProviderModelCapabilities(entry.models, input.slug, entry.driverKind),
        undefined,
      )
    : undefined;
  return [...input.current, createModelSelection(input.instanceId, input.slug, defaultOptions)];
}

export function updateArenaCandidateOptions(input: {
  readonly current: ReadonlyArray<ModelSelection>;
  readonly instanceId: ProviderInstanceId;
  readonly slug: string;
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  readonly options: ReadonlyArray<ProviderOptionSelection> | undefined;
}): ModelSelection[] {
  const entry = input.instanceEntries.find(
    (candidate) => candidate.instanceId === input.instanceId,
  );
  const modelOptions = input.modelOptionsByInstance.get(input.instanceId) ?? [];
  return input.current.map((selection) =>
    selectionMatchesArenaModel(selection, input.instanceId, input.slug, entry, modelOptions)
      ? createModelSelection(selection.instanceId, selection.model, input.options)
      : selection,
  );
}

export function buildFlatArenaModelList(input: {
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  readonly selectedSelections: ReadonlyArray<ModelSelection>;
  readonly searchQuery: string;
  readonly favoriteKeys?: ReadonlySet<string>;
}): {
  readonly sections: ReadonlyArray<ArenaFlatModelSection>;
  readonly searchItems: ReadonlyArray<ArenaFlatModelItem>;
} {
  const isSearching = input.searchQuery.trim().length > 0;
  const favorites = input.favoriteKeys ?? new Set<string>();
  const allItems: ArenaFlatModelItem[] = [];
  const sections: ArenaFlatModelSection[] = [];

  for (const entry of input.instanceEntries) {
    const options = input.modelOptionsByInstance.get(entry.instanceId) ?? [];
    const ready = isProviderInstancePickerReady(entry);
    const seenSlugs = new Set<string>();
    const sectionItems: ArenaFlatModelItem[] = [];

    for (const model of options) {
      if (seenSlugs.has(model.slug)) continue;
      if (entry.driverKind === "antigravity" && model.slug === ANTIGRAVITY_DEFAULT_MODEL) {
        continue;
      }
      const isSelected = input.selectedSelections.some((selection) =>
        selectionMatchesArenaModel(selection, entry.instanceId, model.slug, entry, options),
      );
      if (!ready && !isSelected) continue;
      if (model.isUnavailable && !isSelected) continue;
      if (model.isLegacy && !isSelected && !isSearching) continue;
      seenSlugs.add(model.slug);
      sectionItems.push({
        key: providerModelKey(entry.instanceId, model.slug),
        slug: model.slug,
        name: model.name,
        ...(model.shortName ? { shortName: model.shortName } : {}),
        ...(model.subProvider ? { subProvider: model.subProvider } : {}),
        ...(model.badge ? { badge: model.badge } : {}),
        ...(model.isUnavailable ? { isUnavailable: true } : {}),
        instanceId: entry.instanceId,
        driverKind: entry.driverKind,
        entry,
      });
    }

    if (sectionItems.length === 0) continue;

    sectionItems.sort((left, right) => {
      const leftFav = favorites.has(left.key) ? 0 : 1;
      const rightFav = favorites.has(right.key) ? 0 : 1;
      return leftFav - rightFav;
    });

    sections.push({ entry, items: sectionItems });
    allItems.push(...sectionItems);
  }

  if (!isSearching) {
    return { sections, searchItems: [] };
  }

  const searchItems = rankModelPickerSearch(allItems, input.searchQuery, (item) => ({
    name: item.name,
    ...(item.shortName ? { shortName: item.shortName } : {}),
    ...(item.subProvider ? { subProvider: item.subProvider } : {}),
    driverKind: item.driverKind,
    providerDisplayName: item.entry.displayName,
    isFavorite: favorites.has(item.key),
  }));

  return { sections: [], searchItems };
}
