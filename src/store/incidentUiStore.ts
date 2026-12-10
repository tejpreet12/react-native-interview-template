import { create } from "zustand";

interface IncidentUiState {
  expanded: Record<string, boolean>;
  drafts: Record<string, string>;
  toggleExpanded: (id: string) => void;
  setDraft: (id: string, text: string) => void;
  reset: () => void;
}

export const useIncidentUiStore = create<IncidentUiState>()((set) => ({
  expanded: {},
  drafts: {},
  toggleExpanded: (id) =>
    set((state) => ({
      expanded: { ...state.expanded, [id]: !state.expanded[id] },
    })),
  setDraft: (id, text) =>
    set((state) => ({
      drafts: { ...state.drafts, [id]: text },
    })),
  reset: () => set({ expanded: {}, drafts: {} }),
}));
