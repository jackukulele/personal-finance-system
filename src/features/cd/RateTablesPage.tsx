import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { api, translateError } from '../../lib/api';
import { parseQuantityInput } from '../../domain/money';
import { validateRateRows, type RateRow } from '../../domain/cd';

type DbRow = { unit: 'day' | 'month'; from_n: number; to_n: number; annual_rate: number | string };
type DbTable = { id: string; name: string; rate_table_rows: DbRow[] };
type FormRow = { unit: 'day' | 'month'; from: string; to: string; rate: string };

const fmtRate = (r: number | string) =>
  String(Math.round(Number(r) * 100000) / 1000).replace('.', ',');
const unitLabel = (u: 'day' | 'month') => (u === 'day' ? 'ngày' : 'tháng');
const emptyRow = (): FormRow => ({ unit: 'month', from: '', to: '', rate: '' });

function useRateTables() {
  return useQuery({
    queryKey: ['rate_tables'],
    queryFn: async (): Promise<DbTable[]> => {
      const { data, error } = await supabase
        .from('rate_tables')
        .select('id, name, rate_table_rows(unit, from_n, to_n, annual_rate)')
        .order('name');
      if (error) throw new Error(translateError(error.message));
      return (data ?? []) as unknown as DbTable[];
    },
  });
}

/** Chuyển dòng nhập (chuỗi) thành RateRow; trả lỗi cú pháp tiếng Việt nếu có. */
function parseRows(rows: FormRow[]): { parsed: RateRow[]; errors: string[] } {
  const errors: string[] = [];
  const parsed: RateRow[] = [];
  rows.forEach((r, i) => {
    try {
      const fromN = Number(r.from.trim());
      const toN = Number(r.to.trim());
      if (
        r.from.trim() === '' ||
        r.to.trim() === '' ||
        !Number.isInteger(fromN) ||
        !Number.isInteger(toN) ||
        fromN < 0 ||
        toN < 0
      ) {
        throw new Error('khoảng không hợp lệ');
      }
      const pct = parseQuantityInput(r.rate);
      if (pct < 0) throw new Error('lãi suất không hợp lệ');
      parsed.push({ unit: r.unit, fromN, toN, annualRate: Math.round(pct * 1000) / 100000 });
    } catch {
      errors.push(
        `Dòng ${i + 1}: nhập chưa hợp lệ (từ, đến là số nguyên ≥ 0; lãi suất là số, vd 5,5)`,
      );
    }
  });
  return { parsed, errors };
}

function Editor({ table, onDone }: { table: DbTable | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(table?.name ?? '');
  const [rows, setRows] = useState<FormRow[]>(
    table
      ? table.rate_table_rows.map((r) => ({
          unit: r.unit,
          from: String(r.from_n),
          to: String(r.to_n),
          rate: fmtRate(r.annual_rate),
        }))
      : [emptyRow()],
  );
  const save = useMutation({
    mutationFn: (parsed: RateRow[]) =>
      api.saveRateTable({
        name: name.trim(),
        tableId: table?.id ?? null,
        rows: parsed.map((r) => ({
          unit: r.unit,
          from_n: r.fromN,
          to_n: r.toN,
          annual_rate: r.annualRate,
        })),
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['rate_tables'] });
      onDone();
    },
  });

  const { parsed, errors: syntaxErrors } = parseRows(rows);
  const errors = [
    ...(name.trim() === '' ? ['Cần nhập tên bảng lãi'] : []),
    ...(rows.length === 0 ? ['Bảng lãi phải có ít nhất một dòng'] : []),
    ...syntaxErrors,
    ...(syntaxErrors.length === 0 ? validateRateRows(parsed) : []),
  ];

  const setRow = (i: number, patch: Partial<FormRow>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const input = 'min-h-11 w-full rounded border border-slate-300 p-2 text-base';

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (errors.length === 0) save.mutate(parsed);
      }}
      className="mt-3 flex flex-col gap-3"
    >
      <label className="flex flex-col gap-1 text-sm">
        Tên bảng lãi
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </label>
      {rows.map((r, i) => (
        <fieldset key={i} className="grid grid-cols-2 gap-2 rounded border border-slate-200 p-2">
          <legend className="px-1 text-sm">Dòng {i + 1}</legend>
          <label className="flex flex-col gap-1 text-sm">
            Đơn vị
            <select
              aria-label={`Dòng ${i + 1} đơn vị`}
              value={r.unit}
              onChange={(e) => setRow(i, { unit: e.target.value as 'day' | 'month' })}
              className={input}
            >
              <option value="day">{unitLabel('day')}</option>
              <option value="month">{unitLabel('month')}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Lãi suất %/năm
            <input
              aria-label={`Dòng ${i + 1} lãi suất %/năm`}
              inputMode="decimal"
              value={r.rate}
              onChange={(e) => setRow(i, { rate: e.target.value })}
              className={input}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Từ
            <input
              aria-label={`Dòng ${i + 1} từ`}
              inputMode="numeric"
              value={r.from}
              onChange={(e) => setRow(i, { from: e.target.value })}
              className={input}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Đến
            <input
              aria-label={`Dòng ${i + 1} đến`}
              inputMode="numeric"
              value={r.to}
              onChange={(e) => setRow(i, { to: e.target.value })}
              className={input}
            />
          </label>
          <button
            type="button"
            onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
            className="col-span-2 min-h-11 rounded border border-slate-300 text-red-600"
          >
            Xoá dòng {i + 1}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() => setRows((rs) => [...rs, emptyRow()])}
        className="min-h-11 rounded border border-slate-300"
      >
        Thêm dòng
      </button>
      {errors.length > 0 && (
        <ul role="alert" className="list-disc pl-5 text-sm text-red-600">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {save.error && (
        <p role="alert" className="text-sm text-red-600">
          {save.error.message}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={errors.length > 0 || save.isPending}
          className="min-h-11 flex-1 rounded bg-slate-900 text-white disabled:opacity-50"
        >
          Lưu
        </button>
        <button
          type="button"
          onClick={onDone}
          className="min-h-11 flex-1 rounded border border-slate-300"
        >
          Huỷ
        </button>
      </div>
    </form>
  );
}

export function RateTablesPage() {
  const { data = [], isPending, error } = useRateTables();
  const [editing, setEditing] = useState<DbTable | 'new' | null>(null);

  return (
    <section>
      <h1 className="text-xl font-semibold">Bảng lãi</h1>
      {editing ? (
        <Editor
          key={editing === 'new' ? 'new' : editing.id}
          table={editing === 'new' ? null : editing}
          onDone={() => setEditing(null)}
        />
      ) : (
        <>
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="mt-3 min-h-11 rounded bg-slate-900 px-4 text-white"
          >
            Thêm bảng lãi
          </button>
          {isPending && <p className="mt-2 text-slate-500">Đang tải…</p>}
          {error && (
            <p role="alert" className="mt-2 text-red-600">
              {error.message}
            </p>
          )}
          <ul className="mt-3 divide-y divide-slate-200 rounded border border-slate-200">
            {data.map((t) => (
              <li key={t.id} className="p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{t.name}</span>
                  <button
                    type="button"
                    aria-label={`Sửa ${t.name}`}
                    onClick={() => setEditing(t)}
                    className="min-h-11 min-w-11 rounded border border-slate-300"
                  >
                    Sửa
                  </button>
                </div>
                <ul className="mt-1 text-sm text-slate-600">
                  {[...t.rate_table_rows]
                    .sort((a, b) => a.unit.localeCompare(b.unit) || a.from_n - b.from_n)
                    .map((r, i) => (
                      <li key={i}>
                        {r.from_n}–{r.to_n} {unitLabel(r.unit)}: {fmtRate(r.annual_rate)}%/năm
                      </li>
                    ))}
                </ul>
              </li>
            ))}
            {!isPending && data.length === 0 && (
              <li className="p-3 text-sm text-slate-500">Chưa có bảng lãi nào</li>
            )}
          </ul>
        </>
      )}
    </section>
  );
}
