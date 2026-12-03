import type { StrategyBlock, StrategyCategoryDef, StrategyStep } from '@/types/db';

/**
 * The strategy builder's vocabulary. A trade's strategy is an ordered chain of
 * blocks — liquidity taken, the confirmation it created, the entry, the target —
 * so "Asia Session High → 5m FVG → 1m CISD → Entry" is stored as data, not as
 * one opaque setup name. That makes every block individually filterable and
 * measurable.
 *
 * Categories and timeframes belong to the user (tables strategy_categories /
 * strategy_settings). What follows are the starting values, also used as the
 * fallback while those tables do not exist yet.
 */

// Colours avoid green (reads as profit) and violet (reads as "selected").
export const DEFAULT_CATEGORIES: StrategyCategoryDef[] = [
  { key: 'context', name: 'Kontext', color: 'gray', position: 0 },
  { key: 'liquidity', name: 'Liquidität', color: 'amber', position: 1 },
  { key: 'confirmation', name: 'Bestätigung', color: 'teal', position: 2 },
  { key: 'entry', name: 'Entry', color: 'blue', position: 3 },
  { key: 'target', name: 'Ziel', color: 'pink', position: 4 },
];

export const DEFAULT_TIMEFRAMES = ['1m', '3m', '5m', '15m', '1h', '4h', 'D'];

/**
 * Categories whose blocks usually come several in a row (5m FVG → 1m CISD):
 * after adding one, the palette stays on that category instead of moving on.
 */
const REPEATING = new Set(['confirmation', 'target']);

/** Category the palette jumps to after a block of `key` was added. */
export function nextCategory(categories: StrategyCategoryDef[], key: string): string {
  if (REPEATING.has(key)) return key;
  const i = categories.findIndex((c) => c.key === key);
  if (i < 0) return key;
  return categories[Math.min(i + 1, categories.length - 1)]!.key;
}

/** Starter library, written to the user's own table on first use. */
export const DEFAULT_BLOCKS: StrategyBlock[] = [
  ...['Daily Bias bullish', 'Daily Bias bearish', 'HTF PD-Array', 'Premium', 'Discount', 'NY AM Killzone', 'London Killzone'].map(
    (name) => ({ name, category: 'context' }),
  ),
  ...[
    'Asia Session High',
    'Asia Session Low',
    'London Session High',
    'London Session Low',
    'Previous Day High',
    'Previous Day Low',
    'Previous Week High',
    'Previous Week Low',
    'Equal Highs',
    'Equal Lows',
    'HTF FVG',
    'Key Level',
  ].map((name) => ({ name, category: 'liquidity' })),
  ...['FVG', 'CISD', 'MSS', 'BOS', 'iFVG', 'Order Block', 'Breaker', 'Displacement'].map((name) => ({
    name,
    category: 'confirmation',
  })),
  ...['Entry', 'Entry im FVG', 'Entry auf CE (50 %)', 'Limit Order', 'Market Entry', 'Retest'].map((name) => ({
    name,
    category: 'entry',
  })),
  ...['Gegenüberliegende Liquidität', 'Session High / Low', 'Equal Highs / Lows', 'Fixes R-Ziel', 'Draw on Liquidity'].map(
    (name) => ({ name, category: 'target' }),
  ),
];

/** jsonb from the DB is untrusted shape-wise: keep only well-formed steps. */
export function normalizeStrategy(raw: unknown): StrategyStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (s): s is StrategyStep =>
        !!s &&
        typeof s === 'object' &&
        typeof (s as StrategyStep).name === 'string' &&
        typeof (s as StrategyStep).cat === 'string' &&
        (s as StrategyStep).cat !== '',
    )
    .map((s) => ({ cat: s.cat, name: s.name, tf: s.tf ?? null }));
}

/** "5m FVG" — the timeframe reads as part of the block name. */
export function stepLabel(s: StrategyStep): string {
  return s.tf ? `${s.tf} ${s.name}` : s.name;
}

/** Plain-text chain for CSV / tooltips: "Asia Session High → 5m FVG → 1m CISD → Entry". */
export function strategyText(steps: StrategyStep[]): string {
  return steps.map(stepLabel).join(' → ');
}

/** Identity of a chain. */
export function strategySignature(steps: StrategyStep[]): string {
  return steps.map((s) => `${s.cat}:${s.tf ?? ''}:${s.name}`).join('>');
}

/** Identity of a single block in filters and stats ("5m FVG" ≠ "1m FVG"). */
export function stepKey(s: StrategyStep): string {
  return `${s.cat}:${stepLabel(s)}`;
}

const UNIT_SECONDS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
  w: 604800,
  mo: 2592000,
};

/**
 * Length of a timeframe label in seconds, for sorting: "30s", "5m", "1h",
 * "H4", "4H", "D", "1D", "W", "M". Unknown labels sort last (Infinity).
 */
export function timeframeSeconds(label: string): number {
  const t = label.trim();
  if (t === 'M') return UNIT_SECONDS.mo!; // capital M alone = month, as on TradingView
  const lower = t.toLowerCase();
  let m = lower.match(/^(\d+(?:\.\d+)?)\s*(s|sec|m|min|h|d|w|mo)$/);
  if (m) {
    const unit = m[2] === 'sec' ? 's' : m[2] === 'min' ? 'm' : m[2]!;
    return Number(m[1]) * UNIT_SECONDS[unit]!;
  }
  m = lower.match(/^(s|m|h|d|w)\s*(\d+)?$/);
  if (m) return Number(m[2] ?? 1) * UNIT_SECONDS[m[1]!]!;
  return Infinity;
}

/** Shortest first; labels that can't be read keep their order at the end. */
export function sortTimeframes(list: string[]): string[] {
  return list
    .map((label, i) => ({ label, i, s: timeframeSeconds(label) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.label);
}

/** A fresh, stable key for a user-created category. */
export function newCategoryKey(): string {
  return `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
