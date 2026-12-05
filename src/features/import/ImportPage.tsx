import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { translateError } from '../../lib/api';
import { orderOps, parseImport, type CatalogIndex, type ImportType } from '../../domain/csvImport';
import { useCatalog, useCreateCatalogItem, type CatalogKind } from '../catalogs/useCatalog';
import { useSubAccounts } from '../funds/useSubAccounts';
import { primaryBtnCls, secondaryBtnCls, inputCls } from '../assets/forms/fields';
import { executeOp } from './runOp';
import { DISCARD_WARNING, progressText, summarizeProgress } from './progress';

const TYPES: { value: ImportType; label: string }[] = [
  { value: 'savings', label: 'Tiết kiệm' },
  { value: 'cd', label: 'Chứng chỉ tiền gửi' },
  { value: 'metal', label: 'Vàng / bạc' },
  { value: 'fund_ops', label: 'Giao dịch quỹ (mua/bán)' },
  { value: 'prices', label: 'Giá lịch sử' },
];

const KIND_LABEL: Record<string, string> = {
  person: 'Người', purpose: 'Mục đích', platform: 'Nền tảng', institution: 'Tổ chức',
};

function useRateTableNames() {
  return useQuery({
    queryKey: ['rate_tables', 'names'],
    queryFn: async (): Promise<{ id: string; name: string }[]> => {
      const { data, error } = await supabase.from('rate_tables').select('id, name').order('name');
      if (error) throw new Error(translateError(error.message));
      return (data ?? []) as { id: string; name: string }[];
    },
  });
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result ?? ''));
    fr.onerror = () => reject(new Error('Không đọc được tệp'));
    fr.readAsText(file, 'utf-8');
  });
}

export function ImportPage() {
  const qc = useQueryClient();
  const person = useCatalog('person');
  const purpose = useCatalog('purpose');
  const platform = useCatalog('platform');
  const institution = useCatalog('institution');
  const rateTable = useRateTableNames();
  const subAccount = useSubAccounts();
  const creators: Record<CatalogKind, ReturnType<typeof useCreateCatalogItem>> = {
    person: useCreateCatalogItem('person'),
    purpose: useCreateCatalogItem('purpose'),
    platform: useCreateCatalogItem('platform'),
    institution: useCreateCatalogItem('institution'),
  };

  const [type, setType] = useState<ImportType>('savings');
  const [csv, setCsv] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const ids = useRef(new Map<string, string>());
  const busy = useRef(false);

  const ready = [person, purpose, platform, institution, rateTable, subAccount].every((q) => q.data);
  const catalogs: CatalogIndex | null = ready
    ? {
        person: person.data!, purpose: purpose.data!, platform: platform.data!, institution: institution.data!,
        rateTable: rateTable.data!, subAccount: subAccount.data!,
      }
    : null;

  const preview = useMemo(() => {
    if (csv === null || !catalogs) return null;
    const r = parseImport(type, csv, catalogs);
    return { ...r, ordered: orderOps(r.ops) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [csv, type, ready, person.data, purpose.data, platform.data, institution.data, rateTable.data, subAccount.data]);

  /** Đổi tệp/loại khi đã nhập dở sẽ làm nhập trùng: hỏi xác nhận. */
  function confirmDiscard(): boolean {
    return done === 0 || window.confirm(DISCARD_WARNING);
  }

  function reset(nextCsv: string | null) {
    setCsv(nextCsv);
    setDone(0);
    setMessage(null);
    ids.current = new Map();
  }

  async function createMissing() {
    if (!preview || creating) return;
    setCreating(true);
    setMessage(null);
    try {
      for (const u of preview.unknownNames) await creators[u.kind as CatalogKind].mutateAsync(u.name);
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Không tạo được mục danh mục' });
    } finally {
      setCreating(false);
    }
  }

  async function run() {
    if (!preview || busy.current) return;
    if (preview.errors.length > 0 || preview.unknownNames.length > 0) return;
    busy.current = true;
    setRunning(true);
    setMessage(null);
    const list = preview.ordered;
    let i = done;
    try {
      for (; i < list.length; i++) {
        await executeOp(list[i], ids.current);
        setDone(i + 1);
      }
      setMessage({ ok: true, text: `Đã nhập xong ${list.length} thao tác` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const p = progressText(summarizeProgress(list, i));
      setMessage({ ok: false, text: `${p}. Lỗi ở dòng ${list[i].line}: ${msg}` });
    } finally {
      busy.current = false;
      setRunning(false);
      await qc.invalidateQueries({ queryKey: ['positions'] });
      await qc.invalidateQueries({ queryKey: ['manual_prices'] });
    }
  }

  const total = preview?.ordered.length ?? 0;
  const blocked = !preview || preview.errors.length > 0 || preview.unknownNames.length > 0 || total === 0;

  return (
    <section className="flex flex-col gap-3">
      <h1 className="text-xl font-semibold">Import CSV lịch sử</h1>
      <div className="rounded bg-slate-50 p-2 text-sm text-slate-700">
        <p>Ngày dạng DD/MM/YYYY hoặc YYYY-MM-DD; số tiền dạng 100.000.000; lãi suất %/năm dạng 6,5.</p>
        <p>Chuỗi tái tục: nhập mỗi kỳ thành một dòng riêng, dòng sau trỏ về dòng trước bằng parent_import_key.</p>
        <p>Tiết kiệm &quot;trả lãi trước (sổ con)&quot; được nhập như tiết kiệm thường, không gắn nguồn sổ con.</p>
        <p>Hệ thống không tự hoàn tác: nếu dừng giữa chừng, các dòng đã nhập vẫn được giữ.</p>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Loại dữ liệu</span>
        <select
          className={inputCls}
          value={type}
          disabled={running}
          onChange={(e) => {
            if (!confirmDiscard()) return;
            setType(e.target.value as ImportType);
            reset(null);
          }}
        >
          {TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </label>
      <a className="text-sm underline" href={`/templates/${type}.csv`} download>
        Tải tệp mẫu ({type}.csv)
      </a>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Tệp CSV</span>
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={running}
          className={inputCls}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && !confirmDiscard()) {
              e.target.value = '';
              return;
            }
            if (f) void readFile(f).then(reset, (err: Error) => setMessage({ ok: false, text: err.message }));
          }}
        />
      </label>

      {csv !== null && !preview && <p className="text-slate-500">Đang tải danh mục…</p>}
      {preview && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">
            Xem trước: {total} thao tác, {preview.errors.length} lỗi
          </p>
          {preview.errors.length > 0 && (
            <ul className="list-disc pl-5 text-sm text-red-600">
              {preview.errors.map((e, i) => (
                <li key={i}>Dòng {e.line}: {e.message}</li>
              ))}
            </ul>
          )}
          {preview.unknownNames.length > 0 && (
            <div className="rounded border border-amber-300 p-2 text-sm">
              <p className="font-medium">Danh mục chưa có:</p>
              <ul className="list-disc pl-5">
                {preview.unknownNames.map((u) => (
                  <li key={u.kind + u.name}>{KIND_LABEL[u.kind] ?? u.kind}: {u.name}</li>
                ))}
              </ul>
              <button type="button" className={`${secondaryBtnCls} mt-2`} disabled={creating} onClick={() => void createMissing()}>
                Tạo các mục còn thiếu
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {done === 0 && (
              <button type="button" className={primaryBtnCls} disabled={blocked || running} onClick={() => void run()}>
                Bắt đầu nhập
              </button>
            )}
            {done > 0 && done < total && (
              <button type="button" className={primaryBtnCls} disabled={blocked || running} onClick={() => void run()}>
                Tiếp tục từ dòng {preview.ordered[done].line}
              </button>
            )}
          </div>
          {(running || done > 0) && (
            <p className="text-sm text-slate-600">Tiến độ: {progressText(summarizeProgress(preview.ordered, done))}</p>
          )}
        </div>
      )}
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-green-700' : 'text-red-600'}>
          {message.text}
        </p>
      )}
    </section>
  );
}
