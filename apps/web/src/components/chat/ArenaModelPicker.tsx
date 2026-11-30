import {
  ARENA_MAX_CANDIDATES,
  type EnvironmentId,
  type ModelSelection,
  type ProviderInstanceId,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import { memo, useRef, useState } from "react";
import { CheckIcon, SearchIcon, TrophyIcon, XIcon } from "lucide-react";

import { useEnvironmentModelPreferences } from "~/hooks/useSettings";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { providerModelKey } from "~/modelOrdering";
import { shouldShowInstanceBadge, type ProviderInstanceEntry } from "~/providerInstances";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerControl, type ComposerControlSize } from "./ComposerControl";
import { useComposerMenuProps } from "./composerEventScope";
import { resolveModelPickerSelectedModel } from "./ModelPickerContent";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import {
  getDisplayModelName,
  getTriggerDisplayModelName,
  type ModelEsque,
} from "./providerIconUtils";
import {
  type ArenaFlatModelItem,
  buildFlatArenaModelList,
  resolveInitialArenaSelections,
  selectionMatchesArenaModel,
  toggleArenaModelSelection,
} from "./arenaModelPicker.logic";

export const ArenaModelPicker = memo(function ArenaModelPicker(props: {
  environmentId: EnvironmentId | null;
  size?: ComposerControlSize;
  disabled?: boolean;
  disabledReason?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  popupAlign?: "start" | "end";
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
  const size = props.size ?? "sm";
  const composerFloatingLayerProps = useComposerMenuProps();
  const isCoarsePointer = useMediaQuery({ pointer: "coarse" });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [draftSelections, setDraftSelections] = useState<ModelSelection[]>([]);
  const { favorites } = useEnvironmentModelPreferences(props.environmentId);
  const favoriteKeys = new Set(favorites.map((fav) => providerModelKey(fav.provider, fav.model)));

  const activeSelections = props.open ? draftSelections : (props.multipleModelSelections ?? []);
  const isArenaActive =
    props.multipleModelSelections !== null && props.multipleModelSelections.length >= 2;

  const selectedEntries = activeSelections.map((selection) => {
    const entry = props.instanceEntries.find(
      (candidate) => candidate.instanceId === selection.instanceId,
    );
    const model = resolveModelPickerSelectedModel({
      driverKind: entry?.driverKind,
      model: selection.model,
      options: props.modelOptionsByInstance.get(selection.instanceId) ?? [],
    });
    return {
      selection,
      entry,
      label: model ? getTriggerDisplayModelName(model, entry?.driverKind) : selection.model,
      fullLabel: model ? getDisplayModelName(model) : selection.model,
    };
  });

  const openPicker = () => {
    setSearchQuery("");
    setDraftSelections(
      resolveInitialArenaSelections({
        multipleModelSelections: props.multipleModelSelections,
        selectedModelSelection: props.selectedModelSelection,
        instanceEntries: props.instanceEntries,
        modelOptionsByInstance: props.modelOptionsByInstance,
        ...(props.getModelDisabledReason
          ? { getModelDisabledReason: props.getModelDisabledReason }
          : {}),
      }),
    );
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
    props.onOpenChange(false);
    setSearchQuery("");
    props.onMultipleModelSelectionsChange(null);
  };

  const handleToggleItem = (item: ArenaFlatModelItem) => {
    const next = toggleArenaModelSelection({
      current: draftSelections,
      instanceId: item.instanceId,
      slug: item.slug,
      instanceEntries: props.instanceEntries,
      modelOptionsByInstance: props.modelOptionsByInstance,
    });
    setDraftSelections(next);
    if (next.length >= 2) {
      props.onMultipleModelSelectionsChange(next);
    } else if (props.multipleModelSelections !== null) {
      props.onMultipleModelSelectionsChange(null);
    }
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

  const isSelected = (item: ArenaFlatModelItem) =>
    activeSelections.some((selection) =>
      selectionMatchesArenaModel(
        selection,
        item.instanceId,
        item.slug,
        item.entry,
        props.modelOptionsByInstance.get(item.instanceId) ?? [],
      ),
    );

  const triggerTooltip = props.disabledReason
    ? props.disabledReason
    : isArenaActive
      ? gt("Arena mode ({count}): {models}", {
          count: selectedEntries.length,
          models: selectedEntries.map((entry) => entry.fullLabel).join(", "),
        })
      : gt("Arena mode: compare multiple models");

  const renderModelRow = (item: ArenaFlatModelItem, showProviderName: boolean) => {
    const checked = isSelected(item);
    const customDisabledReason = props.getModelDisabledReason?.(item.instanceId, item.slug) ?? null;
    const capDisabledReason =
      !checked && draftSelections.length >= ARENA_MAX_CANDIDATES
        ? gt("At most {max} models can run in an arena.", { max: ARENA_MAX_CANDIDATES })
        : null;
    const disabledReason = customDisabledReason ?? capDisabledReason;

    const button = (
      <button
        key={item.key}
        type="button"
        role="checkbox"
        aria-checked={checked}
        disabled={disabledReason !== null}
        onClick={() => handleToggleItem(item)}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors outline-none",
          "hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          checked && "bg-primary/8",
          disabledReason !== null && "cursor-not-allowed opacity-45 hover:bg-transparent",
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
    );

    if (disabledReason === null) return button;
    return (
      <Tooltip key={item.key}>
        <TooltipTrigger render={button} />
        <TooltipPopup side="right">{disabledReason}</TooltipPopup>
      </Tooltip>
    );
  };

  return (
    <Popover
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
            <PopoverTrigger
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
                        key={`${entry.selection.instanceId}:${entry.selection.model}`}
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

      <PopoverPopup
        {...composerFloatingLayerProps}
        ref={popupRef}
        initialFocus={isCoarsePointer ? popupRef : searchInputRef}
        align={props.popupAlign ?? "start"}
        side="top"
        collisionAvoidance={{ side: "shift", align: "shift" }}
        padding="none"
        touchBackdrop
        className="w-screen max-w-88 overflow-hidden before:hidden"
        data-arena-model-picker-content="true"
      >
        <div className="flex max-h-[min(26rem,var(--available-height))] flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
              <TrophyIcon className="size-3.5 text-primary" />
              <span>{gt("Arena models")}</span>
            </div>
            <span className="text-xs tabular-nums text-muted-foreground">
              {gt("{count}/{max}", {
                count: draftSelections.length,
                max: ARENA_MAX_CANDIDATES,
              })}
            </span>
          </div>

          <div className="flex items-center gap-2 border-b border-border/70 px-3 py-1.5">
            <SearchIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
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
              onMouseDown={(event) => event.stopPropagation()}
              onTouchStart={(event) => event.stopPropagation()}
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

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
            {searchQuery.trim().length > 0 ? (
              searchItems.length > 0 ? (
                <div className="flex flex-col gap-0.5">
                  {searchItems.map((item) => renderModelRow(item, true))}
                </div>
              ) : (
                <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                  {gt("No models found")}
                </p>
              )
            ) : sections.length > 0 ? (
              <div className="flex flex-col gap-2">
                {sections.map((section) => (
                  <div key={section.entry.instanceId} className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-muted-foreground">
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
                    {section.items.map((item) => renderModelRow(item, false))}
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                {gt("No ready providers available")}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border/70 bg-muted/30 px-3 py-2">
            <span className="min-w-0 truncate text-xs text-muted-foreground">
              {draftSelections.length < 2
                ? gt("Pick at least 2 models")
                : gt("{count} selected · Separate worktrees", {
                    count: draftSelections.length,
                  })}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {draftSelections.length > 0 || isArenaActive ? (
                <Button type="button" variant="ghost" size="xs" onClick={exitArena}>
                  {gt("Exit arena")}
                </Button>
              ) : null}
              <Button
                type="button"
                variant={draftSelections.length >= 2 ? "default" : "outline"}
                size="xs"
                onClick={() => closePicker()}
              >
                {draftSelections.length >= 2 ? gt("Done") : gt("Close")}
              </Button>
            </div>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
});
