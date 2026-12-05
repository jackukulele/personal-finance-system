import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { todayVN } from '../../../domain/dates';
import { DialogForm, DialogShell } from './DialogShell';
import { Issues, MoneyInput, QtyInput, TextInput, decimalsOk, fmtNum, tryQty, tryVnd, useSubmitGuard } from '../forms/fields';

export function FundSellDialog(p: {
  subAccountId: string;
  fundCode: string;
  /** Units currently held (all open lots in the sub-account). */
  available: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const [date, setDate] = useState(todayVN());
  const [unitsText, setUnitsText] = useState('');
  const [proceedsText, setProceedsText] = useState('');
  const [feeText, setFeeText] = useState('0');

  const units = tryQty(unitsText);
  const proceeds = tryVnd(proceedsText);
  const fee = tryVnd(feeText);

  const issues: string[] = [];
  if (!date) issues.push('Cần nhập ngày bán');
  if (units === undefined || units <= 0) issues.push('Số đơn vị bán phải lớn hơn 0');
  else if (Math.round(units * 1e6) > Math.round(p.available * 1e6)) issues.push('Không được bán vượt số đang có');
  else if (!decimalsOk(units, 6)) issues.push('Số đơn vị tối đa 6 chữ số thập phân');
  if (proceeds === undefined || proceeds < 0) issues.push('Cần nhập tiền thu về (≥ 0)');
  if (fee === undefined || fee < 0) issues.push('Phí không hợp lệ');
  else if (proceeds !== undefined && fee > proceeds) issues.push('Phí không được vượt quá tiền thu về');

  async function submit() {
    if (issues.length > 0) return;
    const ok = await guard.run(async () => {
      await api.fundSell({
        subAccountId: p.subAccountId,
        fundCode: p.fundCode,
        onDate: date,
        units: units!,
        proceeds: proceeds!,
        fee: fee!,
      });
      await qc.invalidateQueries({ queryKey: ['positions'] });
    });
    if (ok) p.onDone();
  }

  return (
    <DialogShell title="Bán quỹ" onClose={p.onClose}>
      <DialogForm
        onSubmit={() => void submit()}
        onClose={p.onClose}
        submitLabel="Bán"
        disabled={issues.length > 0}
        pending={guard.pending}
        error={guard.error}
      >
        <p className="text-sm text-slate-500">
          {p.fundCode}: đang có {fmtNum(p.available)} đơn vị. Bán theo lô mua trước (FIFO).
        </p>
        <TextInput label="Ngày bán" type="date" value={date} onChange={setDate} />
        <QtyInput label="Số đơn vị bán" value={unitsText} onChange={setUnitsText} />
        <MoneyInput label="Tiền thu về" value={proceedsText} onChange={setProceedsText} />
        <MoneyInput label="Phí" value={feeText} onChange={setFeeText} />
        <Issues issues={issues} />
      </DialogForm>
    </DialogShell>
  );
}
