import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { matchesSearch } from '../../domain/search';
import { formatVnd } from '../../domain/money';
import { MaskedField } from '../../components/MaskedField';
import { ASSET_TYPE_LABEL, CLOSE_REASON_LABEL, searchRecord, type AssetRow } from './assetRows';
import { applyFilter, type AssetFilter, type AssetType } from './filters';
import { exportAssets } from './exportAssets';
import { AssetFilters, EMPTY_FILTERS, type FilterState } from './AssetFilters';
import { ValueCell, remainingText } from './ValueCell';
import { useAssets } from './useAssets';

const one = (v: string): string[] | undefined => (v ? [v] : undefined);

function toFilter(f: FilterState): AssetFilter {
  return {
    assetTypes: f.type ? [f.type as AssetType] : undefined,
    legalOwnerIds: one(f.legal),
    realOwnerIds: one(f.real),
    managerIds: one(f.manager),
    purposeIds: one(f.purpose),
    platformIds: one(f.platform),
    subAccountIds: one(f.sub),
    status: f.status,
  };
}

function Names({ row }: { row: AssetRow }) {
  const parts = [
    row.legalOwner && `Pháp lý: ${row.legalOwner}`,
    row.realOwner && `Thực tế: ${row.realOwner}`,
    row.manager && `QL: ${row.manager}`,
    row.purpose,
    row.institution,
    row.platform,
    row.subAccount,
  ].filter(Boolean);
  return parts.length ? <p className="text-sm text-slate-600">{parts.join(' · ')}</p> : null;
}

function AssetItem({ row }: { row: AssetRow }) {
  const closed = row.status === 'closed';
  const sensitive: [string, string | null][] = [
    ['Số TK', row.accountNo],
    ['Số HĐ', row.contractNo],
    ['Mã GD', row.platformTxnRef],
  ];
  return (
    <li className="flex flex-col gap-1 rounded border border-slate-200 p-3">
      <div className="flex items-start justify-between gap-2">
        <Link to={`/assets/${row.id}`} className="flex min-h-11 flex-col font-medium">
          <span>{row.code}</span>
          <span className="text-sm font-normal text-slate-500">
            {ASSET_TYPE_LABEL[row.assetType]}
            {row.fundCode ? ` · ${row.fundCode}` : ''}
            {row.product ? ` · ${row.product}` : ''}
          </span>
        </Link>
        <span
          className={`shrink-0 rounded px-2 py-0.5 text-xs ${
            row.statusLabel === 'Quá hạn chờ xử lý' ? 'bg-red-100 text-red-800' : 'bg-slate-100'
          }`}
        >
          {row.statusLabel}
        </span>
        {row.isTest && <span className="shrink-0 rounded bg-violet-100 px-2 py-0.5 text-xs text-violet-800">TEST</span>}
      </div>
      <Names row={row} />
      {closed ? (
        <p className="text-sm text-slate-600">
          {(row.closeReason && CLOSE_REASON_LABEL[row.closeReason]) ?? 'Đã đóng'} ·{' '}
          {row.closedOn ?? '—'}
        </p>
      ) : (
        <p className="text-sm text-slate-600">
          Còn lại {remainingText(row)}
          {row.maturityOn ? ` · đáo hạn ${row.maturityOn}` : ''}
        </p>
      )}
      <p className="text-sm">
        Giá trị: <ValueCell row={row} testId="row-value" />
      </p>
      {sensitive.some(([, v]) => v) && (
        <dl className="flex flex-wrap items-center gap-x-3 text-sm text-slate-600">
          {sensitive
            .filter(([, v]) => v)
            .map(([label, v]) => (
              <div key={label} className="flex items-center gap-1">
                <dt>{label}:</dt>
                <dd>
                  <MaskedField value={v} />
                </dd>
              </div>
            ))}
        </dl>
      )}
    </li>
  );
}

export function AssetsPage() {
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [query, setQuery] = useState('');
  const { rows, isPending, error, catalogs } = useAssets(filters.status !== 'open');

  const shown = useMemo(
    () =>
      applyFilter(rows ?? [], toFilter(filters))
        .filter((r) => (filters.test === 'all' ? true : filters.test === 'only' ? r.isTest : !r.isTest))
        .filter((r) => matchesSearch(searchRecord(r), query)),
    [rows, filters, query],
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Tài sản</h1>
        <button
          type="button"
          disabled={shown.length === 0}
          onClick={() => exportAssets(shown)}
          className="min-h-11 rounded border border-slate-300 px-3 disabled:opacity-50"
        >
          Xuất CSV
        </button>
      </div>
      <label className="flex flex-col gap-1 text-sm text-slate-700">
        Tìm kiếm
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Mã, tên, ghi chú…"
          className="min-h-11 w-full rounded border border-slate-300 p-2 text-base"
        />
      </label>
      <AssetFilters value={filters} onChange={setFilters} catalogs={catalogs} />
      {isPending && <p className="text-slate-500">Đang tải…</p>}
      {error && <p className="text-red-600">Không tải được danh sách: {error.message}</p>}
      {rows && (
        <>
          <p className="text-sm text-slate-500">
            {shown.length} khoản
            {shown.some((r) => r.valuation) && (
              <>
                {' · Tổng giá trị đang mở: '}
                <b className="text-slate-900">
                  {formatVnd(shown.reduce((s, r) => s + (r.valuation?.value ?? 0), 0))}
                </b>
              </>
            )}
            {filters.test === 'only' && ' (chỉ dữ liệu test)'}
          </p>
          {shown.length === 0 ? (
            <p className="text-slate-500">Không có tài sản nào khớp.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {shown.map((r) => (
                <AssetItem key={r.id} row={r} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
