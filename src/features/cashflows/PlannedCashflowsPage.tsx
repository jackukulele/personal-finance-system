import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { fetchAll } from '../../lib/fetchAll';
import { api } from '../../lib/api';
import { formatVnd, parseVnd, toNum } from '../../domain/money';
import { todayVN } from '../../domain/dates';
import { useCatalog } from '../catalogs/useCatalog';
import { PlannedCashflowForm } from './PlannedCashflowForm';

type Row = {
  id: string;
  direction: 'in' | 'out';
  due_on: string;
  amount: number | string;
  purpose_id: string | null;
  payer_id: string | null;
  receiver_id: string | null;
  executor_id: string | null;
  status: 'pending' | 'done' | 'cancelled';
  actual_on: string | null;
  actual_amount: number | string | null;
  series_id: string | null;
  note: string | null;
};

const STATUS_VI = { pending: 'Chờ', done: 'Đã xong', cancelled: 'Đã huỷ' } as const;
const input = 'min-h-11 rounded border border-slate-300 p-2 text-base';

export function PlannedCashflowsPage() {
  const qc = useQueryClient();
  const rows = useQuery({
    queryKey: ['planned_cashflows'],
    queryFn: () =>
      fetchAll<Row>((from, to) =>
        supabase
          .from('planned_cashflows')
          .select('*')
          .order('due_on', { ascending: true })
          .order('id')
          .range(from, to),
      ),
  });
  const people = useCatalog('person').data ?? [];
  const purposes = useCatalog('purpose').data ?? [];
  const name = (list: { id: string; name: string }[], id: string | null) =>
    id ? (list.find((i) => i.id === id)?.name ?? '—') : '';

  const [dir, setDir] = useState('');
  const [status, setStatus] = useState('pending');
  const [purpose, setPurpose] = useState('');
  const [person, setPerson] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [actualOn, setActualOn] = useState(todayVN());
  const [actualAmount, setActualAmount] = useState('');
  const [doneError, setDoneError] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ['planned_cashflows'] });
  const complete = useMutation({
    mutationFn: api.completePlannedCashflow,
    onSuccess: async () => {
      setDoneId(null);
      await refresh();
    },
  });
  const cancel = useMutation({ mutationFn: api.cancelPlannedCashflow, onSuccess: refresh });

  const shown = useMemo(
    () =>
      (rows.data ?? []).filter(
        (r) =>
          (!dir || r.direction === dir) &&
          (!status || r.status === status) &&
          (!purpose || r.purpose_id === purpose) &&
          (!person || [r.payer_id, r.receiver_id, r.executor_id].includes(person)),
      ),
    [rows.data, dir, status, purpose, person],
  );

  function startDone(r: Row) {
    setDoneId(r.id);
    setDoneError(null);
    setActualOn(todayVN());
    setActualAmount(String(Math.round(toNum(r.amount))));
  }

  function confirmDone(r: Row) {
    setDoneError(null);
    try {
      const n = parseVnd(actualAmount);
      if (n < 0) throw new Error('Số tiền thực tế không được âm');
      if (!actualOn) throw new Error('Cần nhập ngày thực tế');
      complete.mutate({ id: r.id, actualOn, actualAmount: n });
    } catch (e) {
      setDoneError(e instanceof Error ? e.message : String(e));
    }
  }

  const err = rows.error ?? complete.error ?? cancel.error;

  return (
    <section>
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Thu/Chi dự kiến</h1>
        <button type="button" onClick={() => setShowForm((s) => !s)} className="min-h-11 rounded border border-slate-300 px-3">
          {showForm ? 'Đóng' : 'Thêm khoản'}
        </button>
      </div>
      {showForm && (
        <div className="mt-3 rounded border border-slate-200 p-3">
          <PlannedCashflowForm onCreated={() => void refresh()} />
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <select aria-label="Lọc chiều" value={dir} onChange={(e) => setDir(e.target.value)} className={input}>
          <option value="">Thu và chi</option>
          <option value="in">Thu</option>
          <option value="out">Chi</option>
        </select>
        <select aria-label="Lọc trạng thái" value={status} onChange={(e) => setStatus(e.target.value)} className={input}>
          <option value="">Mọi trạng thái</option>
          <option value="pending">Chờ</option>
          <option value="done">Đã xong</option>
          <option value="cancelled">Đã huỷ</option>
        </select>
        <select aria-label="Lọc mục đích" value={purpose} onChange={(e) => setPurpose(e.target.value)} className={input}>
          <option value="">Mọi mục đích</option>
          {purposes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select aria-label="Lọc người" value={person} onChange={(e) => setPerson(e.target.value)} className={input}>
          <option value="">Mọi người</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {err && (
        <p role="alert" className="mt-2 text-red-600">
          {err.message}
        </p>
      )}
      {rows.isPending && <p className="mt-2 text-slate-500">Đang tải…</p>}
      {!rows.isPending && shown.length === 0 && <p className="mt-2 text-sm text-slate-500">Không có khoản nào</p>}
      <ul className="mt-3 divide-y divide-slate-200 rounded border border-slate-200">
        {shown.map((r) => (
          <li key={r.id} className="flex flex-col gap-1 p-3 text-sm">
            <div className="flex justify-between gap-2">
              <span className="font-medium">
                {r.direction === 'in' ? 'Thu' : 'Chi'} · {r.due_on}
              </span>
              <span className={r.direction === 'in' ? 'text-green-700' : 'text-red-700'}>
                {formatVnd(toNum(r.amount))}
              </span>
            </div>
            <div className="text-slate-600">
              {[
                name(purposes, r.purpose_id),
                r.direction === 'in'
                  ? `${name(people, r.payer_id)} → ${name(people, r.receiver_id)}`
                  : name(people, r.executor_id),
                r.note,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
            <div className="text-slate-500">
              {STATUS_VI[r.status]}
              {r.status === 'done' && r.actual_on && ` ${r.actual_on}: ${formatVnd(toNum(r.actual_amount))}`}
              {r.series_id && ' · lặp hằng tháng'}
            </div>
            {r.status === 'pending' && doneId !== r.id && (
              <div className="flex gap-2">
                <button type="button" onClick={() => startDone(r)} className="min-h-11 flex-1 rounded border border-slate-300">
                  {r.direction === 'in' ? 'Đã nhận' : 'Đã chi'}
                </button>
                <button
                  type="button"
                  disabled={cancel.isPending}
                  onClick={() => cancel.mutate({ id: r.id })}
                  className="min-h-11 flex-1 rounded border border-slate-300 disabled:opacity-50"
                >
                  Huỷ khoản
                </button>
              </div>
            )}
            {doneId === r.id && (
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  Ngày thực tế
                  <input type="date" value={actualOn} onChange={(e) => setActualOn(e.target.value)} className={input} />
                </label>
                <label className="flex flex-col gap-1">
                  Số tiền thực tế
                  <input inputMode="numeric" value={actualAmount} onChange={(e) => setActualAmount(e.target.value)} className={input} />
                </label>
                {doneError && (
                  <p role="alert" className="col-span-2 text-red-600">
                    {doneError}
                  </p>
                )}
                <button type="button" disabled={complete.isPending} onClick={() => confirmDone(r)} className="min-h-11 rounded bg-slate-900 text-white disabled:opacity-50">
                  Xác nhận
                </button>
                <button type="button" onClick={() => setDoneId(null)} className="min-h-11 rounded border border-slate-300">
                  Bỏ qua
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
