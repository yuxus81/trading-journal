import type { Account, Trade } from '@/types/db';
import { stepKey } from '@/lib/strategy';
import type { BlockStat, EquityPoint, Metrics, RatingStat, SetupStat } from './types';

/**
 * Deterministic trade ordering: by trade_date, then exec_time (nulls last),
 * then created_at. Returns a new array (does not mutate the input).
 */
export function sortTrades(trades: Trade[]): Trade[] {
  return [...trades].sort((a, b) => {
    if (a.trade_date !== b.trade_date) return a.trade_date < b.trade_date ? -1 : 1;
    if (a.exec_time !== b.exec_time) {
      if (a.exec_time === null) return 1; // nulls last
      if (b.exec_time === null) return -1;
      return a.exec_time < b.exec_time ? -1 : 1;
    }
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
    return 0;
  });
}

/** starting_capital + Σ trade pnl. Never stored. */
export function currentCapital(account: Account, trades: Trade[]): number {
  // A missed trade's PnL is hypothetical — it never touched the account.
  const pnl = trades.filter((t) => !isMissed(t)).reduce((s, t) => s + t.pnl, 0);
  return account.starting_capital + pnl;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

/** Rows logged as "No Trade" are journal entries for days with no position — not trades. */
export function isNoTrade(t: Trade): boolean {
  return t.asset.trim().toLowerCase() === 'no trade';
}

/**
 * Learnings (missed trades, days without a position): never counted. Old
 * "No Trade" rows count as Learning too — the 2026-12-07 migration turns them
 * into kind 'missed', this covers them until it has run.
 */
export function isMissed(t: Trade): boolean {
  return t.kind === 'missed' || isNoTrade(t);
}

/** Entries that count as real trades in metrics, balance and calendar. */
export function isCountedTrade(t: Trade): boolean {
  return !isNoTrade(t) && !isMissed(t);
}

export function computeMetrics(trades: Trade[], account: Account): Metrics {
  // "No Trade" rows are dropped from every metric — they are not trades, so they
  // must not move the winrate, the count, the averages or the equity curve.
  // Missed trades are dropped for the same reason: their PnL never happened.
  const sorted = sortTrades(trades.filter(isCountedTrade));
  const pnls = sorted.map((t) => t.pnl);

  const wins = pnls.filter((p) => p > 0);
  const losses = pnls.filter((p) => p < 0);
  // Breakeven trades (pnl == 0) are also kept out of the winrate denominator:
  // it is wins / decided trades, not wins / all trades.
  const decided = wins.length + losses.length;

  const netPnl = pnls.reduce((s, p) => s + p, 0);
  const grossProfit = wins.reduce((s, p) => s + p, 0);
  const grossLoss = Math.abs(losses.reduce((s, p) => s + p, 0));

  const avgWin = mean(wins);
  const avgLoss = mean(losses); // negative or 0

  const rMultiples = sorted
    .map((t) => t.r_multiple)
    .filter((r): r is number => r !== null && r !== undefined);

  // Equity curve: start at starting_capital, then accumulate pnl per sorted trade.
  const equityCurve: EquityPoint[] = [{ index: 0, date: 'start', equity: account.starting_capital }];
  let running = account.starting_capital;
  sorted.forEach((t, i) => {
    running += t.pnl;
    equityCurve.push({ index: i + 1, date: t.trade_date, equity: running });
  });

  // Max drawdown: largest peak-to-trough drop across the equity curve.
  let peak = equityCurve[0]!.equity;
  let maxDrawdown = 0;
  for (const point of equityCurve) {
    if (point.equity > peak) peak = point.equity;
    const drop = peak - point.equity;
    if (drop > maxDrawdown) maxDrawdown = drop;
  }

  // Streaks over sorted trades (pnl == 0 breaks both).
  let winRun = 0;
  let lossRun = 0;
  let longestWinStreak = 0;
  let longestLossStreak = 0;
  for (const p of pnls) {
    if (p > 0) {
      winRun += 1;
      lossRun = 0;
    } else if (p < 0) {
      lossRun += 1;
      winRun = 0;
    } else {
      winRun = 0;
      lossRun = 0;
    }
    if (winRun > longestWinStreak) longestWinStreak = winRun;
    if (lossRun > longestLossStreak) longestLossStreak = lossRun;
  }

  // Breakdown by setup, sorted by net pnl desc. A trade tagged with several
  // setups counts fully toward each one (like the news/week-event tags).
  const setupMap = new Map<string, { netPnl: number; count: number }>();
  for (const t of sorted) {
    for (const s of t.setups) {
      const cur = setupMap.get(s) ?? { netPnl: 0, count: 0 };
      cur.netPnl += t.pnl;
      cur.count += 1;
      setupMap.set(s, cur);
    }
  }
  const bySetup: SetupStat[] = [...setupMap.entries()]
    .map(([setup, v]) => ({ setup, netPnl: v.netPnl, count: v.count }))
    .sort((a, b) => b.netPnl - a.netPnl);

  // Breakdown by strategy block ("Asia Session High", "5m FVG" …). A block
  // used twice in one chain still counts the trade once.
  const blockMap = new Map<string, BlockStat>();
  for (const t of sorted) {
    const seen = new Set<string>();
    for (const step of t.strategy) {
      const key = stepKey(step);
      if (seen.has(key)) continue;
      seen.add(key);
      const cur = blockMap.get(key) ?? { key, step, count: 0, wins: 0, losses: 0, netPnl: 0, rSum: 0, rCount: 0 };
      cur.count += 1;
      if (t.pnl > 0) cur.wins += 1;
      if (t.pnl < 0) cur.losses += 1;
      cur.netPnl += t.pnl;
      if (t.r_multiple != null) {
        cur.rSum += t.r_multiple;
        cur.rCount += 1;
      }
      blockMap.set(key, cur);
    }
  }
  const byBlock = [...blockMap.values()].sort((a, b) => b.count - a.count || b.netPnl - a.netPnl);

  // Breakdown by rating (1..10 that have trades), sorted ascending by rating.
  const ratingMap = new Map<number, number[]>();
  for (const t of sorted) {
    if (t.rating === null || t.rating === undefined) continue;
    const arr = ratingMap.get(t.rating) ?? [];
    arr.push(t.pnl);
    ratingMap.set(t.rating, arr);
  }
  const byRating: RatingStat[] = [...ratingMap.entries()]
    .map(([rating, arr]) => ({ rating, avgPnl: mean(arr), count: arr.length }))
    .sort((a, b) => a.rating - b.rating);

  return {
    tradeCount: sorted.length,
    netPnl,
    winrate: decided > 0 ? wins.length / decided : 0,
    avgWin,
    avgLoss,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    payoffRatio: avgLoss !== 0 ? Math.abs(avgWin / avgLoss) : null,
    avgPnlPerTrade: sorted.length > 0 ? netPnl / sorted.length : 0,
    avgR: rMultiples.length > 0 ? mean(rMultiples) : null,
    maxDrawdown,
    best: pnls.length > 0 ? Math.max(...pnls) : null,
    worst: pnls.length > 0 ? Math.min(...pnls) : null,
    longestWinStreak,
    longestLossStreak,
    equityCurve,
    bySetup,
    byBlock,
    byRating,
  };
}
