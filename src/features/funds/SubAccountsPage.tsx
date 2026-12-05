import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { translateError } from '../../lib/api';
import { CatalogSelect } from '../../components/CatalogSelect';
import { useCatalog } from '../catalogs/useCatalog';
import { ErrorText, Issues, SubmitButton, TextInput, useSubmitGuard } from '../assets/forms/fields';
import { useSubAccounts } from './useSubAccounts';

type Draft = {
  name: string;
  platformId: string | null;
  legalOwnerId: string | null;
  realOwnerId: string | null;
  managerId: string | null;
  purposeId: string | null;
};
const empty = (): Draft => ({ name: '', platformId: null, legalOwnerId: null, realOwnerId: null, managerId: null, purposeId: null });

export function SubAccountsPage() {
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const subs = useSubAccounts();
  const platforms = useCatalog('platform');
  const people = useCatalog('person');
  const [draft, setDraft] = useState<Draft>(empty());
  const [editingId, setEditingId] = useState<string | null>(null);
  const nameOf = (items: { id: string; name: string }[] | undefined, id?: string | null) =>
    items?.find((i) => i.id === id)?.name;

  const save = useMutation({
    mutationFn: async ({ d, id }: { d: Draft; id: string | null }) => {
      const row = {
        name: d.name.trim(),
        platform_id: d.platformId,
        legal_owner_id: d.legalOwnerId,
        real_owner_id: d.realOwnerId,
        manager_id: d.managerId,
        purpose_id: d.purposeId,
      };
      const { error } = id
        ? await supabase.rpc('update_fund_sub_account', {
            sub_id: id,
            new_name: row.name,
            new_platform_id: row.platform_id,
            new_legal_owner_id: row.legal_owner_id,
            new_real_owner_id: row.real_owner_id,
            new_manager_id: row.manager_id,
            new_purpose_id: row.purpose_id,
          })
        : await supabase.from('fund_sub_accounts').insert(row);
      if (error) throw new Error(translateError(error.message));
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['fund_sub_accounts'] });
      await qc.invalidateQueries({ queryKey: ['positions'] });
    },
  });

  const issues = draft.name.trim() === '' ? ['Cần nhập tên tiểu khoản'] : [];

  async function submit() {
    if (issues.length > 0) return;
    const ok = await guard.run(() => save.mutateAsync({ d: draft, id: editingId }));
    if (ok) cancelEdit();
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(empty());
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Tiểu khoản quỹ</h1>
      {subs.isPending && <p className="text-slate-500">Đang tải…</p>}
      {subs.isError && <p role="alert" className="text-red-600">{subs.error.message}</p>}
      {subs.data?.length === 0 && <p className="text-slate-500">Chưa có tiểu khoản nào</p>}
      <ul className="divide-y divide-slate-200 rounded border border-slate-200">
        {subs.data?.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 p-3">
            <div>
              <div className="font-medium">{s.name}</div>
              <div className="text-sm text-slate-500">
                {[nameOf(platforms.data, s.platform_id), nameOf(people.data, s.real_owner_id)].filter(Boolean).join(' · ')}
              </div>
            </div>
            <button
              type="button"
              className="min-h-11 rounded border border-slate-300 px-3 text-sm"
              onClick={() => {
                setEditingId(s.id);
                setDraft({
                  name: s.name,
                  platformId: s.platform_id ?? null,
                  legalOwnerId: s.legal_owner_id ?? null,
                  realOwnerId: s.real_owner_id ?? null,
                  managerId: s.manager_id ?? null,
                  purposeId: s.purpose_id ?? null,
                });
              }}
            >
              Sửa
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="flex flex-col gap-3"
      >
        <h2 className="font-semibold">{editingId ? 'Sửa tiểu khoản' : 'Thêm tiểu khoản'}</h2>
        {editingId && (
          <p className="text-sm text-slate-500">
            Thay đổi nền tảng/chủ sở hữu/mục đích sẽ áp dụng cho mọi lô CCQ thuộc tiểu khoản này.
          </p>
        )}
        <TextInput label="Tên tiểu khoản" value={draft.name} onChange={(v) => setDraft({ ...draft, name: v })} />
        <CatalogSelect kind="platform" allowCreate value={draft.platformId} onChange={(v) => setDraft({ ...draft, platformId: v })} />
        <CatalogSelect kind="person" label="Chủ sở hữu pháp lý" allowCreate value={draft.legalOwnerId} onChange={(v) => setDraft({ ...draft, legalOwnerId: v })} />
        <CatalogSelect kind="person" label="Chủ sở hữu thực" allowCreate value={draft.realOwnerId} onChange={(v) => setDraft({ ...draft, realOwnerId: v })} />
        <CatalogSelect kind="person" label="Người quản lý" allowCreate value={draft.managerId} onChange={(v) => setDraft({ ...draft, managerId: v })} />
        <CatalogSelect kind="purpose" allowCreate value={draft.purposeId} onChange={(v) => setDraft({ ...draft, purposeId: v })} />
        <Issues issues={issues} />
        <ErrorText error={guard.error} />
        <SubmitButton label={editingId ? 'Lưu thay đổi' : 'Thêm tiểu khoản'} disabled={issues.length > 0} pending={guard.pending} />
        {editingId && (
          <button type="button" onClick={cancelEdit} className="min-h-11 rounded border border-slate-300 px-4">
            Huỷ
          </button>
        )}
      </form>
    </section>
  );
}
