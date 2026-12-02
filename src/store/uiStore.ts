import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ResultFilter = 'all' | 'wins' | 'losses';
export type KindFilter = 'all' | 'trade' | 'missed';

export interface TradeFilters {
  result: ResultFilter;
  kind: KindFilter;
  /** Strategy blocks (stepKey) a trade must ALL contain. */
  blocks: string[];
  setups: string[];
  asset: string | null;
  news: string[];
  weekEvents: string[];
  timeFrom: string | null;
  timeTo: string | null;
}

const emptyFilters: TradeFilters = {
  result: 'all',
  kind: 'all',
  blocks: [],
  setups: [],
  asset: null,
  news: [],
  weekEvents: [],
  timeFrom: null,
  timeTo: null,
};

interface UiState {
  activeAccountId: string | null;
  setActiveAccount: (id: string | null) => void;
  tradeFilters: TradeFilters;
  setTradeFilters: (patch: Partial<TradeFilters>) => void;
  resetFilters: () => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      activeAccountId: null,
      setActiveAccount: (id) => set({ activeAccountId: id }),
      tradeFilters: emptyFilters,
      setTradeFilters: (patch) => set((s) => ({ tradeFilters: { ...s.tradeFilters, ...patch } })),
      resetFilters: () => set({ tradeFilters: emptyFilters }),
    }),
    {
      name: 'trading-journal.ui',
      // Only the active account survives reloads; filters reset per session.
      partialize: (s) => ({ activeAccountId: s.activeAccountId }),
    },
  ),
);
