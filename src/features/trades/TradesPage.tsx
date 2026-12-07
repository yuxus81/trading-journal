import { useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTrades } from './useTrades';
import { useSetups } from './useSetups';
import { useNewsTags } from './useNewsTags';
import { useWeekEvents } from './useWeekEvents';
import { filterTrades } from './filterTrades';
import { TradeFilters } from './TradeFilters';
import { TradesTable } from './TradesTable';
import { useAccounts } from '@/features/accounts/useAccounts';
import { useUiStore } from '@/store/uiStore';
import { isMissed } from '@/features/metrics/calc';
import { stepKey } from '@/lib/strategy';
import type { StrategyStep } from '@/types/db';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, EmptyState, Money, Spinner, TradesIcon } from '@/components/ui';

export function TradesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const activeAccountId = useUiStore((s) => s.activeAccountId);
  const filters = useUiStore((s) => s.tradeFilters);
  const { data: accounts } = useAccounts();
  const { data: trades, isLoading } = useTrades(activeAccountId);
  const { data: setups } = useSetups();
  const { data: newsTags } = useNewsTags();
  const { data: weekEventTags } = useWeekEvents();

  const account = accounts?.find((a) => a.id === activeAccountId) ?? null;
  const currency = account?.currency ?? 'USD';

  const assets = useMemo(() => [...new Set((trades ?? []).filter((t) => t.asset.trim() && !isMissed(t)).map((t) => t.asset))], [trades]);
  const filtered = useMemo(() => filterTrades(trades ?? [], filters), [trades, filters]);

  const newTrade = () => navigate('/trades/new', { state: { backgroundLocation: location } });

  const netFiltered = filtered.filter((t) => !isMissed(t)).reduce((s, t) => s + t.pnl, 0);
  const blocksInUse = useMemo(() => {
    const map = new Map<string, StrategyStep>();
    for (const t of trades ?? []) for (const s of t.strategy) if (!map.has(stepKey(s))) map.set(stepKey(s), s);
    return [...map.entries()].map(([key, step]) => ({ key, step }));
  }, [trades]);

  if (!activeAccountId) {
    return (
      <EmptyState
        icon={<TradesIcon />}
        title="Kein Konto gewählt"
        description="Wähle oben ein Konto oder lege unter Konten ein neues an."
        action={<Button onClick={() => navigate('/accounts')}>Zu den Konten</Button>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Trades"
        subtitle={
          <span className="flex items-center gap-2">
            <span className="num">{filtered.length}</span> Trades in Ansicht
            {filtered.length > 0 && (
              <>
                <span className="text-border-strong">·</span>
                <Money value={netFiltered} currency={currency} signed className="text-sm font-medium" />
              </>
            )}
          </span>
        }
      />

      <TradeFilters
        assets={assets}
        setups={setups ?? []}
        newsTags={newsTags ?? []}
        weekEventTags={weekEventTags ?? []}
        blocks={blocksInUse}
      />

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner className="h-6 w-6" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={trades && trades.length > 0 ? 'Keine Treffer' : 'Noch keine Trades'}
          description={
            trades && trades.length > 0
              ? 'Passe die Filter an, um Trades zu sehen.'
              : 'Trage deinen ersten Trade ein, um Kennzahlen zu sammeln.'
          }
          action={<Button onClick={newTrade}>+ Neuer Trade</Button>}
        />
      ) : (
        <TradesTable trades={filtered} currency={currency} />
      )}
    </div>
  );
}
