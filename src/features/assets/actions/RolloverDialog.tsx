import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { addMonths, todayVN } from '../../../domain/dates';
import { formatVnd } from '../../../domain/money';
import { expectedAtMaturity } from '../../../domain/savings';
import { DialogForm, DialogShell } from './DialogShell';
import { Issues, MoneyInput, QtyInput, TextInput, fmtPercent, tryPercent, tryQty, tryVnd, useSubmitGuard } from '../forms/fields';

export type RolloverPosition = {
  id: string;
  remaining: number;
  maturityOn: string;
  /** Fraction, e.g. 0.055. */
  annualRate: number;
  termMonths: number;
  interestMode: 'postpaid' | 'prepaid_spent' | 'prepaid_subbook';
};

export function RolloverDialog(p: { position: RolloverPosition; onClose: () => void; onDone: () => void }) {
  const { position: pos } = p;
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const [date, setDate] = useState(todayVN());
  const [principalText, setPrincipalText] = useState(String(pos.remaining));
  const [rateText, setRateText] = useState(fmtPercent(pos.annualRate));
  const [termText, setTermText] = useState(String(pos.termMonths));
  const [maturityText, setMaturityText] = useState<string | null>(null);

  const principal = tryVnd(principalText);
  const rate = tryPercent(rateText);
  const term = tryQty(termText);
  const termOk = term !== undefined && Number.isInteger(term) && term > 0;
  const maturity = maturityText ?? (termOk && date ? addMonths(date, term) : '');

  const issues: string[] = [];
  if (pos.interestMode !== 'postpaid') issues.push('Chỉ tái tục được sổ trả lãi cuối kỳ');
  if (todayVN() < pos.maturityOn) issues.push('Sổ chưa đến hạn');
  if (!date) issues.push('Cần nhập ngày tái tục');
  else if (date < pos.maturityOn) issues.push('Ngày tái tục không được trước ngày đáo hạn');
  if (principal === undefined || principal <= 0) issues.push('Tiền gốc mới phải là số nguyên lớn hơn 0');
  if (rate === undefined || rate < 0) issues.push('Cần nhập lãi suất mới');
  if (!termOk) issues.push('Kỳ hạn mới phải là số nguyên tháng lớn hơn 0');
  if (!maturity) issues.push('Cần nhập ngày đáo hạn mới');
  else if (date && maturity <= date) issues.push('Ngày đáo hạn mới phải sau ngày tái tục');

  const expected =
    issues.length === 0
      ? expectedAtMaturity({
          principal: principal!,
          openedOn: date,
          maturityOn: maturity,
          annualRate: rate!,
          interestMode: 'postpaid',
        })
      : undefined;

  async function submit() {
    if (issues.length > 0) return;
    const ok = await guard.run(async () => {
      await api.rolloverSavings({
        positionId: pos.id,
        onDate: date,
        newPrincipal: principal!,
        newAnnualRate: rate!,
        newMaturityOn: maturity,
        newTermMonths: term!,
      });
      await qc.invalidateQueries({ queryKey: ['positions'] });
    });
    if (ok) p.onDone();
  }

  return (
    <DialogShell title="Tái tục" onClose={p.onClose}>
      <DialogForm
        onSubmit={() => void submit()}
        onClose={p.onClose}
        submitLabel="Tái tục"
        disabled={issues.length > 0}
        pending={guard.pending}
        error={guard.error}
      >
        <p className="text-sm text-slate-500">
          Chỉ tái tục khi bạn bấm; áp dụng cho tiết kiệm trả lãi cuối kỳ, từ ngày đáo hạn {pos.maturityOn}.
        </p>
        <TextInput label="Ngày tái tục" type="date" value={date} onChange={setDate} />
        <MoneyInput label="Tiền gốc mới" value={principalText} onChange={setPrincipalText} />
        <QtyInput label="Lãi suất mới (%/năm)" value={rateText} onChange={setRateText} />
        <TextInput label="Kỳ hạn mới (tháng)" inputMode="numeric" value={termText} onChange={(v) => { setTermText(v); setMaturityText(null); }} />
        <TextInput label="Ngày đáo hạn mới" type="date" value={maturity} onChange={setMaturityText} />
        {expected !== undefined && (
          <p className="text-sm font-medium">Nhận khi đáo hạn: {formatVnd(expected)}</p>
        )}
        <Issues issues={issues} />
      </DialogForm>
    </DialogShell>
  );
}
