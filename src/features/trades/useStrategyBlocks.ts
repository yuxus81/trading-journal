import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createStrategyBlock, deleteStrategyBlock, listStrategyBlocks } from '@/api/strategyBlocks';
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
