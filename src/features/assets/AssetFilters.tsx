import { ASSET_TYPE_LABEL } from './assetRows';
import type { AssetType } from './filters';

export type FilterState = {
  type: AssetType | '';
  legal: string;
  real: string;
  manager: string;
  purpose: string;
  platform: string;
  sub: string;
  status: 'open' | 'closed' | 'all';
  /** Dữ liệu test: ẩn (mặc định), chỉ test, hoặc tất cả. */
  test: 'hide' | 'only' | 'all';
};

export const EMPTY_FILTERS: FilterState = {
  type: '',
  legal: '',
  real: '',
  manager: '',
  purpose: '',
  platform: '',
  sub: '',
  status: 'open',
  test: 'hide',
};

type Option = { id: string; name: string };

function Select(p: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  allLabel?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm text-slate-700">
      {p.label}
      <select
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
        className="min-h-11 w-full rounded border border-slate-300 bg-white p-2 text-base"
      >
        {p.allLabel !== undefined && <option value="">{p.allLabel}</option>}
        {p.options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}

const TYPE_OPTIONS: Option[] = (Object.keys(ASSET_TYPE_LABEL) as AssetType[]).map((k) => ({
  id: k,
  name: ASSET_TYPE_LABEL[k],
}));
const STATUS_OPTIONS: Option[] = [
  { id: 'open', name: 'Đang mở' },
  { id: 'closed', name: 'Đã đóng' },
  { id: 'all', name: 'Tất cả' },
];
const TEST_OPTIONS: Option[] = [
  { id: 'hide', name: 'Ẩn dữ liệu test' },
  { id: 'only', name: 'Chỉ dữ liệu test' },
  { id: 'all', name: 'Cả thật và test' },
];

export function AssetFilters(p: {
  value: FilterState;
  onChange: (v: FilterState) => void;
  catalogs: { person: Option[]; purpose: Option[]; platform: Option[]; subAccounts: Option[] };
}) {
  const { value: v, catalogs: c } = p;
  const set = (patch: Partial<FilterState>) => p.onChange({ ...v, ...patch });
  return (
    <details className="rounded border border-slate-200 p-2">
      <summary className="min-h-11 cursor-pointer py-2">Bộ lọc</summary>
      <div className="grid grid-cols-1 gap-2 pb-2 sm:grid-cols-2">
        <Select
          label="Trạng thái"
          value={v.status}
          onChange={(s) => set({ status: s as FilterState['status'] })}
          options={STATUS_OPTIONS}
        />
        <Select
          label="Loại tài sản"
          value={v.type}
          onChange={(s) => set({ type: s as FilterState['type'] })}
          options={TYPE_OPTIONS}
          allLabel="Tất cả"
        />
        <Select label="Chủ sở hữu pháp lý" value={v.legal} onChange={(s) => set({ legal: s })} options={c.person} allLabel="Tất cả" />
        <Select label="Chủ sở hữu thực" value={v.real} onChange={(s) => set({ real: s })} options={c.person} allLabel="Tất cả" />
        <Select label="Người quản lý" value={v.manager} onChange={(s) => set({ manager: s })} options={c.person} allLabel="Tất cả" />
        <Select label="Mục đích" value={v.purpose} onChange={(s) => set({ purpose: s })} options={c.purpose} allLabel="Tất cả" />
        <Select label="Nơi mua / nền tảng" value={v.platform} onChange={(s) => set({ platform: s })} options={c.platform} allLabel="Tất cả" />
        <Select label="Tiểu khoản quỹ" value={v.sub} onChange={(s) => set({ sub: s })} options={c.subAccounts} allLabel="Tất cả" />
        <Select
          label="Dữ liệu test"
          value={v.test}
          onChange={(s) => set({ test: s as FilterState['test'] })}
          options={TEST_OPTIONS}
        />
      </div>
    </details>
  );
}
