import type { ModelSelection } from "@t3tools/contracts";
import { createModelSelection } from "@t3tools/shared/model";

import { isProviderInstancePickerReady, type ProviderInstanceEntry } from "~/providerInstances";

/**
 * Two ready models for a new arena, preferring the project's default model and
 * a different provider for the second one. The composer still lets the user
 * change the selection; this only makes the first arena visibly different from
 * a normal thread.
 */
export function pickDefaultArenaSelections(
  entries: ReadonlyArray<ProviderInstanceEntry>,
  preferred: ModelSelection | null,
): ModelSelection[] {
  const candidates: ModelSelection[] = [];
  const seen = new Set<string>();
  const add = (selection: ModelSelection) => {
    const key = `${selection.instanceId}:${selection.model}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(selection);
  };

  const ready = entries.filter((entry) => isProviderInstancePickerReady(entry));
  if (preferred !== null) {
    const available = ready.some(
      (entry) =>
        entry.instanceId === preferred.instanceId &&
        entry.models.some((model) => model.slug === preferred.model),
    );
    if (available) add(preferred);
  }
  for (const entry of ready) {
    const models = [
      ...entry.models.filter((model) => model.isDefault),
      ...entry.models.filter((model) => !model.isDefault),
    ];
    for (const model of models) {
      add(createModelSelection(entry.instanceId, model.slug));
    }
  }

  if (candidates.length === 0) return [];
  const picked: ModelSelection[] = [candidates[0]!];
  const differentInstance = candidates.find(
    (candidate) => candidate.instanceId !== picked[0]!.instanceId,
  );
  if (differentInstance !== undefined) picked.push(differentInstance);
  for (const candidate of candidates) {
    if (picked.length >= 2) break;
    if (
      !picked.some(
        (entry) => entry.instanceId === candidate.instanceId && entry.model === candidate.model,
      )
    ) {
      picked.push(candidate);
    }
  }
  return picked.slice(0, 2);
}
