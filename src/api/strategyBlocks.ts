import { supabase } from '@/lib/supabase';
import { DEFAULT_BLOCKS } from '@/lib/strategy';
import type { StrategyBlock, StrategyCategory } from '@/types/db';

// `color` arrives with the second 2026-12-02 migration; until then the
// library is read without it rather than falling back to read-only.
let COLS = 'id,name,category,color';

async function selectBlocks() {
  let res = await supabase.from('strategy_blocks').select(COLS).order('created_at');
  if (res.error && COLS.includes('color') && /color/i.test(res.error.message ?? '')) {
    COLS = 'id,name,category';
    res = await supabase.from('strategy_blocks').select(COLS).order('created_at');
  }
  return res;
}

export interface BlockLibrary {
  blocks: StrategyBlock[];
  /** false until the 2026-12-02 migration is run — the starter set is shown read-only. */
  editable: boolean;
}

/**
 * The user's block library. On first use the table is empty and gets the
 * starter set written into it, so every block — starter or own — can be
 * deleted the same way. Before the migration exists the starter set is
 * served from code so the builder still works.
 */
export async function listStrategyBlocks(): Promise<BlockLibrary> {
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

export async function createStrategyBlock(name: string, category: StrategyCategory): Promise<StrategyBlock> {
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

export async function deleteStrategyBlock(id: string): Promise<void> {
  const { error } = await supabase.from('strategy_blocks').delete().eq('id', id);
  if (error) throw error;
}
