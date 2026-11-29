import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { todayVN } from '../../../domain/dates';
import { useSubAccounts } from '../../funds/useSubAccounts';
import { DialogForm, DialogShell } from './DialogShell';
import {
  Field, Issues, MoneyInput, QtyInput, TextInput, decimalsOk, fmtNum, inputCls,
  tryQty, tryVnd, useSubmitGuard,
} from '../forms/fields';

type Mode = 'book' | 'real';

export function FundTransferDialog(p: {
  fromSub: string;
  fundCode: string;
  available: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const subs = useSubAccounts();
  const [toSub, setToSub] = useState('');
  const [date, setDate] = useState(todayVN());
  const [unitsText, setUnitsText] = useState('');
  const [mode, setMode] = useState<Mode>('book');
  const [proceedsText, setProceedsText] = useState('');
  const [feeText, setFeeText] = useState('0');
  const [buyUnitsText, setBuyUnitsText] = useState('');
  const [buyPriceText, setBuyPriceText] = useState('');

  const units = tryQty(unitsText);
  const proceeds = tryVnd(proceedsText);
  const fee = tryVnd(feeText);
  const buyUnits = tryQty(buyUnitsText);
  const buyPrice = tryQty(buyPriceText);
  const real = mode === 'real';

  const issues: string[] = [];
  if (!toSub) issues.push('Cần chọn tiểu khoản đích');
  if (!date) issues.push('Cần nhập ngày chuyển');
  if (units === undefined || units <= 0) issues.push('Số đơn vị chuyển phải lớn hơn 0');
  else if (units > p.available) issues.push('Không được chuyển vượt số đang có');
  else if (!decimalsOk(units, 6)) issues.push('Số đơn vị tối đa 6 chữ số thập phân');
  if (real) {
    if (proceeds === undefined || proceeds < 0) issues.push('Chuyển thực tế cần nhập tiền thu về');
    if (fee === undefined || fee < 0) issues.push('Phí không hợp lệ');
    else if (proceeds !== undefined && fee > proceeds) issues.push('Phí không được vượt quá tiền thu về');
    if (buyUnits === undefined || buyUnits <= 0 || !decimalsOk(buyUnits, 6)) issues.push('Cần nhập số đơn vị mua lại (tối đa 6 chữ số thập phân)');
    if (buyPrice === undefined || buyPrice <= 0 || !decimalsOk(buyPrice, 4)) issues.push('Cần nhập giá mua lại (tối đa 4 chữ số thập phân)');
  }

  async function submit() {
    if (issues.length > 0) return;
    const ok = await guard.run(async () => {
      await api.fundTransfer({
        fromSub: p.fromSub,
        toSub,
        fundCode: p.fundCode,
        onDate: date,
        units: units!,
        mode,
        proceeds: real ? proceeds! : null,
        fee: real ? fee! : 0,
        buyUnits: real ? buyUnits! : null,
        buyUnitPrice: real ? buyPrice! : null,
      });
      await qc.invalidateQueries({ queryKey: ['positions'] });
    });
    if (ok) p.onDone();
  }

  const others = (subs.data ?? []).filter((s) => s.id !== p.fromSub);
  return (
    <DialogShell title="Chuyển quỹ" onClose={p.onClose}>
      <DialogForm
        onSubmit={() => void submit()}
        onClose={p.onClose}
        submitLabel="Chuyển"
        disabled={issues.length > 0}
        pending={guard.pending}
        error={guard.error ?? (subs.error ? subs.error.message : null)}
      >
        <p className="text-sm text-slate-500">
          {p.fundCode}: đang có {fmtNum(p.available)} đơn vị ở tiểu khoản này.
        </p>
        <Field label="Tiểu khoản đích">
          {(id) => (
            <select id={id} value={toSub} onChange={(e) => setToSub(e.target.value)} className={inputCls}>
              <option value="">{subs.isPending ? 'Đang tải…' : 'Chọn tiểu khoản'}</option>
              {others.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TextInput label="Ngày chuyển" type="date" value={date} onChange={setDate} />
        <QtyInput label="Số đơn vị chuyển" value={unitsText} onChange={setUnitsText} />
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm text-slate-700">Cách chuyển</legend>
          <label className="flex min-h-11 items-start gap-2">
            <input type="radio" name="transfer-mode" checked={!real} onChange={() => setMode('book')} className="mt-1" />
            <span>
              Ghi sổ — chỉ đổi tiểu khoản, không có tiền di chuyển, giữ nguyên ngày mua và giá vốn.
            </span>
          </label>
          <label className="flex min-h-11 items-start gap-2">
            <input type="radio" name="transfer-mode" checked={real} onChange={() => setMode('real')} className="mt-1" />
            <span>
              Chuyển thực tế — bán ở tiểu khoản cũ rồi mua lại ở tiểu khoản mới, tính theo giá thực.
            </span>
          </label>
        </fieldset>
        {real && (
          <>
            <MoneyInput label="Tiền thu về" value={proceedsText} onChange={setProceedsText} />
            <MoneyInput label="Phí" value={feeText} onChange={setFeeText} />
            <QtyInput label="Số đơn vị mua lại" value={buyUnitsText} onChange={setBuyUnitsText} />
            <QtyInput label="Giá mua lại (NAV)" value={buyPriceText} onChange={setBuyPriceText} />
          </>
        )}
        <Issues issues={issues} />
      </DialogForm>
    </DialogShell>
  );
}
