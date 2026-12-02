import { useState } from 'react';
import { Money } from '@/components/ui';
import { CATEGORIES } from '@/lib/strategy';
import { CAT_STYLE } from '@/features/trades/strategy/StrategyFlow';
import type { BlockStat } from '@/features/metrics/types';

interface BlockBreakdownProps {
  data: BlockStat[];
  currency: string;
}

const COLLAPSED = 8;

/**
 * One row per strategy block: how often it was part of the trade, how often
 * that trade won, and what it made. Answers "which liquidity / which
 * confirmation actually works" — the reason the strategy is stored as blocks.
 */
export function BlockBreakdown({ data, currency }: BlockBreakdownProps) {
  const [all, setAll] = useState(false);
  const order = (b: BlockStat) => CATEGORIES.findIndex((c) => c.id === b.step.cat);
  const rows = [...data].sort((a, b) => order(a) - order(b) || b.count - a.count);
  const shown = all ? rows : rows.slice(0, COLLAPSED);

  const GRID = 'grid grid-cols-[minmax(0,1fr)_3rem_minmax(6rem,10rem)_4rem_6rem] items-center gap-3';

  return (
    <div className="flex flex-col">
      <div className={`${GRID} hidden border-b border-border pb-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-text-dim sm:grid`}>
        <span>Baustein</span>
        <span className="text-right">Trades</span>
        <span>Winrate</span>
        <span className="text-right">Ø R</span>
        <span className="text-right">PnL</span>
      </div>
      {shown.map((b) => {
        const decided = b.wins + b.losses;
        const wr = decided > 0 ? b.wins / decided : null;
        const avgR = b.rCount > 0 ? b.rSum / b.rCount : null;
        const chip = (
          <span
            className={`inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${CAT_STYLE[b.step.cat].soft}`}
          >
            {b.step.tf && <span className="num opacity-75">{b.step.tf}</span>}
            <span className="truncate">{b.step.name}</span>
          </span>
        );
        const bar = (
          <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-border">
            {wr !== null && (
              <span
                className={`absolute inset-y-0 left-0 rounded-full ${wr >= 0.5 ? 'bg-profit/70' : 'bg-loss/70'}`}
                style={{ width: `${Math.max(4, wr * 100)}%` }}
              />
            )}
          </span>
        );
        const wrText = wr !== null ? `${Math.round(wr * 100)}%` : '—';
        const rText = avgR !== null ? `${avgR > 0 ? '+' : ''}${avgR.toFixed(2)}` : '—';
        return (
          <div key={b.key} className="border-b border-border/50 py-2 last:border-0">
            {/* Phone: two lines — block and PnL, then the winrate bar with counts. */}
            <div className="flex flex-col gap-1.5 sm:hidden">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0">{chip}</span>
                <Money value={b.netPnl} currency={currency} signed className="shrink-0 text-sm font-medium" />
              </div>
              <div className="flex items-center gap-2">
                {bar}
                <span className="num shrink-0 text-[11px] text-text-dim">
                  {wrText} · {b.count} {b.count === 1 ? 'Trade' : 'Trades'}
                  {avgR !== null && ` · Ø ${rText}R`}
                </span>
              </div>
            </div>
            <div className={`${GRID} hidden sm:grid`}>
              <span className="min-w-0">{chip}</span>
              <span className="num text-right text-sm text-text-muted">{b.count}</span>
              <span className="flex items-center gap-2">
                {bar}
                <span className="num w-9 text-right text-xs text-text-muted">{wrText}</span>
              </span>
              <span className="num text-right text-xs text-text-muted">{rText}</span>
              <Money value={b.netPnl} currency={currency} signed className="text-right text-sm font-medium" />
            </div>
          </div>
        );
      })}
      {rows.length > COLLAPSED && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-2 w-fit text-xs text-text-dim transition-colors hover:text-text"
        >
          {all ? 'Weniger anzeigen' : `Alle ${rows.length} Bausteine anzeigen`}
        </button>
      )}
    </div>
  );
}
