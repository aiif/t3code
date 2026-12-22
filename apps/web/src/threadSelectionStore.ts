import { create } from "zustand";

export interface ThreadSelectionState {
  selectedThreadKeys: ReadonlySet<string>;
  anchorThreadKey: string | null;
  selectionMode: boolean;
}

interface ThreadSelectionStore extends ThreadSelectionState {
  /** The open thread looks selected, so a new selection starts from it. */
  toggleThread: (threadKey: string, openThreadKey?: string | null) => void;
  /** Requires ordered scoped thread keys from the same project. */
  rangeSelectTo: (
    threadKey: string,
    orderedThreadKeys: readonly string[],
    openThreadKey?: string | null,
  ) => void;
  clearSelection: () => void;
  removeFromSelection: (threadKeys: readonly string[]) => void;
  hasSelection: () => boolean;
  setSelectionMode: (enabled: boolean) => void;
  selectAll: (threadKeys: readonly string[]) => void;
}

const EMPTY_SET = new Set<string>();

export function getThreadKeysToDeselectAfterDelete(
  selectedThreadKeys: readonly string[],
  deletedThreadKeys: ReadonlySet<string>,
  hasThread: (threadKey: string) => boolean,
): string[] {
  return selectedThreadKeys.filter((key) => deletedThreadKeys.has(key) || !hasThread(key));
}

export const useThreadSelectionStore = create<ThreadSelectionStore>((set, get) => ({
  selectedThreadKeys: EMPTY_SET,
  anchorThreadKey: null,
  selectionMode: false,

  setSelectionMode: (selectionMode) => {
    set((state) => {
      if (state.selectionMode === selectionMode) return state;
      if (!selectionMode) {
        return { selectionMode: false, selectedThreadKeys: EMPTY_SET, anchorThreadKey: null };
      }
      return { selectionMode: true };
    });
  },

  selectAll: (threadKeys) => {
    set({
      selectedThreadKeys: new Set(threadKeys),
      selectionMode: true,
      anchorThreadKey: threadKeys[0] ?? null,
    });
  },

  toggleThread: (threadKey, openThreadKey = null) => {
    set((state) => {
      const next = new Set(state.selectedThreadKeys);
      if (next.size === 0 && openThreadKey !== null && openThreadKey !== threadKey) {
        next.add(openThreadKey);
        next.add(threadKey);
      } else if (next.has(threadKey)) {
        next.delete(threadKey);
      } else {
        next.add(threadKey);
      }
      const _keptAnchor = state.anchorThreadKey === threadKey ? null : state.anchorThreadKey;
      return {
        selectedThreadKeys: next,
        anchorThreadKey: next.has(threadKey) ? threadKey : state.anchorThreadKey,
        selectionMode: next.size > 0 || state.selectionMode,
      };
    });
  },

  rangeSelectTo: (threadKey, orderedThreadKeys, openThreadKey = null) => {
    set((state) => {
      const anchor = state.selectedThreadKeys.size === 0 ? openThreadKey : state.anchorThreadKey;
      if (anchor === null) {
        const next = new Set(state.selectedThreadKeys);
        next.add(threadKey);
        return { selectedThreadKeys: next, anchorThreadKey: threadKey, selectionMode: true };
      }

      const anchorIndex = orderedThreadKeys.indexOf(anchor);
      const targetIndex = orderedThreadKeys.indexOf(threadKey);
      if (anchorIndex === -1 || targetIndex === -1) {
        const next = new Set(state.selectedThreadKeys);
        next.add(threadKey);
        return { selectedThreadKeys: next, anchorThreadKey: threadKey, selectionMode: true };
      }

      const start = Math.min(anchorIndex, targetIndex);
      const end = Math.max(anchorIndex, targetIndex);
      const next = new Set(state.selectedThreadKeys);
      for (let i = start; i <= end; i++) {
        const key = orderedThreadKeys[i];
        if (key !== undefined) {
          next.add(key);
        }
      }
      return { selectedThreadKeys: next, anchorThreadKey: anchor, selectionMode: true };
    });
  },

  clearSelection: () => {
    const state = get();
    if (
      state.selectedThreadKeys.size === 0 &&
      state.anchorThreadKey === null &&
      !state.selectionMode
    )
      return;
    set({ selectedThreadKeys: EMPTY_SET, anchorThreadKey: null, selectionMode: false });
  },

  removeFromSelection: (threadKeys) => {
    set((state) => {
      const toRemove = new Set(threadKeys);
      let changed = false;
      const next = new Set<string>();
      for (const key of state.selectedThreadKeys) {
        if (toRemove.has(key)) {
          changed = true;
        } else {
          next.add(key);
        }
      }
      if (!changed) return state;
      const newAnchor =
        state.anchorThreadKey !== null && toRemove.has(state.anchorThreadKey)
          ? null
          : state.anchorThreadKey;
      return { selectedThreadKeys: next, anchorThreadKey: newAnchor };
    });
  },

  hasSelection: () => get().selectedThreadKeys.size > 0,
}));
