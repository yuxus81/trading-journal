import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createStrategyBlock,
  deleteStrategyBlock,
  listStrategyBlocks,
  updateStrategyBlockColor,
  type BlockLibrary,
} from '@/api/strategyBlocks';
import type { StrategyCategory } from '@/types/db';

export function useStrategyBlocks() {
  return useQuery({ queryKey: ['strategyBlocks'], queryFn: listStrategyBlocks, staleTime: 5 * 60_000 });
}

export function useCreateStrategyBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, category }: { name: string; category: StrategyCategory }) =>
      createStrategyBlock(name, category),
    onSettled: () => qc.invalidateQueries({ queryKey: ['strategyBlocks'] }),
  });
}

export function useDeleteStrategyBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteStrategyBlock(id),
    onSettled: () => qc.invalidateQueries({ queryKey: ['strategyBlocks'] }),
  });
}

export function useUpdateStrategyBlockColor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, color }: { id: string; color: string | null }) => updateStrategyBlockColor(id, color),
    // Recolour instantly; the refetch in onSettled corrects it if the save failed.
    onMutate: ({ id, color }) => {
      qc.setQueryData<BlockLibrary>(['strategyBlocks'], (cur) =>
        cur ? { ...cur, blocks: cur.blocks.map((b) => (b.id === id ? { ...b, color } : b)) } : cur,
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['strategyBlocks'] }),
  });
}
