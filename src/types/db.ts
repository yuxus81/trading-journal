export type AccountType = 'backtest' | 'demo' | 'eval' | 'funded' | 'live';
export type Direction = 'long' | 'short';
/** 'trade' = executed position; 'missed' = missed trade / learning, never counted in metrics. */
export type TradeKind = 'trade' | 'missed';
/** Key of one of the user's strategy categories (strategy_categories.key). */
export type StrategyCategory = string;

/** A strategy category as the user defined it: renameable, recolourable, ordered. */
export interface StrategyCategoryDef {
  id?: string;
  /** Stable identity stored on blocks and trade steps; never changes on rename. */
  key: string;
  name: string;
  /** TagColor */
  color: string;
  position: number;
}

/** One building block in a trade's strategy chain, e.g. { cat: 'confirmation', name: 'FVG', tf: '5m' }. */
export interface StrategyStep {
  cat: StrategyCategory;
  name: string;
  tf?: string | null;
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
  asset: string;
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

/** A reusable block in the strategy builder library. */
export interface StrategyBlock {
  id?: string;
  name: string;
  category: StrategyCategory;
  /** Own colour (TagColor); null/absent = the category's colour. */
  color?: string | null;
}

export type NewAccount = Pick<Account, 'name' | 'account_type' | 'starting_capital' | 'currency'>;
export type NewTrade = Omit<Trade, 'id' | 'user_id' | 'created_at'>;
export type UpdateTrade = Partial<Omit<Trade, 'id' | 'user_id' | 'account_id' | 'created_at'>>;
