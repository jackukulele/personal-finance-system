import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { parseVnd } from '../../domain/money';
import { todayVN } from '../../domain/dates';
import { CatalogSelect } from '../../components/CatalogSelect';

const input = 'min-h-11 w-full rounded border border-slate-300 p-2 text-base';

export function PlannedCashflowForm({ onCreated }: { onCreated?: () => void }) {
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [dueOn, setDueOn] = useState(todayVN());
  const [amount, setAmount] = useState('');
  const [purposeId, setPurposeId] = useState<string | null>(null);
  const [payerId, setPayerId] = useState<string | null>(null);
  const [receiverId, setReceiverId] = useState<string | null>(null);
  const [executorId, setExecutorId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [monthly, setMonthly] = useState('1');
  const [formError, setFormError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: api.createPlannedCashflow,
    onSuccess: () => {
      setAmount('');
      setNote('');
      onCreated?.();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    try {
      const amt = parseVnd(amount);
      if (amt <= 0) throw new Error('Số tiền phải lớn hơn 0');
      if (!dueOn) throw new Error('Cần nhập ngày đến hạn');
      const count = Number(monthly);
      if (!Number.isInteger(count) || count < 1 || count > 120) {
        throw new Error('Số tháng lặp lại phải từ 1 đến 120');
      }
      if (direction === 'in' && (!payerId || !receiverId)) {
        throw new Error('Khoản thu cần có người trả và người nhận');
      }
      if (direction === 'out' && !executorId) throw new Error('Khoản chi cần có người thực hiện');
      create.mutate({
        cashflow: {
          direction,
          due_on: dueOn,
          amount: amt,
          purpose_id: purposeId,
          payer_id: direction === 'in' ? payerId : null,
          receiver_id: direction === 'in' ? receiverId : null,
          executor_id: direction === 'out' ? executorId : null,
          note: note.trim() === '' ? null : note.trim(),
        },
        monthlyCount: count,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    }
  }

  const error = formError ?? create.error?.message ?? null;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          Chiều
          <select value={direction} onChange={(e) => setDirection(e.target.value as 'in' | 'out')} className={input}>
            <option value="in">Thu</option>
            <option value="out">Chi</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Ngày đến hạn
          <input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} className={input} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Số tiền
        <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className={input} />
      </label>
      <CatalogSelect kind="purpose" allowCreate value={purposeId} onChange={setPurposeId} />
      {direction === 'in' ? (
        <>
          <CatalogSelect kind="person" label="Người trả" allowCreate value={payerId} onChange={setPayerId} />
          <CatalogSelect kind="person" label="Người nhận" allowCreate value={receiverId} onChange={setReceiverId} />
        </>
      ) : (
        <CatalogSelect kind="person" label="Người thực hiện" allowCreate value={executorId} onChange={setExecutorId} />
      )}
      <label className="flex flex-col gap-1 text-sm">
        Lặp hằng tháng (số tháng)
        <input inputMode="numeric" value={monthly} onChange={(e) => setMonthly(e.target.value)} className={input} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Ghi chú
        <input value={note} onChange={(e) => setNote(e.target.value)} className={input} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button type="submit" disabled={create.isPending} className="min-h-11 rounded bg-slate-900 text-white disabled:opacity-50">
        Lưu
      </button>
    </form>
  );
}
