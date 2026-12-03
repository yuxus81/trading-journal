import { supabase } from '@/lib/supabase';
import { DEFAULT_BLOCKS, DEFAULT_CATEGORIES, DEFAULT_TIMEFRAMES, sortTimeframes } from '@/lib/strategy';
import type { StrategyBlock, StrategyCategoryDef } from '@/types/db';

// `color` arrives with the second 2026-12-02 migration; until then the
// library is read without it rather than falling back to read-only.
let COLS = 'id,name,category,color';
const CAT_COLS = 'id,key,name,color,position';

async function selectBlocks() {
  let res = await supabase.from('strategy_blocks').select(COLS).order('created_at');
  if (res.error && COLS.includes('color') && /color/i.test(res.error.message ?? '')) {
    COLS = 'id,name,category';
    res = await supabase.from('strategy_blocks').select(COLS).order('created_at');
  }
  return res;
}

export interface StrategyLibrary {
  blocks: StrategyBlock[];
  /** Sorted by position. */
  categories: StrategyCategoryDef[];
  /** Timeframes the step editor offers, shortest first. */
  timeframes: string[];
  /** false until the 2026-12-02 migration is run — the starter blocks are shown read-only. */
  editable: boolean;
  /** false until the 2026-12-03 migration is run — categories and timeframes are fixed. */
  configEditable: boolean;
}

/**
 * The user's block library. On first use the table is empty and gets the
 * starter set written into it, so every block — starter or own — can be
 * deleted the same way. Before the migration exists the starter set is
 * served from code so the builder still works.
 */
async function loadBlocks(): Promise<{ blocks: StrategyBlock[]; editable: boolean }> {
  const { data, error } = await selectBlocks();
  if (error) return { blocks: DEFAULT_BLOCKS, editable: false };
  if ((data ?? []).length > 0) return { blocks: data as unknown as StrategyBlock[], editable: true };

  const seeded = await supabase.from('strategy_blocks').insert(DEFAULT_BLOCKS).select(COLS);
  if (!seeded.error) return { blocks: seeded.data as unknown as StrategyBlock[], editable: true };
  // A parallel first load may have seeded already (unique violation) — read again.
  const again = await selectBlocks();
  if (again.error || (again.data ?? []).length === 0) return { blocks: DEFAULT_BLOCKS, editable: false };
  return { blocks: again.data as unknown as StrategyBlock[], editable: true };
}

const byPosition = (a: StrategyCategoryDef, b: StrategyCategoryDef) => a.position - b.position;

/** Same pattern as the blocks: seed the five built-in categories on first use. */
async function loadCategories(): Promise<{ categories: StrategyCategoryDef[]; ok: boolean }> {
  const read = () => supabase.from('strategy_categories').select(CAT_COLS).order('position');
  const { data, error } = await read();
  if (error) return { categories: DEFAULT_CATEGORIES, ok: false };
  if ((data ?? []).length > 0) return { categories: (data as unknown as StrategyCategoryDef[]).sort(byPosition), ok: true };

  const seeded = await supabase.from('strategy_categories').insert(DEFAULT_CATEGORIES).select(CAT_COLS);
  if (!seeded.error) return { categories: (seeded.data as unknown as StrategyCategoryDef[]).sort(byPosition), ok: true };
  const again = await read();
  if (again.error || (again.data ?? []).length === 0) return { categories: DEFAULT_CATEGORIES, ok: false };
  return { categories: (again.data as unknown as StrategyCategoryDef[]).sort(byPosition), ok: true };
}

/** No row yet = the defaults; a row is only written once the user changes the list. */
async function loadTimeframes(): Promise<string[]> {
  const { data, error } = await supabase.from('strategy_settings').select('timeframes').maybeSingle();
  if (error || !data) return DEFAULT_TIMEFRAMES;
  const raw = (data as { timeframes: unknown }).timeframes;
  if (!Array.isArray(raw)) return DEFAULT_TIMEFRAMES;
  return sortTimeframes(raw.filter((t): t is string => typeof t === 'string' && t.trim() !== ''));
}

export async function loadStrategyLibrary(): Promise<StrategyLibrary> {
  const [{ blocks, editable }, { categories, ok }, timeframes] = await Promise.all([
    loadBlocks(),
    loadCategories(),
    loadTimeframes(),
  ]);
  return { blocks, editable, categories, timeframes, configEditable: ok };
}

// ── Blocks ────────────────────────────────────────────────────────────────

export async function createStrategyBlock(name: string, category: string): Promise<StrategyBlock> {
  const { data, error } = await supabase
    .from('strategy_blocks')
    .insert({ name, category })
    .select(COLS)
    .single();
  if (error) throw error;
  return data as unknown as StrategyBlock;
}

export async function updateStrategyBlockColor(id: string, color: string | null): Promise<void> {
  const { error } = await supabase.from('strategy_blocks').update({ color }).eq('id', id);
  if (error) throw error;
}

export async function updateStrategyBlockName(id: string, name: string): Promise<void> {
  const { error } = await supabase.from('strategy_blocks').update({ name }).eq('id', id);
  if (error) throw error;
}

export async function deleteStrategyBlock(id: string): Promise<void> {
  const { error } = await supabase.from('strategy_blocks').delete().eq('id', id);
  if (error) throw error;
}

// ── Categories ────────────────────────────────────────────────────────────

export async function createStrategyCategory(def: StrategyCategoryDef): Promise<void> {
  const { key, name, color, position } = def;
  const { error } = await supabase.from('strategy_categories').insert({ key, name, color, position });
  if (error) throw error;
}

export async function updateStrategyCategory(
  key: string,
  patch: Partial<Pick<StrategyCategoryDef, 'name' | 'color' | 'position'>>,
): Promise<void> {
  const { error } = await supabase.from('strategy_categories').update(patch).eq('key', key);
  if (error) throw error;
}

/** Writes positions 0…n in the given order. */
export async function reorderStrategyCategories(keys: string[]): Promise<void> {
  const results = await Promise.all(
    keys.map((key, position) => supabase.from('strategy_categories').update({ position }).eq('key', key)),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

/**
 * Removes the category and its blocks from the library. Trades keep their
 * steps — the history stays intact, the blocks just leave the palette.
 */
export async function deleteStrategyCategory(key: string): Promise<void> {
  const blocks = await supabase.from('strategy_blocks').delete().eq('category', key);
  if (blocks.error) throw blocks.error;
  const { error } = await supabase.from('strategy_categories').delete().eq('key', key);
  if (error) throw error;
}

// ── Timeframes ────────────────────────────────────────────────────────────

export async function saveTimeframes(timeframes: string[]): Promise<void> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) throw new Error('Nicht angemeldet');
  const { error } = await supabase
    .from('strategy_settings')
    .upsert({ user_id: userId, timeframes, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
}
