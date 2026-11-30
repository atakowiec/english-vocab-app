import { create } from "zustand";

/**
 * Whether a full-screen celebration (daily goal, level up) is showing, so other celebrations
 * (achievement unlocks) wait their turn instead of stacking modals.
 */
export const useOverlayStore = create<{ celebrating: boolean; setCelebrating: (value: boolean) => void }>(set => ({
  celebrating: false,
  setCelebrating: celebrating => set({ celebrating }),
}));
