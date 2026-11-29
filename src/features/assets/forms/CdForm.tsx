import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, translateError } from '../../../lib/api';
import { supabase } from '../../../lib/supabase';
import { CatalogSelect } from '../../../components/CatalogSelect';
import { cdValueOn, type RateRow } from '../../../domain/cd';
import { formatVnd } from '../../../domain/money';
import { cdSchema } from '../schemas';
import {
  BaseFields, ErrorText, Field, Issues, MoneyInput, SubmitButton, TextInput,
  baseJson, baseSchemaInput, emptyBase, inputCls, tryVnd, useSubmitGuard,
} from './fields';

type DbRow = { unit: 'day' | 'month'; from_n: number; to_n: number; annual_rate: number | string };
type Table = { id: string; name: string; rate_table_rows: DbRow[] };

function useRateTableOptions() {
  return useQuery({
    queryKey: ['rate_tables'],
    queryFn: async (): Promise<Table[]> => {
      const { data, error } = await supabase
        .from('rate_tables')
        .select('id, name, rate_table_rows(unit, from_n, to_n, annual_rate)')
        .order('name');
      if (error) throw new Error(translateError(error.message));
      return (data ?? []) as unknown as Table[];
    },
  });
}

export function CdForm() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const tables = useRateTableOptions();
  const [base, setBase] = useState(emptyBase());
  const [principal, setPrincipal] = useState('');
  const [contractNo, setContractNo] = useState('');
  const [issuerId, setIssuerId] = useState<string | null>(null);
  const [maturityOn, setMaturityOn] = useState('');
  const [tableId, setTableId] = useState('');
  const [expectedText, setExpectedText] = useState('');

  const parsed = cdSchema.safeParse({
    ...baseSchemaInput(base),
    principal: tryVnd(principal),
    contractNo: contractNo.trim() || null,
    issuerId,
    maturityOn,
    rateTableId: tableId || undefined,
    expectedAtMaturity: tryVnd(expectedText),
  });
  const issues = parsed.success ? [] : [...new Set(parsed.error.issues.map((i) => i.message))];
  if (expectedText.trim() !== '' && tryVnd(expectedText) === undefined) issues.push('Số tiền kỳ vọng không hợp lệ');

  let estimate: string | undefined;
  if (parsed.success) {
    const rows: RateRow[] = (tables.data?.find((t) => t.id === tableId)?.rate_table_rows ?? []).map((r) => ({
      unit: r.unit,
      fromN: r.from_n,
      toN: r.to_n,
      annualRate: Number(r.annual_rate),
    }));
    try {
      estimate = formatVnd(
        cdValueOn({ principal: parsed.data.principal, openedOn: parsed.data.openedOn, maturityOn: parsed.data.maturityOn, rows }, parsed.data.maturityOn),
      );
    } catch (e) {
      estimate = e instanceof Error ? e.message : undefined;
    }
  }

  async function submit() {
    if (!parsed.success) return;
    const v = parsed.data;
    await guard.run(async () => {
      const id = await api.createCd({
        base: { ...baseJson(base), principal: v.principal },
        detail: {
          contract_no: v.contractNo ?? null,
          issuer_id: v.issuerId ?? null,
          maturity_on: v.maturityOn,
          rate_table_id: v.rateTableId,
          expected_at_maturity: v.expectedAtMaturity ?? null,
        },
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
      <TextInput label="Số hợp đồng" value={contractNo} onChange={setContractNo} />
      <CatalogSelect kind="institution" label="Tổ chức phát hành" allowCreate value={issuerId} onChange={setIssuerId} />
      <TextInput label="Ngày đáo hạn" type="date" value={maturityOn} onChange={setMaturityOn} />
      <Field label="Bảng lãi">
        {(id) => (
          <select id={id} value={tableId} onChange={(e) => setTableId(e.target.value)} className={inputCls}>
            <option value="">{tables.isPending ? 'Đang tải…' : 'Chọn bảng lãi'}</option>
            {tables.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <MoneyInput label="Số tiền kỳ vọng khi đáo hạn (tuỳ chọn)" value={expectedText} onChange={setExpectedText} />
      {estimate && <p className="rounded bg-slate-50 p-2 text-sm font-medium">Ước tính khi đáo hạn theo bảng lãi: {estimate}</p>}
      <Issues issues={issues} />
      <ErrorText error={guard.error} />
      <SubmitButton label="Lưu CCCD" disabled={issues.length > 0} pending={guard.pending} />
    </form>
  );
}
