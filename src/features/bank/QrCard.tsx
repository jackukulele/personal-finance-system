import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { buildVietQrPayload } from '../../domain/vietqr';
import { parseVnd } from '../../domain/money';
import { BANKS } from '../../domain/banks';

export type QrAccount = {
  nickname: string;
  bank_bin: string;
  account_no: string;
  holder_name?: string | null;
};

type Props = { account: QrAccount; amount?: number; message?: string };

const input = 'min-h-11 w-full rounded border border-slate-300 p-2 text-base';

/** Xoá nội dung canvas (đặt lại kích thước là cách xoá chắc chắn, kể cả khi không lấy được context). */
function clearCanvas(c: HTMLCanvasElement | null): void {
  if (!c) return;
  c.width = 0;
  c.height = 0;
}

/** Vẽ QR VietQR cục bộ (không gọi dịch vụ ngoài) lên canvas. */
export function QrCard({ account, amount, message }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [amountText, setAmountText] = useState(amount ? String(amount) : '');
  const [msg, setMsg] = useState(message ?? '');
  const [error, setError] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const bank = BANKS.find((b) => b.bin === account.bank_bin);

  useEffect(() => {
    let payload: string;
    try {
      const amt = amountText.trim() === '' ? undefined : parseVnd(amountText);
      payload = buildVietQrPayload({
        bankBin: account.bank_bin,
        accountNo: account.account_no,
        amount: amt,
        message: msg.trim() === '' ? undefined : msg.trim(),
      });
    } catch (e) {
      // Không để lại QR cũ (số tiền / nội dung trước) có thể bị quét nhầm.
      clearCanvas(canvas.current);
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    setError(null);
    if (canvas.current) {
      QRCode.toCanvas(canvas.current, payload, { width: 256, margin: 2 }).catch((e: unknown) => {
        clearCanvas(canvas.current);
        setError(e instanceof Error ? e.message : String(e));
      });
    }
  }, [account.bank_bin, account.account_no, amountText, msg]);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(account.account_no);
      setCopyError(null);
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError('Không sao chép được, hãy chép thủ công');
    }
  }

  function save() {
    canvas.current?.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `qr-${account.nickname || account.account_no}.png`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  return (
    <div className="flex flex-col items-center gap-3 rounded border border-slate-200 p-3">
      <div className="text-center text-sm">
        <div className="font-medium">{account.nickname}</div>
        <div className="text-slate-600">
          {bank ? `${bank.short} · ` : ''}
          {account.holder_name}
        </div>
      </div>
      <canvas ref={canvas} aria-label="Mã QR" hidden={!!error} className="max-w-full" />
      <div className="grid w-full grid-cols-1 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          Số tiền (không bắt buộc)
          <input inputMode="numeric" value={amountText} onChange={(e) => setAmountText(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Nội dung (không bắt buộc)
          <input value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={50} className={input} />
        </label>
      </div>
      {(error || copyError) && (
        <p role="alert" className="text-sm text-red-600">
          {[error, copyError].filter(Boolean).join(' · ')}
        </p>
      )}
      <div className="flex w-full gap-2">
        <button type="button" onClick={() => void copy()} className="min-h-11 flex-1 rounded border border-slate-300">
          {copied ? 'Đã sao chép' : 'Sao chép số TK'}
        </button>
        <button type="button" onClick={save} disabled={!!error} className="min-h-11 flex-1 rounded border border-slate-300 disabled:opacity-50">
          Lưu ảnh QR
        </button>
      </div>
    </div>
  );
}
