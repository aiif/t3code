import { create } from "zustand";

interface ArenaDraftStore {
  readonly keys: ReadonlySet<string>;
  readonly mark: (key: string) => void;
  readonly clear: (key: string) => void;
}

/**
 * Drafts opened from the Arena page that should show the arena setup banner.
 * The draft itself stays a normal composer; this only changes what the
 * composer says and seeds the multi-model selection.
 */
export const useArenaDraftStore = create<ArenaDraftStore>((set) => ({
  keys: new Set(),
  mark: (key) =>
    set((state) => (state.keys.has(key) ? state : { keys: new Set([...state.keys, key]) })),
  clear: (key) =>
    set((state) => {
      if (!state.keys.has(key)) return state;
      const next = new Set(state.keys);
      next.delete(key);
      return { keys: next };
    }),
}));

export function markArenaDraft(key: string): void {
  useArenaDraftStore.getState().mark(key);
}
