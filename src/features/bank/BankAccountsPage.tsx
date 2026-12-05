import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { fetchAll } from '../../lib/fetchAll';
import { translateError } from '../../lib/api';
import { BANKS } from '../../domain/banks';
import { matchesSearch } from '../../domain/search';
import { MaskedField } from '../../components/MaskedField';
import { QrCard } from './QrCard';

type Account = {
  id: string;
  nickname: string;
  bank_bin: string;
  holder_name: string | null;
  account_no: string;
  note: string | null;
};

const input = 'min-h-11 w-full rounded border border-slate-300 p-2 text-base';

export function BankAccountsPage() {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['bank_accounts'],
    queryFn: () =>
      fetchAll<Account>((from, to) =>
        supabase.from('bank_accounts').select('*').order('nickname').order('id').range(from, to),
      ),
  });

  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [nickname, setNickname] = useState('');
  const [bin, setBin] = useState(BANKS[0].bin);
  const [holder, setHolder] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  function resetForm() {
    setEditingId(null);
    setNickname('');
    setBin(BANKS[0].bin);
    setHolder('');
    setAccountNo('');
    setNote('');
    setFormError(null);
  }

  function startEdit(a: Account) {
    setEditingId(a.id);
    setNickname(a.nickname);
    setBin(a.bank_bin);
    setHolder(a.holder_name ?? '');
    setAccountNo(a.account_no);
    setNote(a.note ?? '');
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const refresh = () => qc.invalidateQueries({ queryKey: ['bank_accounts'] });
  const add = useMutation({
    mutationFn: async ({ row, id }: { row: Omit<Account, 'id'>; id: string | null }) => {
      const { error } = id
        ? await supabase.from('bank_accounts').update(row).eq('id', id)
        : await supabase.from('bank_accounts').insert(row);
      if (error) throw new Error(translateError(error.message));
    },
    onSuccess: async () => {
      resetForm();
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('bank_accounts').delete().eq('id', id);
      if (error) throw new Error(translateError(error.message));
    },
    onSuccess: refresh,
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const no = accountNo.replace(/\s+/g, '');
    if (!nickname.trim()) return setFormError('Cần nhập tên gợi nhớ');
    if (!/^\d+$/.test(no)) return setFormError('Số tài khoản chỉ được gồm chữ số');
    add.mutate({
      id: editingId,
      row: {
        nickname: nickname.trim(),
        bank_bin: bin,
        holder_name: holder.trim() || null,
        account_no: no,
        note: note.trim() || null,
      },
    });
  }

  const shown = (list.data ?? []).filter((a) =>
    matchesSearch(
      {
        code: [a.nickname, a.holder_name, BANKS.find((b) => b.bin === a.bank_bin)?.name].join(' '),
        account_no: a.account_no,
        note: a.note,
      },
      q,
    ),
  );
  const error = formError ?? add.error?.message ?? remove.error?.message ?? list.error?.message ?? null;

  return (
    <section>
      <h1 className="text-xl font-semibold">Danh bạ QR</h1>
      <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-3">
        {editingId && <h2 className="font-semibold">Sửa tài khoản</h2>}
        <label className="flex flex-col gap-1 text-sm">
          Tên gợi nhớ
          <input value={nickname} onChange={(e) => setNickname(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Ngân hàng
          <select value={bin} onChange={(e) => setBin(e.target.value)} className={input}>
            {BANKS.map((b) => (
              <option key={b.bin} value={b.bin}>
                {b.short} - {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Số tài khoản
          <input inputMode="numeric" value={accountNo} onChange={(e) => setAccountNo(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Tên chủ tài khoản
          <input value={holder} onChange={(e) => setHolder(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Ghi chú
          <input value={note} onChange={(e) => setNote(e.target.value)} className={input} />
        </label>
        <button type="submit" disabled={add.isPending} className="min-h-11 rounded bg-slate-900 text-white disabled:opacity-50">
          {editingId ? 'Lưu thay đổi' : 'Thêm tài khoản'}
        </button>
        {editingId && (
          <button type="button" onClick={resetForm} className="min-h-11 rounded border border-slate-300">
            Huỷ
          </button>
        )}
      </form>

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}

      <input
        type="search"
        aria-label="Tìm tài khoản"
        placeholder="Tìm theo tên, ngân hàng, số TK"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className={`${input} mt-4`}
      />
      {list.isPending && <p className="mt-2 text-slate-500">Đang tải…</p>}
      {!list.isPending && shown.length === 0 && <p className="mt-2 text-sm text-slate-500">Chưa có tài khoản nào</p>}
      <ul className="mt-3 divide-y divide-slate-200 rounded border border-slate-200">
        {shown.map((a) => (
          <li key={a.id} className="flex flex-col gap-2 p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-medium">{a.nickname}</div>
                <div className="text-slate-600">
                  {BANKS.find((b) => b.bin === a.bank_bin)?.short ?? a.bank_bin} · {a.holder_name ?? '—'}
                </div>
                {a.note && <div className="text-slate-500">{a.note}</div>}
              </div>
              <MaskedField value={a.account_no} />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOpenId(openId === a.id ? null : a.id)}
                className="min-h-11 flex-1 rounded border border-slate-300"
              >
                {openId === a.id ? 'Ẩn QR' : 'Hiện QR'}
              </button>
              <button
                type="button"
                onClick={() => startEdit(a)}
                className="min-h-11 flex-1 rounded border border-slate-300"
              >
                Sửa
              </button>
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm(`Xoá tài khoản "${a.nickname}"?`)) {
                    remove.mutate(a.id);
                    if (editingId === a.id) resetForm();
                  }
                }}
                className="min-h-11 flex-1 rounded border border-slate-300 disabled:opacity-50"
              >
                Xoá
              </button>
            </div>
            {openId === a.id && <QrCard account={a} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
