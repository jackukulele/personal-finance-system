import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { translateError } from '../../lib/api';

export type CatalogKind = 'person' | 'purpose' | 'platform' | 'institution';
export type CatalogItem = { id: string; name: string };

export const CATALOG_LABELS: Record<CatalogKind, string> = {
  person: 'Người',
  purpose: 'Mục đích',
  platform: 'Nền tảng',
  institution: 'Tổ chức',
};

export function useCatalog(kind: CatalogKind) {
  return useQuery({
    queryKey: ['catalog', kind],
    queryFn: async (): Promise<CatalogItem[]> => {
      const { data, error } = await supabase
        .from('catalog_items')
        .select('id, name')
        .eq('kind', kind)
        .order('name');
      if (error) throw new Error(translateError(error.message));
      return (data ?? []) as CatalogItem[];
    },
  });
}

export function useCreateCatalogItem(kind: CatalogKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string): Promise<CatalogItem> => {
      const { data, error } = await supabase
        .from('catalog_items')
        .insert({ kind, name })
        .select('id, name')
        .single();
      if (error) throw new Error(translateError(error.message));
      return data as CatalogItem;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', kind] }),
  });
}

export function useDeleteCatalogItem(kind: CatalogKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('catalog_items').delete().eq('id', id);
      if (error) {
        const fk = /foreign key|violates/i.test(error.message);
        throw new Error(fk ? 'Mục này đang được sử dụng nên không xoá được' : translateError(error.message));
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', kind] }),
  });
}
