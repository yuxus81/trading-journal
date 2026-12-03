import { supabase } from '@/lib/supabase';
import { joinNews, splitNews } from '@/lib/newsImpact';
import { normalizeStrategy } from '@/lib/strategy';
import type { NewTrade, Trade, UpdateTrade } from '@/types/db';

export async function listTrades(accountId: string): Promise<Trade[]> {
  const { data, error } = await supabase
    .from('trades')
    .select('*')
    .eq('account_id', accountId)
    .order('trade_date', { ascending: false })
    .order('exec_time', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(normalizeTrade);
}

/** All trades across every account (RLS-scoped to the user). Used by CSV backup. */
export async function listAllTrades(): Promise<Trade[]> {
  const { data, error } = await supabase
    .from('trades')
    .select('*')
    .order('trade_date', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(normalizeTrade);
}

export async function getTrade(id: string): Promise<Trade> {
  const { data, error } = await supabase.from('trades').select('*').eq('id', id).single();
  if (error) throw error;
  return normalizeTrade(data);
}

export async function createTrade(t: NewTrade): Promise<Trade> {
  return normalizeTrade(await withOptionalColumns(t, (p) => supabase.from('trades').insert(p).select().single()));
}

export async function updateTrade(id: string, patch: UpdateTrade): Promise<Trade> {
  return normalizeTrade(
    await withOptionalColumns(patch, (p) => supabase.from('trades').update(p).eq('id', id).select().single()),
  );
}

/** Thrown when a trade needs a column whose migration has not been run yet. */
export class MissingMigrationError extends Error {
  constructor(public column: string) {
    super(`Spalte "${column}" fehlt in der Datenbank.`);
    this.name = 'MissingMigrationError';
  }
}

// Columns added by later migrations. Until the SQL is run, a save that only
// carries their default value is retried without them, so logging trades never
// breaks. A save that carries a real value (a missed trade, a strategy chain)
// is refused instead: dropping it silently would store a missed trade as a real
// one and move every statistic.
const OPTIONAL_COLUMNS: { column: string; isDefault: (v: unknown) => boolean }[] = [
  { column: 'week_events', isDefault: () => true },
  { column: 'setups', isDefault: () => true },
  { column: 'kind', isDefault: (v) => v === undefined || v === 'trade' },
  { column: 'strategy', isDefault: (v) => !Array.isArray(v) || v.length === 0 },
];

async function withOptionalColumns<T extends object>(
  payload: T,
  run: (p: T) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>,
): Promise<unknown> {
  let current = payload;
  for (let attempt = 0; attempt <= OPTIONAL_COLUMNS.length; attempt++) {
    const res = await run(current);
    if (!res.error) return res.data;
    const missing = OPTIONAL_COLUMNS.find((c) => c.column in current && isMissingColumn(res.error!, c.column));
    if (!missing) throw res.error;
    const value = (current as Record<string, unknown>)[missing.column];
    if (!missing.isDefault(value)) throw new MissingMigrationError(missing.column);
    current = stripColumn(current, missing.column);
  }
  throw new Error('Speichern fehlgeschlagen.');
}

export async function deleteTrade(id: string): Promise<void> {
  const { error } = await supabase.from('trades').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Trades store setup / news / week-event tags as name strings, not tag ids, so
 * renaming a tag has to rewrite the history or old trades silently detach from
 * it. Deleting a tag deliberately does NOT touch trades — the label stays on
 * past entries (still filterable), it just leaves the picker.
 *
 * `news` / `week_events` are jsonb columns; PostgREST's `contains` filter turns
 * a JS array into a Postgres array literal (`cs.{…}`) that a jsonb column
 * rejects, so the match is done client-side rather than as a query.
 */
export async function renameSetupOnTrades(oldName: string, newName: string): Promise<void> {
  await renameJsonbTag('setups', oldName, newName);
}

export async function renameNewsOnTrades(oldName: string, newName: string): Promise<void> {
  if (oldName === newName) return;
  const affected = (await listAllTrades()).filter((t) => t.news.some((e) => splitNews(e).name === oldName));
  for (const t of affected) {
    const next = Array.from(
      new Set(
        t.news.map((e) => {
          const { name, impact } = splitNews(e);
          return name === oldName ? joinNews(newName, impact) : e;
        }),
      ),
    );
    const { error } = await supabase.from('trades').update({ news: next }).eq('id', t.id);
    if (error) throw error;
  }
}

export async function renameWeekEventOnTrades(oldName: string, newName: string): Promise<void> {
  await renameJsonbTag('week_events', oldName, newName);
}

/**
 * Renaming a library block renames it inside every trade's strategy chain too,
 * so stats and filters keep counting old and new trades as one block.
 */
export async function renameStrategyBlockOnTrades(category: string, oldName: string, newName: string): Promise<void> {
  if (oldName === newName) return;
  const affected = (await listAllTrades()).filter((t) =>
    t.strategy.some((s) => s.cat === category && s.name === oldName),
  );
  for (const t of affected) {
    const next = t.strategy.map((s) => (s.cat === category && s.name === oldName ? { ...s, name: newName } : s));
    const { error } = await supabase.from('trades').update({ strategy: next }).eq('id', t.id);
    if (error) throw error;
  }
}

async function renameJsonbTag(
  column: 'news' | 'week_events' | 'setups',
  oldName: string,
  newName: string,
): Promise<void> {
  if (oldName === newName) return;
  const affected = (await listAllTrades()).filter((t) => t[column].includes(oldName));
  for (const t of affected) {
    const next = Array.from(new Set(t[column].map((n) => (n === oldName ? newName : n))));
    const { error } = await supabase.from('trades').update({ [column]: next }).eq('id', t.id);
    if (error) throw error;
  }
}

/** Columns can be missing (pre-migration) or null — always hand the app complete values. */
function normalizeTrade(row: unknown): Trade {
  const t = row as Trade;
  return {
    ...t,
    news: t.news ?? [],
    week_events: t.week_events ?? [],
    setups: t.setups ?? [],
    kind: t.kind === 'missed' ? 'missed' : 'trade',
    strategy: normalizeStrategy(t.strategy),
  };
}

function stripColumn<T extends object>(payload: T, column: string): T {
  const clone = { ...(payload as Record<string, unknown>) };
  delete clone[column];
  return clone as T;
}

function isMissingColumn(err: { code?: string; message?: string }, column: string): boolean {
  // PGRST204 names the column ("Could not find the 'kind' column …"). Match on
  // the name itself: matching the code alone would blame whichever optional
  // column happens to be checked first.
  const msg = err.message ?? '';
  return new RegExp(`\\b${column}\\b`).test(msg) && /column|schema cache/i.test(msg);
}
