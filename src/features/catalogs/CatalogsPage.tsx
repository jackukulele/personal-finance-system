import { useState, type FormEvent } from 'react';
import {
  CATALOG_LABELS,
  useCatalog,
  useCreateCatalogItem,
  useDeleteCatalogItem,
  useSetCatalogTest,
  type CatalogKind,
} from './useCatalog';

const KINDS: CatalogKind[] = ['person', 'purpose', 'platform', 'institution'];

function CatalogSection({ kind }: { kind: CatalogKind }) {
  const { data = [], isPending, error } = useCatalog(kind);
  const create = useCreateCatalogItem(kind);
  const remove = useDeleteCatalogItem(kind);
  const setTest = useSetCatalogTest(kind);
  const [name, setName] = useState('');
  const label = CATALOG_LABELS[kind];

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    try {
      await create.mutateAsync(n);
      setName('');
    } catch {
      /* hiển thị qua create.error */
    }
  }

  const err = error ?? create.error ?? remove.error ?? setTest.error;

  return (
    <section aria-label={label} className="mt-6">
      <h2 className="text-lg font-semibold">{label}</h2>
      {isPending && <p className="mt-2 text-slate-500">Đang tải…</p>}
      <ul className="mt-2 divide-y divide-slate-200 rounded border border-slate-200">
        {data.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-2 p-3">
            <span className="break-words">
              {i.name}
              {i.is_test && <span className="ml-2 rounded bg-violet-100 px-1 text-xs text-violet-800">TEST</span>}
            </span>
            <span className="flex shrink-0 gap-2">
            <button
              type="button"
              disabled={setTest.isPending}
              onClick={() => setTest.mutate({ id: i.id, isTest: !i.is_test })}
              className="min-h-11 rounded border border-slate-300 px-2 text-sm disabled:opacity-50"
            >
              {i.is_test ? 'Bỏ test' : 'Đánh dấu test'}
            </button>
            <button
              type="button"
              aria-label={`Xoá ${i.name}`}
              onClick={() => {
                if (window.confirm(`Xoá "${i.name}"?`)) remove.mutate(i.id);
              }}
              className="min-h-11 min-w-11 rounded border border-slate-300 text-red-600"
            >
              Xoá
            </button>
            </span>
          </li>
        ))}
        {!isPending && data.length === 0 && (
          <li className="p-3 text-sm text-slate-500">Chưa có mục nào</li>
        )}
      </ul>
      <form onSubmit={onSubmit} className="mt-2 flex gap-2">
        <input
          aria-label={`Tên ${label.toLowerCase()} mới`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-h-11 flex-1 rounded border border-slate-300 p-2 text-base"
        />
        <button
          type="submit"
          disabled={create.isPending || !name.trim()}
          className="min-h-11 rounded bg-slate-900 px-4 text-white disabled:opacity-50"
        >
          Thêm
        </button>
      </form>
      {err && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {err.message}
        </p>
      )}
    </section>
  );
}

export function CatalogsPage() {
  return (
    <section>
      <h1 className="text-xl font-semibold">Danh mục</h1>
      <p className="mt-1 text-sm text-slate-500">
        Mục đánh dấu TEST: mọi tài sản dùng mục đó là dữ liệu test, mặc định bị ẩn khỏi danh sách, file CSV và
        tab giá trị hiện tại trên Google Sheet.
      </p>
      {KINDS.map((k) => (
        <CatalogSection key={k} kind={k} />
      ))}
    </section>
  );
}
