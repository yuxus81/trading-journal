import type { StrategyBlock, StrategyCategory, StrategyStep } from '@/types/db';
import type { TagColor } from '@/components/ui/Tag';

/**
 * The strategy builder's vocabulary. A trade's strategy is an ordered chain of
 * blocks — liquidity taken, the confirmation it created, the entry, the target —
 * so "Asia Session High → 5m FVG → 1m CISD → Entry" is stored as data, not as
 * one opaque setup name. That makes every block individually filterable and
 * measurable (which liquidity works, which confirmation fails).
 */
export interface CategoryMeta {
  id: StrategyCategory;
  label: string;
  /** One-word role shown above the block name in the chain. */
  short: string;
  color: TagColor;
  /** Category the palette jumps to after a block of this one is added. */
  next: StrategyCategory;
}

// Colours avoid green (reads as profit) and violet (reads as "selected").
export const CATEGORIES: CategoryMeta[] = [
  { id: 'context', label: 'Kontext', short: 'Kontext', color: 'gray', next: 'liquidity' },
  { id: 'liquidity', label: 'Liquidität', short: 'Liquidität', color: 'amber', next: 'confirmation' },
  { id: 'confirmation', label: 'Bestätigung', short: 'Bestätigung', color: 'teal', next: 'confirmation' },
  { id: 'entry', label: 'Entry', short: 'Entry', color: 'blue', next: 'target' },
  { id: 'target', label: 'Ziel', short: 'Ziel', color: 'pink', next: 'target' },
];

export const CATEGORY: Record<StrategyCategory, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<StrategyCategory, CategoryMeta>;

export const TIMEFRAMES = ['1m', '3m', '5m', '15m', '1h', '4h', 'D'] as const;

/** Categories where a timeframe is usually part of the meaning ("5m FVG"). */
export const TF_CATEGORIES: StrategyCategory[] = ['confirmation', 'entry'];

/** Starter library, written to the user's own table on first use. */
export const DEFAULT_BLOCKS: StrategyBlock[] = [
  ...['Daily Bias bullish', 'Daily Bias bearish', 'HTF PD-Array', 'Premium', 'Discount', 'NY AM Killzone', 'London Killzone'].map(
    (name) => ({ name, category: 'context' as const }),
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
  ].map((name) => ({ name, category: 'liquidity' as const })),
  ...['FVG', 'CISD', 'MSS', 'BOS', 'iFVG', 'Order Block', 'Breaker', 'Displacement'].map((name) => ({
    name,
    category: 'confirmation' as const,
  })),
  ...['Entry', 'Entry im FVG', 'Entry auf CE (50 %)', 'Limit Order', 'Market Entry', 'Retest'].map((name) => ({
    name,
    category: 'entry' as const,
  })),
  ...['Gegenüberliegende Liquidität', 'Session High / Low', 'Equal Highs / Lows', 'Fixes R-Ziel', 'Draw on Liquidity'].map(
    (name) => ({ name, category: 'target' as const }),
  ),
];

const VALID = new Set<StrategyCategory>(CATEGORIES.map((c) => c.id));

/** jsonb from the DB is untrusted shape-wise: keep only well-formed steps. */
export function normalizeStrategy(raw: unknown): StrategyStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (s): s is StrategyStep =>
        !!s && typeof s === 'object' && typeof (s as StrategyStep).name === 'string' && VALID.has((s as StrategyStep).cat),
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

/** Identity of a chain, used to de-duplicate "recently used" chains. */
export function strategySignature(steps: StrategyStep[]): string {
  return steps.map((s) => `${s.cat}:${s.tf ?? ''}:${s.name}`).join('>');
}

/** Identity of a single block in filters and stats ("5m FVG" ≠ "1m FVG"). */
export function stepKey(s: StrategyStep): string {
  return `${s.cat}:${stepLabel(s)}`;
}
