import { useId, useRef, useState, type ReactNode } from 'react';
import { CatalogSelect } from '../../../components/CatalogSelect';
import { formatVnd, parseQuantity, parseVnd } from '../../../domain/money';
import { todayVN } from '../../../domain/dates';

export const inputCls = 'min-h-11 w-full rounded border border-slate-300 p-2 text-base';
export const primaryBtnCls =
  'min-h-11 rounded bg-slate-900 px-4 font-medium text-white disabled:opacity-50';
export const secondaryBtnCls = 'min-h-11 rounded border border-slate-300 px-4';

/** Parse an input string; undefined when blank or invalid. */
export function tryParse(fn: (s: string) => number, s: string): number | undefined {
  if (s.trim() === '') return undefined;
  try {
    return fn(s);
  } catch {
    return undefined;
  }
}
export const tryVnd = (s: string) => tryParse(parseVnd, s);
export const tryQty = (s: string) => tryParse(parseQuantity, s);
/** "5,5" (% per year) -> 0.055, exact to 5 decimals. */
export const tryPercent = (s: string) => {
  const p = tryQty(s);
  return p === undefined ? undefined : Math.round(p * 1000) / 100000;
};

export const decimalsOk = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d === n;
/** Rate fraction -> percent text that round-trips exactly through tryPercent (numeric(7,5)). */
export const fmtPercent = (rate: number) => fmtQty(Math.round(rate * 100000) / 1000);
export const fmtQty = (n: number) => String(n).replace('.', ',');
export const fmtNum = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 6 });

/** Blocks double submit (ref guard) and exposes pending + translated error. */
export function useSubmitGuard() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<void>): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return { pending, error, run };
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-slate-700">
        {label}
      </label>
      {children(id)}
      {hint ? <p className="text-sm text-slate-500">{hint}</p> : null}
    </div>
  );
}

type TextProps = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'date' | 'number';
  hint?: ReactNode;
  placeholder?: string;
  inputMode?: 'numeric' | 'decimal' | 'text';
};
export function TextInput({ label, value, onChange, type = 'text', hint, placeholder, inputMode }: TextProps) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <input
          id={id}
          type={type}
          value={value}
          placeholder={placeholder}
          inputMode={inputMode}
          onChange={(e) => onChange(e.target.value)}
          className={inputCls}
        />
      )}
    </Field>
  );
}

export function MoneyInput(p: Omit<TextProps, 'type' | 'inputMode' | 'hint'>) {
  const n = tryVnd(p.value);
  const hint = n !== undefined ? formatVnd(n) : p.value.trim() !== '' ? 'Số tiền chưa hợp lệ' : undefined;
  return <TextInput {...p} inputMode="numeric" hint={hint} />;
}

export function QtyInput(p: Omit<TextProps, 'type' | 'inputMode' | 'hint'>) {
  const n = tryQty(p.value);
  const hint = n !== undefined ? fmtNum(n) : p.value.trim() !== '' ? 'Số chưa hợp lệ' : undefined;
  return <TextInput {...p} inputMode="decimal" hint={hint} />;
}

export function Issues({ issues }: { issues: string[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="list-disc pl-5 text-sm text-slate-500" aria-label="Còn thiếu">
      {issues.map((m) => (
        <li key={m}>{m}</li>
      ))}
    </ul>
  );
}

export function ErrorText({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-red-600">
      {error}
    </p>
  ) : null;
}

export type BaseState = {
  openedOn: string;
  legalOwnerId: string | null;
  realOwnerId: string | null;
  managerId: string | null;
  purposeId: string | null;
  platformId: string | null;
  txnRef: string;
  note: string;
};
export const emptyBase = (): BaseState => ({
  openedOn: todayVN(),
  legalOwnerId: null,
  realOwnerId: null,
  managerId: null,
  purposeId: null,
  platformId: null,
  txnRef: '',
  note: '',
});
export const baseJson = (b: BaseState) => ({
  opened_on: b.openedOn,
  legal_owner_id: b.legalOwnerId,
  real_owner_id: b.realOwnerId,
  manager_id: b.managerId,
  purpose_id: b.purposeId,
  platform_id: b.platformId,
  platform_txn_ref: b.txnRef.trim() || null,
  note: b.note.trim() || null,
});
export const baseSchemaInput = (b: BaseState) => ({
  openedOn: b.openedOn,
  legalOwnerId: b.legalOwnerId,
  realOwnerId: b.realOwnerId,
  managerId: b.managerId,
  purposeId: b.purposeId,
  platformId: b.platformId,
  platformTxnRef: b.txnRef.trim() || null,
  note: b.note.trim() || null,
});

export function OwnerSelects(p: { value: BaseState; onChange: (v: BaseState) => void }) {
  const { value: b, onChange } = p;
  return (
    <>
      <CatalogSelect kind="person" label="Chủ sở hữu pháp lý" allowCreate value={b.legalOwnerId} onChange={(v) => onChange({ ...b, legalOwnerId: v })} />
      <CatalogSelect kind="person" label="Chủ sở hữu thực" allowCreate value={b.realOwnerId} onChange={(v) => onChange({ ...b, realOwnerId: v })} />
      <CatalogSelect kind="person" label="Người quản lý" allowCreate value={b.managerId} onChange={(v) => onChange({ ...b, managerId: v })} />
      <CatalogSelect kind="purpose" allowCreate value={b.purposeId} onChange={(v) => onChange({ ...b, purposeId: v })} />
      <CatalogSelect kind="platform" allowCreate value={b.platformId} onChange={(v) => onChange({ ...b, platformId: v })} />
    </>
  );
}

export function BaseFields({ value, onChange }: { value: BaseState; onChange: (v: BaseState) => void }) {
  return (
    <>
      <TextInput label="Ngày mở" type="date" value={value.openedOn} onChange={(v) => onChange({ ...value, openedOn: v })} />
      <OwnerSelects value={value} onChange={onChange} />
      <TextInput label="Mã giao dịch" value={value.txnRef} onChange={(v) => onChange({ ...value, txnRef: v })} />
      <TextInput label="Ghi chú" value={value.note} onChange={(v) => onChange({ ...value, note: v })} />
    </>
  );
}

export function SubmitButton({ label, disabled, pending }: { label: string; disabled: boolean; pending: boolean }) {
  return (
    <button type="submit" disabled={disabled || pending} aria-busy={pending} className={primaryBtnCls}>
      {label}
    </button>
  );
}
