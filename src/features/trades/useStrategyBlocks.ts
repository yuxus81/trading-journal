import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createStrategyBlock,
  createStrategyCategory,
  deleteStrategyBlock,
  deleteStrategyCategory,
  loadStrategyLibrary,
  reorderStrategyCategories,
  saveTimeframes,
  updateStrategyBlockColor,
  updateStrategyBlockName,
  updateStrategyCategory,
  type StrategyLibrary,
} from '@/api/strategyBlocks';
import { renameStrategyBlockOnTrades } from '@/api/trades';
import type { StrategyCategoryDef } from '@/types/db';

const KEY = ['strategyLibrary'];

export function useStrategyLibrary() {
  return useQuery({ queryKey: KEY, queryFn: loadStrategyLibrary, staleTime: 5 * 60_000 });
}

/**
 * Mutation that patches the cached library at once and lets the refetch in
 * onSettled correct it if the save failed — edits feel instant.
 *
 * Several quick edits in a row (adding 2m, then 30s) must not undo each
 * other: an in-flight refetch is cancelled before patching, and the library
 * is only refetched once the last pending edit has settled. Otherwise the
 * refetch from edit 1 lands after edit 2's patch and wipes it out.
 */
function useLibraryMutation<V>(
  save: (vars: V) => Promise<unknown>,
  patch?: (cur: StrategyLibrary, vars: V) => StrategyLibrary,
  alsoInvalidate: string[][] = [],
) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: KEY,
    // Saves run one after another, so a later edit can never reach the
    // database before an earlier one and be overwritten by it.
    scope: { id: 'strategyLibrary' },
    mutationFn: save,
    onMutate: async (vars: V) => {
      await qc.cancelQueries({ queryKey: KEY });
      if (patch) qc.setQueryData<StrategyLibrary>(KEY, (cur) => (cur ? patch(cur, vars) : cur));
    },
    onSettled: () => {
      // This mutation still counts as pending here, hence 1.
      if (qc.isMutating({ mutationKey: KEY }) === 1) qc.invalidateQueries({ queryKey: KEY });
      for (const k of alsoInvalidate) qc.invalidateQueries({ queryKey: k });
    },
  });
}

// ── Blocks ────────────────────────────────────────────────────────────────

export function useCreateStrategyBlock() {
  return useLibraryMutation(({ name, category }: { name: string; category: string }) =>
    createStrategyBlock(name, category),
  );
}

export function useDeleteStrategyBlock() {
  return useLibraryMutation(
    (id: string) => deleteStrategyBlock(id),
    (cur, id) => ({ ...cur, blocks: cur.blocks.filter((b) => b.id !== id) }),
  );
}

export function useUpdateStrategyBlockColor() {
  return useLibraryMutation(
    ({ id, color }: { id: string; color: string | null }) => updateStrategyBlockColor(id, color),
    (cur, { id, color }) => ({ ...cur, blocks: cur.blocks.map((b) => (b.id === id ? { ...b, color } : b)) }),
  );
}

/** Renames the library block and the same block inside every trade's chain. */
export function useRenameStrategyBlock() {
  return useLibraryMutation(
    async ({ id, category, oldName, name }: { id: string; category: string; oldName: string; name: string }) => {
      await updateStrategyBlockName(id, name);
      await renameStrategyBlockOnTrades(category, oldName, name);
    },
    (cur, { id, name }) => ({ ...cur, blocks: cur.blocks.map((b) => (b.id === id ? { ...b, name } : b)) }),
    [['trades'], ['trade']],
  );
}

// ── Categories ────────────────────────────────────────────────────────────

export function useCreateStrategyCategory() {
  return useLibraryMutation(
    (def: StrategyCategoryDef) => createStrategyCategory(def),
    (cur, def) => ({ ...cur, categories: [...cur.categories, def] }),
  );
}

export function useUpdateStrategyCategory() {
  return useLibraryMutation(
    ({ key, patch }: { key: string; patch: Partial<Pick<StrategyCategoryDef, 'name' | 'color'>> }) =>
      updateStrategyCategory(key, patch),
    (cur, { key, patch }) => ({
      ...cur,
      categories: cur.categories.map((c) => (c.key === key ? { ...c, ...patch } : c)),
    }),
  );
}

export function useReorderStrategyCategories() {
  return useLibraryMutation(
    (keys: string[]) => reorderStrategyCategories(keys),
    (cur, keys) => ({
      ...cur,
      categories: keys
        .map((k, position) => {
          const c = cur.categories.find((x) => x.key === k);
          return c ? { ...c, position } : null;
        })
        .filter((c): c is StrategyCategoryDef => c !== null),
    }),
  );
}

export function useDeleteStrategyCategory() {
  return useLibraryMutation(
    (key: string) => deleteStrategyCategory(key),
    (cur, key) => ({
      ...cur,
      categories: cur.categories.filter((c) => c.key !== key),
      blocks: cur.blocks.filter((b) => b.category !== key),
    }),
  );
}

// ── Timeframes ────────────────────────────────────────────────────────────

/**
 * Takes an updater, not a list: the new list is derived from the cache at the
 * moment the edit runs, so two quick edits both survive.
 */
export function useSaveTimeframes() {
  const qc = useQueryClient();
  return useLibraryMutation(
    // onMutate has already applied the updater to the cache — save that.
    () => saveTimeframes(qc.getQueryData<StrategyLibrary>(KEY)?.timeframes ?? []),
    (cur, update: (list: string[]) => string[]) => ({ ...cur, timeframes: update(cur.timeframes) }),
  );
}
