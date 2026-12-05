import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { CatalogSelect } from '../../../components/CatalogSelect';
import { DialogForm, DialogShell } from './DialogShell';
import {
  Issues, MoneyInput, OwnerSelects, QtyInput, TextInput,
  fmtPercent, fmtQty, decimalsOk, tryPercent, tryQty, tryVnd, useSubmitGuard, type BaseState,
} from '../forms/fields';

export type CorrectPosition = {
  id: string;
  assetType: 'savings' | 'cd' | 'metal' | 'fund_lot';
  amount: number;
  remaining: number;
  cost: number;
  openedOn: string;
  legalOwnerId: string | null;
  realOwnerId: string | null;
  managerId: string | null;
  purposeId: string | null;
  platformId: string | null;
  platformTxnRef: string | null;
  note: string | null;
  /** Current detail-table values (snake_case DB columns). */
  detail: Record<string, unknown>;
};

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const pct = (v: unknown) => (typeof v === 'number' || typeof v === 'string' ? fmtPercent(Number(v)) : '');

export function CorrectDialog(p: { position: CorrectPosition; onClose: () => void; onDone: () => void }) {
  const { position: pos } = p;
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const isFund = pos.assetType === 'fund_lot';
  const qtyAsset = pos.assetType === 'metal' || isFund; // decimal amounts
  const canEditAmount = pos.remaining === pos.amount;
  // Tiết kiệm / CCTG: giá vốn luôn bằng tiền gốc, DB tự đặt theo số tiền gốc mới.
  const costFollowsPrincipal = pos.assetType === 'savings' || pos.assetType === 'cd';
  const d = pos.detail;

  const [base, setBase] = useState<BaseState>({
    openedOn: pos.openedOn,
    legalOwnerId: pos.legalOwnerId,
    realOwnerId: pos.realOwnerId,
    managerId: pos.managerId,
    purposeId: pos.purposeId,
    platformId: pos.platformId,
    txnRef: pos.platformTxnRef ?? '',
    note: pos.note ?? '',
  });
  const [amount, setAmount] = useState(fmtQty(pos.amount));
  const [cost, setCost] = useState(String(pos.cost));
  const [reason, setReason] = useState('');
  const [accountNo, setAccountNo] = useState(str(d.account_no));
  const [contractNo, setContractNo] = useState(str(d.contract_no));
  const [maturityOn, setMaturityOn] = useState(str(d.maturity_on));
  const [rate, setRate] = useState(pct(d.annual_rate));
  const [product, setProduct] = useState(str(d.product));
  const [unitPrice, setUnitPrice] = useState(isFund ? (d.unit_price == null ? '' : fmtQty(Number(d.unit_price))) : str(d.unit_price));
  const [issuerId, setIssuerId] = useState<string | null>((d.issuer_id as string | null) ?? null);

  const amountN = (qtyAsset ? tryQty : tryVnd)(amount);
  const costN = tryVnd(cost);
  const basePatch: Record<string, unknown> = {};
  const detailPatch: Record<string, unknown> = {};
  const put = (o: Record<string, unknown>, k: string, now: unknown, was: unknown) => {
    if (now !== was) o[k] = now;
  };
  put(basePatch, 'opened_on', base.openedOn, pos.openedOn);
  put(basePatch, 'platform_txn_ref', base.txnRef.trim() || null, pos.platformTxnRef);
  put(basePatch, 'note', base.note.trim() || null, pos.note);
  if (canEditAmount && amountN !== undefined) put(basePatch, 'amount', amountN, pos.amount);
  if (!costFollowsPrincipal && costN !== undefined) put(basePatch, 'cost', costN, pos.cost);
  if (!isFund) {
    put(basePatch, 'legal_owner_id', base.legalOwnerId, pos.legalOwnerId);
    put(basePatch, 'real_owner_id', base.realOwnerId, pos.realOwnerId);
    put(basePatch, 'manager_id', base.managerId, pos.managerId);
    put(basePatch, 'purpose_id', base.purposeId, pos.purposeId);
    put(basePatch, 'platform_id', base.platformId, pos.platformId);
  }
  if (pos.assetType === 'savings') {
    put(detailPatch, 'account_no', accountNo.trim() || null, d.account_no ?? null);
    put(detailPatch, 'maturity_on', maturityOn, d.maturity_on);
    const r = tryPercent(rate);
    if (r !== undefined) put(detailPatch, 'annual_rate', r, Number(d.annual_rate));
  } else if (pos.assetType === 'cd') {
    put(detailPatch, 'contract_no', contractNo.trim() || null, d.contract_no ?? null);
    put(detailPatch, 'maturity_on', maturityOn, d.maturity_on);
  } else if (pos.assetType === 'metal') {
    put(detailPatch, 'product', product.trim() || null, d.product ?? null);
    const u = tryVnd(unitPrice);
    if (u !== undefined) put(detailPatch, 'unit_price', u, d.unit_price === null ? undefined : Number(d.unit_price));
  } else {
    const u = tryQty(unitPrice);
    if (u !== undefined) put(detailPatch, 'unit_price', u, d.unit_price === null ? undefined : Number(d.unit_price));
    put(detailPatch, 'issuer_id', issuerId, d.issuer_id ?? null);
  }

  const changed = Object.keys(basePatch).length + Object.keys(detailPatch).length > 0;
  const issues: string[] = [];
  if (!changed) issues.push('Chưa có thay đổi nào');
  if (!reason.trim()) issues.push('Cần nhập lý do sửa');
  if (!base.openedOn) issues.push('Cần nhập ngày mở');
  if (!costFollowsPrincipal && (costN === undefined || costN < 0)) issues.push('Giá vốn không hợp lệ');
  if (canEditAmount && (amountN === undefined || amountN <= 0)) issues.push('Số lượng gốc phải lớn hơn 0');
  else if (canEditAmount && qtyAsset && !decimalsOk(amountN!, 6)) issues.push('Số lượng gốc tối đa 6 chữ số thập phân');

  async function submit() {
    if (issues.length > 0) return;
    const ok = await guard.run(async () => {
      await api.correctPosition({ positionId: pos.id, basePatch, detailPatch, reason: reason.trim() });
      await qc.invalidateQueries({ queryKey: ['positions'] });
    });
    if (ok) p.onDone();
  }

  return (
    <DialogShell title="Sửa" onClose={p.onClose}>
      <DialogForm
        onSubmit={() => void submit()}
        onClose={p.onClose}
        submitLabel="Sửa"
        disabled={issues.length > 0}
        pending={guard.pending}
        error={guard.error}
      >
        <p className="text-sm text-slate-500">
          Khoản cũ sẽ đóng và một khoản mới thay thế, giữ ngày mở gốc nếu bạn không đổi.
        </p>
        <TextInput label="Ngày mở" type="date" value={base.openedOn} onChange={(v) => setBase({ ...base, openedOn: v })} />
        {!isFund && <OwnerSelects value={base} onChange={setBase} />}
        <TextInput label="Mã giao dịch" value={base.txnRef} onChange={(v) => setBase({ ...base, txnRef: v })} />
        <TextInput label="Ghi chú" value={base.note} onChange={(v) => setBase({ ...base, note: v })} />
        {canEditAmount &&
          (qtyAsset ? (
            <QtyInput label="Số tiền / số lượng gốc" value={amount} onChange={setAmount} />
          ) : (
            <MoneyInput label="Số tiền / số lượng gốc" value={amount} onChange={setAmount} />
          ))}
        {!costFollowsPrincipal && <MoneyInput label="Giá vốn" value={cost} onChange={setCost} />}
        {pos.assetType === 'savings' && (
          <>
            <TextInput label="Số tài khoản" value={accountNo} onChange={setAccountNo} />
            <TextInput label="Ngày đáo hạn" type="date" value={maturityOn} onChange={setMaturityOn} />
            <QtyInput label="Lãi suất (%/năm)" value={rate} onChange={setRate} />
          </>
        )}
        {pos.assetType === 'cd' && (
          <>
            <TextInput label="Số hợp đồng" value={contractNo} onChange={setContractNo} />
            <TextInput label="Ngày đáo hạn" type="date" value={maturityOn} onChange={setMaturityOn} />
          </>
        )}
        {pos.assetType === 'metal' && (
          <>
            <TextInput label="Sản phẩm" value={product} onChange={setProduct} />
            <MoneyInput label="Đơn giá" value={unitPrice} onChange={setUnitPrice} />
          </>
        )}
        {isFund && (
          <>
            <QtyInput label="Giá CCQ (NAV)" value={unitPrice} onChange={setUnitPrice} />
            <CatalogSelect kind="institution" allowCreate value={issuerId} onChange={setIssuerId} />
          </>
        )}
        <TextInput label="Lý do sửa" value={reason} onChange={setReason} />
        <Issues issues={issues} />
      </DialogForm>
    </DialogShell>
  );
}
