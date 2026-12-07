import { describe, expect, it } from 'vitest';
import { filterTrades } from './filterTrades';
import type { TradeFilters } from '@/store/uiStore';
import type { Trade } from '@/types/db';

const base: TradeFilters = {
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

function t(p: Partial<Trade>): Trade {
  return {
    id: Math.random().toString(36),
    account_id: 'a',
    user_id: 'u',
    asset: 'MNQ',
    title: null,
    trade_date: '2026-01-01',
    exec_time: null,
    pnl: 0,
    rating: null,
    news: [],
    week_events: [],
    direction: null,
    r_multiple: null,
    setups: [],
    smt: false,
    confidence: null,
    notes: null,
    kind: 'trade',
    strategy: [],
    created_at: '2026-01-01T00:00:00Z',
    ...p,
  };
}

describe('filterTrades', () => {
  const win = t({ pnl: 100, strategy: [{ cat: 'liquidity', name: 'Asia Session High' }, { cat: 'confirmation', name: 'FVG', tf: '5m' }] });
  const loss = t({ pnl: -50, strategy: [{ cat: 'liquidity', name: 'Asia Session High' }] });
  const missed = t({ pnl: 300, kind: 'missed', strategy: [{ cat: 'liquidity', name: 'Asia Session High' }] });
  const all = [win, loss, missed];

  it('splits by kind', () => {
    expect(filterTrades(all, { ...base, kind: 'missed' })).toEqual([missed]);
    expect(filterTrades(all, { ...base, kind: 'trade' })).toEqual([win, loss]);
  });

  it('never counts a missed trade as a win or a loss', () => {
    expect(filterTrades(all, { ...base, result: 'wins' })).toEqual([win]);
    expect(filterTrades(all, { ...base, result: 'losses' })).toEqual([loss]);
  });

  // Old-format steps (category key, no colour) — keys come from the German label.
  it('requires every selected block (AND), timeframe included', () => {
    expect(filterTrades(all, { ...base, blocks: ['liquidität:asia session high'] })).toHaveLength(3);
    expect(
      filterTrades(all, { ...base, blocks: ['liquidität:asia session high', 'bestätigung:5m fvg'] }),
    ).toEqual([win]);
    expect(filterTrades(all, { ...base, blocks: ['bestätigung:1m fvg'] })).toEqual([]);
  });
});
