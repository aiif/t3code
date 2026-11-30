import {
  ARENA_MAX_CANDIDATES,
  type EnvironmentId,
  type ModelSelection,
  type ProviderInstanceId,
  type ProviderOptionSelection,
} from "@t3tools/contracts";
import { withImplicitFastModeDefault } from "@t3tools/shared/model";
import { useGT, useMessages } from "gt-react";
import { memo, useRef, useState } from "react";
import { CheckIcon, SearchIcon, SlidersHorizontalIcon, TrophyIcon, XIcon } from "lucide-react";

import { useEnvironmentModelPreferences } from "~/hooks/useSettings";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { providerModelKey } from "~/modelOrdering";
import { shouldShowInstanceBadge, type ProviderInstanceEntry } from "~/providerInstances";
import { getProviderModelCapabilities } from "~/providerModels";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogClose, DialogPopup, DialogTitle, DialogTrigger } from "../ui/dialog";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerControl, type ComposerControlSize } from "./ComposerControl";
import { composerFloatingLayerProps } from "./composerEventScope";
import {
  ComposerEffortColumn,
  ComposerModelSpeedControls,
  describeComposerEffort,
} from "./ComposerModelEffort";
import { resolveModelPickerSelectedModel } from "./ModelPickerContent";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import { DockedPickerContext } from "./ProviderModelPicker";
import {
  getDisplayModelName,
  getTriggerDisplayModelName,
  type ModelEsque,
} from "./providerIconUtils";
import type { TraitsSelectionInput } from "./TraitsPicker";
import {
  type ArenaFlatModelItem,
  buildFlatArenaModelList,
  resolveInitialArenaSelections,
  selectionMatchesArenaModel,
  toggleArenaModelSelection,
  updateArenaCandidateOptions,
} from "./arenaModelPicker.logic";

function candidateSelectionKey(selection: ModelSelection): string {
  return providerModelKey(selection.instanceId, selection.model);
}

export const ArenaModelPicker = memo(function ArenaModelPicker(props: {
  environmentId: EnvironmentId | null;
  size?: ComposerControlSize;
  disabled?: boolean;
  disabledReason?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  selectedModelSelection: ModelSelection;
  multipleModelSelections: ReadonlyArray<ModelSelection> | null;
  onMultipleModelSelectionsChange: (selections: ReadonlyArray<ModelSelection> | null) => void;
  onProviderModelSelect: (
    instanceId: ProviderInstanceId,
    model: string,
    options?: { focusComposer?: boolean },
  ) => void;
  getModelDisabledReason?: (instanceId: ProviderInstanceId, model: string) => string | null;
}) {
  const gt = useGT();
  const messages = useMessages();
  const size = props.size ?? "sm";
  const isCoarsePointer = useMediaQuery({ pointer: "coarse" });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [draftSelections, setDraftSelections] = useState<ModelSelection[]>([]);
  const [focusedCandidateKey, setFocusedCandidateKey] = useState<string | null>(null);
  const { favorites } = useEnvironmentModelPreferences(props.environmentId);
  const favoriteKeys = new Set(favorites.map((fav) => providerModelKey(fav.provider, fav.model)));

  const activeSelections = props.open ? draftSelections : (props.multipleModelSelections ?? []);
  const isArenaActive =
    props.multipleModelSelections !== null && props.multipleModelSelections.length >= 2;

  const resolveSelectionInfo = (selection: ModelSelection) => {
    const entry = props.instanceEntries.find(
      (candidate) => candidate.instanceId === selection.instanceId,
    );
    const options = props.modelOptionsByInstance.get(selection.instanceId) ?? [];
    const model = resolveModelPickerSelectedModel({
      driverKind: entry?.driverKind,
      model: selection.model,
      options,
    });
    const resolvedSlug = model?.slug ?? selection.model;
    return {
      selection,
      key: providerModelKey(selection.instanceId, resolvedSlug),
      resolvedSlug,
      entry,
      label: model ? getTriggerDisplayModelName(model, entry?.driverKind) : selection.model,
      fullLabel: model ? getDisplayModelName(model) : selection.model,
    };
  };

  const selectedEntries = activeSelections.map(resolveSelectionInfo);

  const openPicker = () => {
    const initial = resolveInitialArenaSelections({
      multipleModelSelections: props.multipleModelSelections,
      selectedModelSelection: props.selectedModelSelection,
      instanceEntries: props.instanceEntries,
      modelOptionsByInstance: props.modelOptionsByInstance,
      ...(props.getModelDisabledReason
        ? { getModelDisabledReason: props.getModelDisabledReason }
        : {}),
    });
    setSearchQuery("");
    setDraftSelections(initial);
    setFocusedCandidateKey(initial[0] ? resolveSelectionInfo(initial[0]).key : null);
    props.onOpenChange(true);
  };

  const closePicker = (nextSelections = draftSelections) => {
    props.onOpenChange(false);
    setSearchQuery("");
    if (nextSelections.length >= 2) {
      props.onMultipleModelSelectionsChange(nextSelections);
      return;
    }
    props.onMultipleModelSelectionsChange(null);
    if (nextSelections.length === 1) {
      const only = nextSelections[0]!;
      props.onProviderModelSelect(only.instanceId, only.model, { focusComposer: false });
    }
  };

  const exitArena = () => {
    setDraftSelections([]);
    setFocusedCandidateKey(null);
    props.onOpenChange(false);
    setSearchQuery("");
    props.onMultipleModelSelectionsChange(null);
  };

  const handleToggleItem = (item: ArenaFlatModelItem) => {
    const alreadyChecked = draftSelections.some((selection) =>
      selectionMatchesArenaModel(
        selection,
        item.instanceId,
        item.slug,
        item.entry,
        props.modelOptionsByInstance.get(item.instanceId) ?? [],
      ),
    );
    const next = toggleArenaModelSelection({
      current: draftSelections,
      instanceId: item.instanceId,
      slug: item.slug,
      instanceEntries: props.instanceEntries,
      modelOptionsByInstance: props.modelOptionsByInstance,
    });
    setDraftSelections(next);
    if (!alreadyChecked && next.length > draftSelections.length) {
      setFocusedCandidateKey(item.key);
    } else if (alreadyChecked && focusedCandidateKey === item.key) {
      setFocusedCandidateKey(next[0] ? resolveSelectionInfo(next[0]).key : null);
    }
    if (next.length >= 2) {
      props.onMultipleModelSelectionsChange(next);
    } else if (props.multipleModelSelections !== null) {
      props.onMultipleModelSelectionsChange(null);
    }
  };

  const handleCandidateOptionsChange = (
    instanceId: ProviderInstanceId,
    slug: string,
    nextOptions: ReadonlyArray<ProviderOptionSelection> | undefined,
  ) => {
    const next = updateArenaCandidateOptions({
      current: draftSelections,
      instanceId,
      slug,
      instanceEntries: props.instanceEntries,
      modelOptionsByInstance: props.modelOptionsByInstance,
      options: nextOptions,
    });
    setDraftSelections(next);
    if (next.length >= 2) {
      props.onMultipleModelSelectionsChange(next);
    }
  };

  const buildTraitsInputForSelection = (
    info: ReturnType<typeof resolveSelectionInfo>,
  ): TraitsSelectionInput | null => {
    if (!info.entry) return null;
    const selections = withImplicitFastModeDefault(
      getProviderModelCapabilities(info.entry.models, info.resolvedSlug, info.entry.driverKind),
      info.selection.options,
    );
    return {
      provider: info.entry.driverKind,
      instanceId: info.entry.instanceId,
      models: info.entry.models,
      model: info.resolvedSlug,
      modelOptions: selections,
      onModelOptionsChange: (nextOptions) =>
        handleCandidateOptionsChange(info.entry!.instanceId, info.resolvedSlug, nextOptions),
    };
  };

  const badgedInstanceIds = new Set(
    props.instanceEntries
      .filter((entry) => shouldShowInstanceBadge(entry, props.instanceEntries))
      .map((entry) => entry.instanceId),
  );

  const { sections, searchItems } = buildFlatArenaModelList({
    instanceEntries: props.instanceEntries,
    modelOptionsByInstance: props.modelOptionsByInstance,
    selectedSelections: activeSelections,
    searchQuery,
    favoriteKeys,
  });

  const matchingSelection = (item: ArenaFlatModelItem) =>
    activeSelections.find((selection) =>
      selectionMatchesArenaModel(
        selection,
        item.instanceId,
        item.slug,
        item.entry,
        props.modelOptionsByInstance.get(item.instanceId) ?? [],
      ),
    );

  const focusedEntry =
    selectedEntries.find((entry) => entry.key === focusedCandidateKey) ??
    selectedEntries[0] ??
    null;
  const focusedTraitsInput = focusedEntry ? buildTraitsInputForSelection(focusedEntry) : null;

  const triggerTooltip = props.disabledReason
    ? props.disabledReason
    : isArenaActive
      ? gt("Arena mode ({count}): {models}", {
          count: selectedEntries.length,
          models: selectedEntries.map((entry) => entry.fullLabel).join(", "),
        })
      : gt("Arena mode: compare multiple models");

  const renderModelRow = (item: ArenaFlatModelItem, showProviderName: boolean) => {
    const matched = matchingSelection(item);
    const checked = matched !== undefined;
    const isFocused = checked && focusedEntry?.key === item.key;
    const customDisabledReason = props.getModelDisabledReason?.(item.instanceId, item.slug) ?? null;
    const capDisabledReason =
      !checked && draftSelections.length >= ARENA_MAX_CANDIDATES
        ? gt("At most {max} models can run in an arena.", { max: ARENA_MAX_CANDIDATES })
        : null;
    const disabledReason = customDisabledReason ?? capDisabledReason;

    const effortSummary = matched
      ? describeComposerEffort(
          buildTraitsInputForSelection(resolveSelectionInfo(matched)),
          "label",
          "xs",
          messages,
        )
      : null;

    const row = (
      <div
        key={item.key}
        className={cn(
          "flex items-center gap-1 rounded-lg border border-transparent transition-colors",
          checked && "border-primary/20 bg-primary/6",
          isFocused && "border-primary/45 bg-primary/10",
          !checked && "hover:bg-accent/70",
          disabledReason !== null && "opacity-45",
        )}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          disabled={disabledReason !== null}
          onClick={() => handleToggleItem(item)}
          className={cn(
            "flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            disabledReason !== null && "cursor-not-allowed",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-sm border transition-colors",
              checked
                ? "border-primary bg-primary text-primary-foreground"
                : "border-muted-foreground/40 bg-background/60",
            )}
          >
            {checked ? <CheckIcon className="size-3" strokeWidth={2.75} /> : null}
          </span>
          <ProviderInstanceIcon
            driverKind={item.driverKind}
            displayName={item.entry.displayName}
            accentColor={item.entry.accentColor}
            acpRegistryAgentId={item.entry.acpRegistryAgentId}
            acpRegistryIconUrl={item.entry.acpRegistryIconUrl}
            showBadge={badgedInstanceIds.has(item.instanceId)}
            className="size-4 shrink-0"
            iconClassName="size-4"
            indicatorBackground="var(--popover)"
            badgeClassName="right-[-0.125rem] bottom-[-0.125rem] h-3 min-w-3 px-0.5 text-5xs"
          />
          <span className="min-w-0 flex-1 truncate">{getDisplayModelName(item)}</span>
          {showProviderName ? (
            <span className="shrink-0 text-xs text-muted-foreground">{item.entry.displayName}</span>
          ) : null}
          {item.subProvider ? (
            <span className="max-w-24 shrink-0 truncate text-xs text-muted-foreground/75">
              {item.subProvider}
            </span>
          ) : null}
          {item.badge === "new" ? (
            <Badge variant="outline" size="sm">
              {gt("New", { $context: "badge on a newly added model" })}
            </Badge>
          ) : null}
        </button>
        {checked ? (
          <button
            type="button"
            aria-label={gt("Configure {model} reasoning effort", {
              model: getDisplayModelName(item),
            })}
            onClick={() => setFocusedCandidateKey(item.key)}
            className={cn(
              "me-1.5 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              isFocused
                ? "border-primary/40 bg-primary/15 text-foreground"
                : "border-border/70 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {effortSummary?.suffix ? (
              effortSummary.suffix
            ) : (
              <SlidersHorizontalIcon className="size-3" />
            )}
          </button>
        ) : null}
      </div>
    );

    if (disabledReason === null) return row;
    return (
      <Tooltip key={item.key}>
        <TooltipTrigger render={row} />
        <TooltipPopup side="right">{disabledReason}</TooltipPopup>
      </Tooltip>
    );
  };

  return (
    <Dialog
      open={props.open}
      onOpenChange={(nextOpen) => {
        if (props.disabled || props.disabledReason) {
          props.onOpenChange(false);
          return;
        }
        if (nextOpen) {
          openPicker();
        } else {
          closePicker();
        }
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <DialogTrigger
              render={
                <ComposerControl
                  size={size}
                  disabled={props.disabled || Boolean(props.disabledReason)}
                  data-chat-arena-picker="true"
                  data-arena-active={isArenaActive ? "true" : "false"}
                  aria-pressed={isArenaActive || props.open}
                  aria-label={
                    isArenaActive
                      ? gt("Arena mode ({count} models)", { count: selectedEntries.length })
                      : gt("Arena mode")
                  }
                  className={cn(
                    "shrink-0 transition-colors",
                    isArenaActive
                      ? "border-primary/35 bg-primary/12 text-primary hover:bg-primary/18 hover:text-primary"
                      : props.open && "bg-accent text-foreground",
                  )}
                />
              }
            />
          }
        >
          <TrophyIcon className={cn("size-4 shrink-0", isArenaActive && "text-primary")} />
          {isArenaActive ? (
            <>
              <span className="flex shrink-0 items-center -space-x-1" aria-hidden="true">
                {selectedEntries
                  .slice(0, 3)
                  .map((entry) =>
                    entry.entry ? (
                      <ProviderInstanceIcon
                        key={candidateSelectionKey(entry.selection)}
                        driverKind={entry.entry.driverKind}
                        displayName={entry.entry.displayName}
                        accentColor={entry.entry.accentColor}
                        acpRegistryAgentId={entry.entry.acpRegistryAgentId}
                        acpRegistryIconUrl={entry.entry.acpRegistryIconUrl}
                        className="size-3.5 rounded-full bg-background ring-1 ring-background"
                        iconClassName="size-3.5"
                      />
                    ) : null,
                  )}
              </span>
              <span data-composer-control-label className="tabular-nums">
                {size === "xs"
                  ? String(selectedEntries.length)
                  : gt("{count} models", { count: selectedEntries.length })}
              </span>
            </>
          ) : null}
        </TooltipTrigger>
        <TooltipPopup side="top">{triggerTooltip}</TooltipPopup>
      </Tooltip>

      <DialogPopup
        {...composerFloatingLayerProps}
        showCloseButton={false}
        initialFocus={isCoarsePointer ? true : searchInputRef}
        className="h-[min(52rem,calc(100dvh-3rem))] w-[min(84rem,calc(100vw-3rem))] max-h-[calc(100dvh-3rem)] max-w-[calc(100vw-3rem)] overflow-hidden"
        data-arena-model-picker-content="true"
      >
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <TrophyIcon className="size-4 shrink-0 text-primary" />
              <DialogTitle>{gt("Arena models")}</DialogTitle>
              <Badge variant="outline" size="sm">
                <span className="tabular-nums">
                  {gt("{count}/{max}", {
                    count: draftSelections.length,
                    max: ARENA_MAX_CANDIDATES,
                  })}
                </span>
              </Badge>
            </div>
            <DialogClose
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={gt("Close", { $context: "button, closes the dialog" })}
                />
              }
            >
              <XIcon className="size-4" />
            </DialogClose>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden sm:flex-row">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <div className="flex items-center gap-2.5 border-b border-border/70 px-4 py-2.5">
                <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.preventDefault();
                      event.stopPropagation();
                      closePicker();
                      return;
                    }
                    event.stopPropagation();
                  }}
                  placeholder={gt("Search models across providers...")}
                  aria-label={gt("Search models across providers")}
                  className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
                />
                {searchQuery.length > 0 ? (
                  <button
                    type="button"
                    aria-label={gt("Clear search")}
                    onClick={() => {
                      setSearchQuery("");
                      searchInputRef.current?.focus();
                    }}
                    className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
                {searchQuery.trim().length > 0 ? (
                  searchItems.length > 0 ? (
                    <div className="grid grid-cols-1 gap-1 md:grid-cols-2">
                      {searchItems.map((item) => renderModelRow(item, true))}
                    </div>
                  ) : (
                    <p className="px-2 py-10 text-center text-sm text-muted-foreground">
                      {gt("No models found")}
                    </p>
                  )
                ) : sections.length > 0 ? (
                  <div className="flex flex-col gap-4">
                    {sections.map((section) => (
                      <div key={section.entry.instanceId} className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2 px-1.5 text-xs font-medium text-muted-foreground">
                          <ProviderInstanceIcon
                            driverKind={section.entry.driverKind}
                            displayName={section.entry.displayName}
                            accentColor={section.entry.accentColor}
                            acpRegistryAgentId={section.entry.acpRegistryAgentId}
                            acpRegistryIconUrl={section.entry.acpRegistryIconUrl}
                            showBadge={badgedInstanceIds.has(section.entry.instanceId)}
                            className="size-3.5 shrink-0"
                            iconClassName="size-3.5"
                          />
                          <span className="truncate">{section.entry.displayName}</span>
                        </div>
                        <div className="grid grid-cols-1 gap-1 md:grid-cols-2">
                          {section.items.map((item) => renderModelRow(item, false))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="px-2 py-10 text-center text-sm text-muted-foreground">
                    {gt("No ready providers available")}
                  </p>
                )}
              </div>
            </div>

            <aside
              data-arena-effort-panel="true"
              className="flex max-h-64 w-full shrink-0 flex-col overflow-hidden border-t border-border/70 bg-muted/35 sm:max-h-none sm:w-80 sm:border-t-0 sm:border-l"
            >
              <div className="border-b border-border/70 px-3 py-2.5">
                <div className="text-xs font-medium text-muted-foreground">
                  {gt("Reasoning effort & options")}
                </div>
                {selectedEntries.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedEntries.map((entry) => {
                      const active = focusedEntry?.key === entry.key;
                      const effort = describeComposerEffort(
                        buildTraitsInputForSelection(entry),
                        "label",
                        "xs",
                        messages,
                      );
                      return (
                        <button
                          key={entry.key}
                          type="button"
                          onClick={() => setFocusedCandidateKey(entry.key)}
                          aria-pressed={active}
                          className={cn(
                            "inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                            active
                              ? "border-primary/45 bg-primary/12 text-foreground"
                              : "border-border/70 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground",
                          )}
                        >
                          {entry.entry ? (
                            <ProviderInstanceIcon
                              driverKind={entry.entry.driverKind}
                              displayName={entry.entry.displayName}
                              accentColor={entry.entry.accentColor}
                              acpRegistryAgentId={entry.entry.acpRegistryAgentId}
                              acpRegistryIconUrl={entry.entry.acpRegistryIconUrl}
                              className="size-3.5 shrink-0"
                              iconClassName="size-3.5"
                            />
                          ) : null}
                          <span className="truncate font-medium">{entry.label}</span>
                          {effort.suffix ? (
                            <span className="shrink-0 text-muted-foreground">{effort.suffix}</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {gt("Pick models on the left to configure their reasoning effort.")}
                  </p>
                )}
              </div>

              {focusedEntry && focusedTraitsInput ? (
                <DockedPickerContext value={{ modelLabel: focusedEntry.fullLabel }}>
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    <ComposerEffortColumn traits={focusedTraitsInput} />
                    <div className="flex flex-wrap items-center gap-2 border-t border-border/70 px-3 py-2 empty:hidden">
                      <ComposerModelSpeedControls traits={focusedTraitsInput} />
                    </div>
                  </div>
                </DockedPickerContext>
              ) : (
                <div className="flex flex-1 items-center justify-center p-4 text-center text-xs text-muted-foreground">
                  {gt("Select at least one model to adjust reasoning effort.")}
                </div>
              )}
            </aside>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border/70 bg-muted/40 px-5 py-3">
            <span className="min-w-0 truncate text-xs text-muted-foreground">
              {draftSelections.length < 2
                ? gt("Pick at least 2 models to start an arena")
                : gt("{count} models selected · Each runs in its own worktree", {
                    count: draftSelections.length,
                  })}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {draftSelections.length > 0 || isArenaActive ? (
                <Button type="button" variant="ghost" size="sm" onClick={exitArena}>
                  {gt("Exit arena")}
                </Button>
              ) : null}
              <Button
                type="button"
                variant={draftSelections.length >= 2 ? "default" : "outline"}
                size="sm"
                onClick={() => closePicker()}
              >
                {draftSelections.length >= 2 ? gt("Done") : gt("Close")}
              </Button>
            </div>
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
});
