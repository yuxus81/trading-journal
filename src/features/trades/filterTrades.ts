import type { Trade } from '@/types/db';
import type { TradeFilters } from '@/store/uiStore';
import { splitNews } from '@/lib/newsImpact';
import { stepKey } from '@/lib/strategy';
import { isMissed } from '@/features/metrics/calc';

/** Applies the shared trade filters (kind, result, strategy blocks, setup, asset, news, time-of-day). */
export function filterTrades(trades: Trade[], f: TradeFilters): Trade[] {
  return trades.filter((t) => {
    const missed = isMissed(t);
    if (f.kind === 'trade' && missed) return false;
    if (f.kind === 'missed' && !missed) return false;
    // A missed trade's PnL is hypothetical, so it is neither a win nor a loss.
    if (f.result === 'wins' && (missed || !(t.pnl > 0))) return false;
    if (f.result === 'losses' && (missed || !(t.pnl < 0))) return false;
    if (f.blocks.length > 0) {
      const keys = new Set(t.strategy.map(stepKey));
      if (!f.blocks.every((b) => keys.has(b))) return false;
    }
    if (f.setups.length > 0 && !f.setups.some((s) => t.setups.includes(s))) return false;
    if (f.asset && t.asset !== f.asset) return false;
    if (f.news.length > 0 && !t.news.some((e) => f.news.includes(splitNews(e).name))) return false;
    if (f.weekEvents.length > 0 && !f.weekEvents.some((n) => (t.week_events ?? []).includes(n)))
      return false;
    const time = t.exec_time?.slice(0, 5);
    if (f.timeFrom && (!time || time < f.timeFrom)) return false;
    if (f.timeTo && (!time || time > f.timeTo)) return false;
    return true;
  });
}
