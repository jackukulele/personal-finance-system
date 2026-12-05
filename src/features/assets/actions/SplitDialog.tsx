import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { todayVN } from '../../../domain/dates';
import { formatVnd } from '../../../domain/money';
import { CatalogSelect } from '../../../components/CatalogSelect';
import { splitSchema } from '../schemas';
import { DialogForm, DialogShell } from './DialogShell';
import { Issues, MoneyInput, QtyInput, TextInput, decimalsOk, fmtNum, fmtQty, secondaryBtnCls, tryQty, tryVnd, useSubmitGuard } from '../forms/fields';

export type SplitPosition = { id: string; assetType: 'savings' | 'cd' | 'metal'; remaining: number };

type PartState = {
  qty: string;
  legalOwnerId: string | null;
  realOwnerId: string | null;
  managerId: string | null;
  purposeId: string | null;
  note: string;
};
const emptyPart = (qty = ''): PartState => ({ qty, legalOwnerId: null, realOwnerId: null, managerId: null, purposeId: null, note: '' });

export function SplitDialog(p: { position: SplitPosition; onClose: () => void; onDone: () => void }) {
  const { position } = p;
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const isMetal = position.assetType === 'metal';
  const parse = isMetal ? tryQty : tryVnd;
  const [date, setDate] = useState(todayVN());
  const [parts, setParts] = useState<PartState[]>([emptyPart()]);

  const set = (i: number, patch: Partial<PartState>) =>
    setParts((ps) => ps.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const parsed = splitSchema(position.remaining).safeParse({
    parts: parts.map((x) => ({
      quantity: parse(x.qty),
      legalOwnerId: x.legalOwnerId,
      realOwnerId: x.realOwnerId,
      managerId: x.managerId,
      purposeId: x.purposeId,
      note: x.note.trim() || null,
    })),
  });
  const issues = parsed.success ? [] : [...new Set(parsed.error.issues.map((i) => i.message))];
  if (!date) issues.push('Cần nhập ngày tách');
  if (isMetal && parts.some((x) => { const q = parse(x.qty); return q !== undefined && !decimalsOk(q, 6); })) {
    issues.push('Số lượng mỗi phần tối đa 6 chữ số thập phân');
  }
  if (!isMetal && parts.some((x) => x.qty.trim() !== '' && parse(x.qty) === undefined)) {
    issues.push('Số tiền phải là số nguyên (VND)');
  }

  const sum = parts.reduce((s, x) => s + (parse(x.qty) ?? 0), 0);
  const diff = Math.round((position.remaining - sum) * 1e6) / 1e6;
  const fmt = (n: number) => (isMetal ? fmtNum(n) : formatVnd(n));

  async function submit() {
    if (!parsed.success || !date) return;
    const ok = await guard.run(async () => {
      await api.splitPosition({
        positionId: position.id,
        onDate: date,
        parts: parsed.data.parts.map((x) => ({
          quantity: x.quantity,
          ...(x.legalOwnerId ? { legal_owner_id: x.legalOwnerId } : {}),
          ...(x.realOwnerId ? { real_owner_id: x.realOwnerId } : {}),
          ...(x.managerId ? { manager_id: x.managerId } : {}),
          ...(x.purposeId ? { purpose_id: x.purposeId } : {}),
          ...(x.note ? { note: x.note } : {}),
        })),
      });
      await qc.invalidateQueries({ queryKey: ['positions'] });
    });
    if (ok) p.onDone();
  }

  return (
    <DialogShell title="Tách" onClose={p.onClose}>
      <DialogForm
        onSubmit={() => void submit()}
        onClose={p.onClose}
        submitLabel="Tách"
        disabled={issues.length > 0}
        pending={guard.pending}
        error={guard.error}
      >
        <p className="text-sm text-slate-500">
          Còn lại: {fmt(position.remaining)}. Một phần duy nhất = đổi chủ sở hữu / mục đích cho cả khoản.
        </p>
        <TextInput label="Ngày tách" type="date" value={date} onChange={setDate} />
        {parts.map((x, i) => (
          <fieldset key={i} className="flex flex-col gap-2 rounded border border-slate-200 p-3">
            <legend className="px-1 text-sm font-medium">Phần {i + 1}</legend>
            {isMetal ? (
              <QtyInput label={`Phần ${i + 1} số lượng`} value={x.qty} onChange={(v) => set(i, { qty: v })} />
            ) : (
              <MoneyInput label={`Phần ${i + 1} số lượng`} value={x.qty} onChange={(v) => set(i, { qty: v })} />
            )}
            <CatalogSelect kind="person" label="Chủ sở hữu pháp lý" allowCreate value={x.legalOwnerId} onChange={(v) => set(i, { legalOwnerId: v })} />
            <CatalogSelect kind="person" label="Chủ sở hữu thực" allowCreate value={x.realOwnerId} onChange={(v) => set(i, { realOwnerId: v })} />
            <CatalogSelect kind="person" label="Người quản lý" allowCreate value={x.managerId} onChange={(v) => set(i, { managerId: v })} />
            <CatalogSelect kind="purpose" allowCreate value={x.purposeId} onChange={(v) => set(i, { purposeId: v })} />
            <TextInput label="Ghi chú" value={x.note} onChange={(v) => set(i, { note: v })} />
            {parts.length > 1 && (
              <button type="button" className={secondaryBtnCls} onClick={() => setParts((ps) => ps.filter((_, j) => j !== i))}>
                Xoá phần {i + 1}
              </button>
            )}
          </fieldset>
        ))}
        <button
          type="button"
          className={secondaryBtnCls}
          onClick={() => setParts((ps) => [...ps, emptyPart(diff > 0 ? fmtQty(diff) : '')])}
        >
          Thêm phần
        </button>
        <p className={diff === 0 ? 'text-sm text-green-700' : 'text-sm text-red-600'}>
          {diff === 0 ? 'Khớp số còn lại' : `Còn lệch ${fmt(Math.abs(diff))}${diff < 0 ? ' (vượt)' : ''}`}
        </p>
        <Issues issues={issues} />
      </DialogForm>
    </DialogShell>
  );
}
