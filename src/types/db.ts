export type AccountType = 'backtest' | 'demo' | 'eval' | 'funded' | 'live';
export type Direction = 'long' | 'short';
/** 'trade' = executed position; 'missed' = Learning (missed trade, no-trade day), never counted in metrics. */
export type TradeKind = 'trade' | 'missed';
/**
 * One building block in a trade's strategy chain, written freshly for each
 * trade: { cat: 'Liquidity', name: 'Asia Session High', tf: null, color: 'amber' }.
 * `cat` is the category as typed (may be empty), `color` a TagColor.
 */
export interface StrategyStep {
  cat: string;
  name: string;
  tf?: string | null;
  color?: string | null;
}

export interface Account {
  id: string;
  user_id: string;
  name: string;
  account_type: AccountType;
  starting_capital: number;
  currency: string;
  created_at: string;
}

export interface Trade {
  id: string;
  account_id: string;
  user_id: string;
  /** '' for Learning entries. */
  asset: string;
  /** Optional own name, e.g. "Pre NFP". */
  title: string | null;
  trade_date: string;
  exec_time: string | null;
  pnl: number;
  rating: number | null;
  news: string[];
  week_events: string[];
  direction: Direction | null;
  r_multiple: number | null;
  setups: string[];
  smt: boolean;
  confidence: number | null;
  notes: string | null;
  kind: TradeKind;
  strategy: StrategyStep[];
  created_at: string;
}

export interface TradeImage {
  id: string;
  trade_id: string;
  user_id: string;
  storage_path: string;
  created_at: string;
}

export interface Setup {
  id: string;
  user_id: string;
  name: string;
  color: string;
}

export interface NewsTag {
  id: string;
  user_id: string;
  name: string;
  color: string;
  created_at: string;
}

/** Reusable coloured tag for recurring weekly events (CPI week, NFP week, …). */
export interface WeekEvent {
  id: string;
  user_id: string;
  name: string;
  color: string;
  created_at: string;
}

export type NewAccount = Pick<Account, 'name' | 'account_type' | 'starting_capital' | 'currency'>;
export type NewTrade = Omit<Trade, 'id' | 'user_id' | 'created_at'>;
export type UpdateTrade = Partial<Omit<Trade, 'id' | 'user_id' | 'account_id' | 'created_at'>>;
