import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { supabase } from '../../../lib/supabase';
import { CatalogSelect } from '../../../components/CatalogSelect';
import { addMonths } from '../../../domain/dates';
import { formatVnd } from '../../../domain/money';
import { expectedAtMaturity, type InterestMode } from '../../../domain/savings';
import { savingsSchema } from '../schemas';
import {
  BaseFields, ErrorText, Field, Issues, MoneyInput, QtyInput, SubmitButton, TextInput,
  baseJson, baseSchemaInput, emptyBase, inputCls, tryPercent, tryQty, tryVnd, useSubmitGuard,
} from './fields';

type Source = { id: string; code: string; remaining: number };

/** Open prepaid_subbook savings that can fund a new savings (sổ con). */
function useSubbookSources() {
  return useQuery({
    queryKey: ['positions', 'subbook-sources'],
    queryFn: async (): Promise<Source[]> => {
      const { data, error } = await supabase
        .from('positions')
        .select('id, code, remaining, savings_details!inner(interest_mode)')
        .eq('asset_type', 'savings')
        .eq('status', 'open')
        .eq('savings_details.interest_mode', 'prepaid_subbook')
        .order('code');
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => ({ id: r.id as string, code: r.code as string, remaining: Number(r.remaining) }));
    },
  });
}

const MODES: { value: InterestMode; label: string }[] = [
  { value: 'postpaid', label: 'Trả lãi cuối kỳ' },
  { value: 'prepaid_spent', label: 'Trả lãi trước (đã chi tiêu)' },
  { value: 'prepaid_subbook', label: 'Trả lãi trước (sổ con)' },
];

export function SavingsForm() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const sources = useSubbookSources();
  const [base, setBase] = useState(emptyBase());
  const [principal, setPrincipal] = useState('');
  const [term, setTerm] = useState('');
  const [maturityText, setMaturityText] = useState<string | null>(null);
  const [rate, setRate] = useState('');
  const [mode, setMode] = useState<InterestMode>('postpaid');
  const [prepaid, setPrepaid] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [bankId, setBankId] = useState<string | null>(null);
  const [paper, setPaper] = useState(false);
  const [srcAmounts, setSrcAmounts] = useState<Record<string, string>>({});

  const termN = tryQty(term);
  const maturity =
    maturityText ??
    (termN !== undefined && Number.isInteger(termN) && termN > 0 && base.openedOn ? addMonths(base.openedOn, termN) : '');
  const srcList = Object.entries(srcAmounts)
    .filter(([, v]) => v.trim() !== '')
    .map(([sourceId, v]) => ({ sourceId, amount: tryVnd(v) }));

  const parsed = savingsSchema.safeParse({
    ...baseSchemaInput(base),
    principal: tryVnd(principal),
    termMonths: termN,
    maturityOn: maturity,
    annualRate: tryPercent(rate),
    interestMode: mode,
    prepaidInterest: mode === 'postpaid' ? undefined : tryVnd(prepaid),
    accountNo: accountNo.trim() || null,
    bankId,
    hasPaperBook: paper,
    sources: srcList.length > 0 ? srcList : undefined,
  });
  const issues = parsed.success ? [] : [...new Set(parsed.error.issues.map((i) => i.message))];
  const expected = parsed.success
    ? expectedAtMaturity({
        principal: parsed.data.principal,
        openedOn: parsed.data.openedOn,
        maturityOn: parsed.data.maturityOn,
        annualRate: parsed.data.annualRate,
        interestMode: parsed.data.interestMode,
      })
    : undefined;

  async function submit() {
    if (!parsed.success) return;
    const v = parsed.data;
    await guard.run(async () => {
      const id = await api.createSavings({
        base: { ...baseJson(base), principal: v.principal },
        detail: {
          account_no: v.accountNo ?? null,
          bank_id: v.bankId ?? null,
          has_paper_book: v.hasPaperBook ?? false,
          term_months: v.termMonths,
          maturity_on: v.maturityOn,
          annual_rate: v.annualRate,
          interest_mode: v.interestMode,
          prepaid_interest: v.interestMode === 'postpaid' ? null : (v.prepaidInterest ?? null),
        },
        sources: v.sources?.map((s) => ({ source_id: s.sourceId, amount: s.amount })) ?? null,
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
      <MoneyInput label="Tiền gốc" value={principal} onChange={setPrincipal} />
      <BaseFields value={base} onChange={setBase} />
      <CatalogSelect kind="institution" label="Ngân hàng" allowCreate value={bankId} onChange={setBankId} />
      <TextInput label="Số tài khoản" value={accountNo} onChange={setAccountNo} />
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={paper} onChange={(e) => setPaper(e.target.checked)} />
        Có sổ giấy
      </label>
      <TextInput label="Kỳ hạn (tháng)" inputMode="numeric" value={term} onChange={(v) => { setTerm(v); setMaturityText(null); }} />
      <TextInput label="Ngày đáo hạn" type="date" value={maturity} onChange={setMaturityText} />
      <QtyInput label="Lãi suất (%/năm)" value={rate} onChange={setRate} />
      <Field label="Hình thức trả lãi">
        {(id) => (
          <select id={id} value={mode} onChange={(e) => setMode(e.target.value as InterestMode)} className={inputCls}>
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      {mode !== 'postpaid' && <MoneyInput label="Lãi trả trước" value={prepaid} onChange={setPrepaid} />}
      {(sources.data?.length ?? 0) > 0 && (
        <fieldset className="flex flex-col gap-2 rounded border border-slate-200 p-3">
          <legend className="px-1 text-sm font-medium">Góp từ sổ con (tuỳ chọn)</legend>
          {sources.data!.map((s) => (
            <MoneyInput
              key={s.id}
              label={`Góp từ ${s.code} (còn ${formatVnd(s.remaining)})`}
              value={srcAmounts[s.id] ?? ''}
              onChange={(v) => setSrcAmounts({ ...srcAmounts, [s.id]: v })}
            />
          ))}
        </fieldset>
      )}
      {expected !== undefined && (
        <p className="rounded bg-slate-50 p-2 text-sm font-medium">
          {mode === 'postpaid' ? 'Nhận khi đáo hạn' : 'Nhận khi đáo hạn (chỉ gốc, lãi đã trả trước)'}: {formatVnd(expected)}
        </p>
      )}
      <Issues issues={issues} />
      <ErrorText error={guard.error} />
      <SubmitButton label="Lưu tiết kiệm" disabled={!parsed.success} pending={guard.pending} />
    </form>
  );
}
