import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { todayVN } from '../../../domain/dates';
import { formatVnd } from '../../../domain/money';
import { DialogForm, DialogShell } from './DialogShell';
import { Issues, MoneyInput, QtyInput, TextInput, decimalsOk, fmtQty, tryQty, tryVnd, useSubmitGuard } from '../forms/fields';

export type SellPosition = { id: string; assetType: 'savings' | 'cd' | 'metal'; remaining: number };

export function SellDialog(p: { position: SellPosition; onClose: () => void; onDone: () => void }) {
  const { position } = p;
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const isMetal = position.assetType === 'metal';
  const [date, setDate] = useState(todayVN());
  const [qtyText, setQtyText] = useState(fmtQty(position.remaining));
  const [proceedsText, setProceedsText] = useState('');
  const [feeText, setFeeText] = useState('0');

  const quantity = isMetal ? tryQty(qtyText) : tryVnd(qtyText);
  const proceeds = tryVnd(proceedsText);
  const fee = tryVnd(feeText);

  const issues: string[] = [];
  if (!date) issues.push('Cần nhập ngày bán');
  if (quantity === undefined || quantity <= 0) issues.push('Số lượng bán phải lớn hơn 0');
  else if (quantity > position.remaining) issues.push('Không được bán vượt số còn lại');
  else if (isMetal && !decimalsOk(quantity, 6)) issues.push('Số lượng bán tối đa 6 chữ số thập phân');
  if (proceeds === undefined || proceeds < 0) issues.push('Cần nhập tiền thu về (≥ 0)');
  if (fee === undefined || fee < 0) issues.push('Phí không hợp lệ');
  else if (proceeds !== undefined && fee > proceeds) issues.push('Phí không được vượt quá tiền thu về');

  async function submit() {
    if (issues.length > 0) return;
    const ok = await guard.run(async () => {
      await api.sellPosition({
        positionId: position.id,
        onDate: date,
        quantity: quantity!,
        proceeds: proceeds!,
        fee: fee!,
      });
      await qc.invalidateQueries({ queryKey: ['positions'] });
    });
    if (ok) p.onDone();
  }

  const remainingText = isMetal ? fmtQty(position.remaining) : formatVnd(position.remaining);
  return (
    <DialogShell title="Bán" onClose={p.onClose}>
      <DialogForm
        onSubmit={() => void submit()}
        onClose={p.onClose}
        submitLabel="Bán"
        disabled={issues.length > 0}
        pending={guard.pending}
        error={guard.error}
      >
        <p className="text-sm text-slate-500">Còn lại: {remainingText}</p>
        <TextInput label="Ngày bán" type="date" value={date} onChange={setDate} />
        {isMetal ? (
          <QtyInput label="Số lượng bán" value={qtyText} onChange={setQtyText} />
        ) : (
          <MoneyInput label="Số lượng bán" value={qtyText} onChange={setQtyText} />
        )}
        <MoneyInput label="Tiền thu về" value={proceedsText} onChange={setProceedsText} />
        <MoneyInput label="Phí" value={feeText} onChange={setFeeText} />
        <Issues issues={issues} />
      </DialogForm>
    </DialogShell>
  );
}
