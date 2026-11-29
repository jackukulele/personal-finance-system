import { useId, useRef, useState } from 'react';
import {
  CATALOG_LABELS,
  useCatalog,
  useCreateCatalogItem,
  type CatalogKind,
} from '../features/catalogs/useCatalog';

type Props = {
  kind: CatalogKind;
  value: string | null;
  onChange: (id: string | null) => void;
  allowCreate?: boolean;
  label?: string;
};

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();

export function CatalogSelect({ kind, value, onChange, allowCreate = false, label }: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const { data: items = [], isPending, error: loadError } = useCatalog(kind);
  const create = useCreateCatalogItem(kind);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const creating = useRef(false);
  const name = label ?? CATALOG_LABELS[kind];

  const selected = items.find((i) => i.id === value) ?? null;
  const shown = open ? text : (selected?.name ?? '');
  const q = fold(text);
  const matches = items.filter((i) => fold(i.name).includes(q));
  const typed = text.trim();
  const canCreate = allowCreate && typed !== '' && !items.some((i) => fold(i.name) === fold(typed));
  const total = matches.length + (canCreate ? 1 : 0);

  function pick(itemId: string | null) {
    onChange(itemId);
    setOpen(false);
    setText('');
  }

  async function createNew() {
    if (creating.current || create.isPending) return;
    creating.current = true;
    try {
      const item = await create.mutateAsync(typed);
      pick(item.id);
    } catch {
      /* lỗi hiển thị qua create.error */
    } finally {
      creating.current = false;
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, Math.max(total - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      if (active < matches.length) pick(matches[active].id);
      else if (canCreate) void createNew();
    } else if (e.key === 'Escape') {
      setOpen(false);
      setText('');
    }
  }

  const err = create.error ?? loadError;

  return (
    <div className="relative flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-slate-700">
        {name}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          value={shown}
          placeholder={isPending ? 'Đang tải…' : 'Chọn hoặc gõ để tìm'}
          onFocus={() => {
            setOpen(true);
            setText('');
          }}
          onChange={(e) => {
            setOpen(true);
            setText(e.target.value);
            setActive(0);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          className="min-h-11 flex-1 rounded border border-slate-300 p-2 text-base"
        />
        {value && (
          <button
            type="button"
            aria-label={`Bỏ chọn ${name}`}
            onClick={() => pick(null)}
            className="min-h-11 min-w-11 rounded border border-slate-300"
          >
            ×
          </button>
        )}
      </div>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={name}
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-auto rounded border border-slate-300 bg-white shadow"
        >
          {matches.map((i, idx) => (
            <li
              key={i.id}
              role="option"
              aria-selected={i.id === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(i.id)}
              className={`min-h-11 cursor-pointer p-3 ${idx === active ? 'bg-slate-100' : ''}`}
            >
              {i.name}
            </li>
          ))}
          {matches.length === 0 && !canCreate && (
            <li className="p-3 text-sm text-slate-500">Không có kết quả</li>
          )}
          {canCreate && (
            <li role="presentation">
              <button
                type="button"
                disabled={create.isPending}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void createNew()}
                className={`min-h-11 w-full p-3 text-left font-medium text-slate-900 disabled:opacity-50 ${
                  active === matches.length ? 'bg-slate-100' : ''
                }`}
              >
                Tạo mới "{typed}"
              </button>
            </li>
          )}
        </ul>
      )}
      {err && (
        <p role="alert" className="text-sm text-red-600">
          {err.message}
        </p>
      )}
    </div>
  );
}
