import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { CatalogSelect } from '../../../components/CatalogSelect';
import { todayVN } from '../../../domain/dates';
import { formatVnd } from '../../../domain/money';
import { useSubAccounts } from '../../funds/useSubAccounts';
import { useCatalog } from '../../catalogs/useCatalog';
import { fundBuySchema } from '../schemas';
import {
  ErrorText, Field, Issues, MoneyInput, QtyInput, SubmitButton, TextInput,
  inputCls, tryQty, tryVnd, useSubmitGuard,
} from './fields';

export function FundBuyForm() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const subs = useSubAccounts();
  const [subId, setSubId] = useState('');
  const platforms = useCatalog('platform');
  const people = useCatalog('person');
  const selected = subs.data?.find((s) => s.id === subId);
  const nameOf = (items: { id: string; name: string }[] | undefined, id?: string | null) =>
    id ? items?.find((i) => i.id === id)?.name : undefined;
  const [date, setDate] = useState(todayVN());
  const [fundCode, setFundCode] = useState('');
  const [units, setUnits] = useState('');
  const [price, setPrice] = useState('');
  const [total, setTotal] = useState('');
  const [txnRef, setTxnRef] = useState('');
  const [issuerId, setIssuerId] = useState<string | null>(null);

  const parsed = fundBuySchema.safeParse({
    subAccountId: subId || undefined,
    openedOn: date,
    fundCode,
    units: tryQty(units),
    unitPrice: tryQty(price),
    total: tryVnd(total),
    platformTxnRef: txnRef.trim() || null,
    issuerId,
  });
  const issues = parsed.success ? [] : [...new Set(parsed.error.issues.map((i) => i.message))];
  const u = tryQty(units);
  const pr = tryQty(price);
  const suggested = u !== undefined && pr !== undefined ? Math.round(u * pr) : undefined;

  async function submit() {
    if (!parsed.success) return;
    const v = parsed.data;
    await guard.run(async () => {
      const id = await api.fundBuy({
        subAccountId: v.subAccountId,
        onDate: v.openedOn,
        fundCode: v.fundCode.trim(),
        units: v.units,
        unitPrice: v.unitPrice,
        total: v.total,
        platformTxnRef: v.platformTxnRef ?? null,
        issuerId: v.issuerId ?? null,
      });
      await qc.invalidateQueries({ queryKey: ['positions'] });
      nav(`/assets/${id}`);
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-3"
    >
      <Field
        label="Tiểu khoản"
        hint={
          <>
            {subs.data?.length === 0 ? 'Chưa có tiểu khoản. ' : null}
            {selected ? (
              <>
                Nền tảng: <b>{nameOf(platforms.data, selected.platform_id) ?? 'chưa đặt'}</b>
                {' · Chủ sở hữu: '}
                {nameOf(people.data, selected.real_owner_id ?? selected.legal_owner_id) ?? 'chưa đặt'}
                {' (lấy theo tiểu khoản). '}
              </>
            ) : null}
            <Link to="/more/funds" className="text-sky-700 underline">{selected ? 'Sửa / tạo tiểu khoản' : '+ Tạo tiểu khoản'}</Link>
          </>
        }
      >
        {(id) => (
          <select id={id} value={subId} onChange={(e) => setSubId(e.target.value)} className={inputCls}>
            <option value="">{subs.isPending ? 'Đang tải…' : 'Chọn tiểu khoản'}</option>
            {subs.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <TextInput label="Ngày mua" type="date" value={date} onChange={setDate} />
      <TextInput label="Mã quỹ" value={fundCode} onChange={setFundCode} />
      <QtyInput label="Số đơn vị" value={units} onChange={setUnits} />
      <QtyInput label="Giá CCQ (NAV)" value={price} onChange={setPrice} />
      <MoneyInput label="Tổng tiền" value={total} onChange={setTotal} />
      {suggested !== undefined && (
        <p className="text-sm text-slate-500">Số đơn vị × giá = {formatVnd(suggested)}</p>
      )}
      <TextInput label="Mã giao dịch" value={txnRef} onChange={setTxnRef} />
      <CatalogSelect kind="institution" label="Công ty quản lý quỹ" allowCreate value={issuerId} onChange={setIssuerId} />
      <Issues issues={issues} />
      <ErrorText error={guard.error} />
      <SubmitButton label="Lưu mua quỹ" disabled={!parsed.success} pending={guard.pending} />
    </form>
  );
}
