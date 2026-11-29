import { useState } from 'react';
import { SellDialog } from '../actions/SellDialog';
import { SplitDialog } from '../actions/SplitDialog';
import { CorrectDialog } from '../actions/CorrectDialog';
import { RolloverDialog } from '../actions/RolloverDialog';
import { FundSellDialog } from '../actions/FundSellDialog';
import { FundTransferDialog } from '../actions/FundTransferDialog';
import type { AssetRow } from '../assetRows';

type Dialog = 'sell' | 'split' | 'correct' | 'rollover' | 'fundSell' | 'fundTransfer';

const btn = 'min-h-11 rounded border border-slate-300 px-3';

/** Tổng số CCQ đang giữ (mọi lô mở) trong cùng tiểu khoản + mã quỹ; cộng theo 6 chữ số thập phân. */
export function availableUnits(row: AssetRow, openRows: AssetRow[]): number {
  const micro = openRows
    .filter(
      (r) =>
        r.status === 'open' &&
        r.assetType === 'fund_lot' &&
        r.subAccountId === row.subAccountId &&
        r.fundCode === row.fundCode,
    )
    .reduce((s, r) => s + Math.round(r.remaining * 1e6), 0);
  return micro / 1e6;
}

/** Nút thao tác theo loại tài sản; vị thế đã đóng không có nút nào. */
export function ActionButtons(p: { row: AssetRow; openRows: AssetRow[]; onDone: () => void }) {
  const { row } = p;
  const [dialog, setDialog] = useState<Dialog | null>(null);
  if (row.status !== 'open') return null;

  const close = () => setDialog(null);
  const done = () => {
    setDialog(null);
    p.onDone();
  };
  const t = row.assetType;
  const lifecycle = t === 'savings' || t === 'cd' || t === 'metal' ? t : null;
  const fundAvailable = t === 'fund_lot' ? availableUnits(row, p.openRows) : 0;
  // Same preconditions as the RolloverDialog render below, so the button is never a dead tap.
  const canRollover =
    t === 'savings' &&
    row.interestMode === 'postpaid' &&
    row.maturityOn !== null &&
    row.annualRate !== null &&
    row.termMonths !== null;

  const buttons: [Dialog, string][] = [];
  if (lifecycle) {
    buttons.push(['sell', t === 'savings' ? 'Bán/Rút' : 'Bán'], ['split', 'Tách']);
  }
  buttons.push(['correct', 'Sửa']);
  if (canRollover) buttons.push(['rollover', 'Tái tục']);
  if (t === 'fund_lot' && row.subAccountId && row.fundCode && fundAvailable > 0) {
    buttons.push(['fundSell', 'Bán'], ['fundTransfer', 'Chuyển két']);
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {buttons.map(([key, label]) => (
          <button key={key} type="button" className={btn} onClick={() => setDialog(key)}>
            {label}
          </button>
        ))}
      </div>
      {dialog === 'sell' && lifecycle && (
        <SellDialog position={{ id: row.id, assetType: lifecycle, remaining: row.remaining }} onClose={close} onDone={done} />
      )}
      {dialog === 'split' && lifecycle && (
        <SplitDialog position={{ id: row.id, assetType: lifecycle, remaining: row.remaining }} onClose={close} onDone={done} />
      )}
      {dialog === 'correct' && (
        <CorrectDialog
          position={{
            id: row.id,
            assetType: row.assetType,
            amount: row.amount,
            remaining: row.remaining,
            cost: row.cost,
            openedOn: row.openedOn,
            legalOwnerId: row.legalOwnerId,
            realOwnerId: row.realOwnerId,
            managerId: row.managerId,
            purposeId: row.purposeId,
            platformId: row.platformId,
            platformTxnRef: row.platformTxnRef,
            note: row.note,
            detail: row.detail,
          }}
          onClose={close}
          onDone={done}
        />
      )}
      {dialog === 'rollover' && row.interestMode && row.maturityOn && row.annualRate !== null && row.termMonths !== null && (
        <RolloverDialog
          position={{
            id: row.id,
            remaining: row.remaining,
            maturityOn: row.maturityOn,
            annualRate: row.annualRate,
            termMonths: row.termMonths,
            interestMode: row.interestMode,
          }}
          onClose={close}
          onDone={done}
        />
      )}
      {dialog === 'fundSell' && row.subAccountId && row.fundCode && (
        <FundSellDialog subAccountId={row.subAccountId} fundCode={row.fundCode} available={fundAvailable} onClose={close} onDone={done} />
      )}
      {dialog === 'fundTransfer' && row.subAccountId && row.fundCode && (
        <FundTransferDialog fromSub={row.subAccountId} fundCode={row.fundCode} available={fundAvailable} onClose={close} onDone={done} />
      )}
    </>
  );
}
