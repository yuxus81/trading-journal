import { supabase } from '@/lib/supabase';
import { DEFAULT_BLOCKS } from '@/lib/strategy';
import type { StrategyBlock, StrategyCategory } from '@/types/db';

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
  const { data, error } = await supabase.from('strategy_blocks').select('id,name,category').order('created_at');
  if (error) return { blocks: DEFAULT_BLOCKS, editable: false };
  if ((data ?? []).length > 0) return { blocks: data as StrategyBlock[], editable: true };

  const seeded = await supabase.from('strategy_blocks').insert(DEFAULT_BLOCKS).select('id,name,category');
  if (!seeded.error) return { blocks: seeded.data as StrategyBlock[], editable: true };
  // A parallel first load may have seeded already (unique violation) — read again.
  const again = await supabase.from('strategy_blocks').select('id,name,category').order('created_at');
  if (again.error || (again.data ?? []).length === 0) return { blocks: DEFAULT_BLOCKS, editable: false };
  return { blocks: again.data as StrategyBlock[], editable: true };
}

export async function createStrategyBlock(name: string, category: StrategyCategory): Promise<StrategyBlock> {
  const { data, error } = await supabase
    .from('strategy_blocks')
    .insert({ name, category })
    .select('id,name,category')
    .single();
  if (error) throw error;
  return data as StrategyBlock;
}

export async function deleteStrategyBlock(id: string): Promise<void> {
  const { error } = await supabase.from('strategy_blocks').delete().eq('id', id);
  if (error) throw error;
}
