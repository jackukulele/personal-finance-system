import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { translateError } from '../../lib/api';

export type SubAccount = {
  id: string;
  name: string;
  platform_id?: string | null;
  legal_owner_id?: string | null;
  real_owner_id?: string | null;
  manager_id?: string | null;
  purpose_id?: string | null;
};

export function useSubAccounts() {
  return useQuery({
    queryKey: ['fund_sub_accounts'],
    queryFn: async (): Promise<SubAccount[]> => {
      const { data, error } = await supabase
        .from('fund_sub_accounts')
        .select('id, name, platform_id, legal_owner_id, real_owner_id, manager_id, purpose_id')
        .order('name');
      if (error) throw new Error(translateError(error.message));
      return (data ?? []) as SubAccount[];
    },
  });
}
