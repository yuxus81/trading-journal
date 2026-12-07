import type { StrategyStep } from '@/types/db';

/**
 * The strategy builder's vocabulary. A trade's strategy is an ordered chain of
 * blocks — liquidity taken, the confirmation it created, the entry, the target —
 * so "Asia Session High → 5m FVG → 1m CISD → Entry" is stored as data, not as
 * one opaque setup name. That makes every block individually filterable and
 * measurable.
 *
 * There is no library: each block is written freshly per trade (category,
 * name, colour, timeframe) and carries all of that itself.
 */

/**
 * Steps saved before 2026-12-07 stored a category key instead of a label and
 * got their colour from a library. The migration rewrites them; this keeps
 * them readable in case it has not run yet.
 */
const LEGACY_CATEGORIES: Record<string, { name: string; color: string }> = {
  context: { name: 'Kontext', color: 'gray' },
  liquidity: { name: 'Liquidität', color: 'amber' },
  confirmation: { name: 'Bestätigung', color: 'teal' },
  entry: { name: 'Entry', color: 'blue' },
  target: { name: 'Ziel', color: 'pink' },
};

/** The category as shown on the block. */
export function categoryLabel(s: StrategyStep): string {
  if (s.color == null && LEGACY_CATEGORIES[s.cat]) return LEGACY_CATEGORIES[s.cat]!.name;
  return s.cat;
}

/** The block's colour name (a TagColor; unknown values render gray). */
export function stepColor(s: StrategyStep): string {
  return s.color ?? LEGACY_CATEGORIES[s.cat]?.color ?? 'gray';
}

/** Context steps (bias, killzone) — dropped first when a chain must fit one line. */
export function isContextStep(s: StrategyStep): boolean {
  const c = categoryLabel(s).trim().toLowerCase();
  return c === 'context' || c === 'kontext';
}

/** jsonb from the DB is untrusted shape-wise: keep only well-formed steps. */
export function normalizeStrategy(raw: unknown): StrategyStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (s): s is StrategyStep =>
        !!s &&
        typeof s === 'object' &&
        typeof (s as StrategyStep).name === 'string' &&
        (s as StrategyStep).name.trim() !== '',
    )
    .map((s) => ({
      cat: typeof s.cat === 'string' ? s.cat : '',
      name: s.name,
      tf: typeof s.tf === 'string' && s.tf.trim() !== '' ? s.tf : null,
      color: typeof s.color === 'string' ? s.color : null,
    }));
}

/** "5m FVG" — the timeframe reads as part of the block name. */
export function stepLabel(s: StrategyStep): string {
  return s.tf ? `${s.tf} ${s.name}` : s.name;
}

/** Plain-text chain for CSV / tooltips: "Asia Session High → 5m FVG → 1m CISD → Entry". */
export function strategyText(steps: StrategyStep[]): string {
  return steps.map(stepLabel).join(' → ');
}

/**
 * Identity of a single block in filters and stats ("5m FVG" ≠ "1m FVG").
 * Blocks are typed by hand each time, so case and spacing are ignored —
 * "liquidity · asia high" and "Liquidity · Asia High" count as one block. The
 * colour is not part of it: a recoloured block is still the same block.
 */
export function stepKey(s: StrategyStep): string {
  const norm = (v: string) => v.trim().replace(/\s+/g, ' ').toLowerCase();
  return `${norm(categoryLabel(s))}:${norm(stepLabel(s))}`;
}
