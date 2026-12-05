export type AssetType = 'savings' | 'cd' | 'metal' | 'fund_lot';

export type AssetFilter = {
  assetTypes?: AssetType[];
  legalOwnerIds?: string[];
  realOwnerIds?: string[];
  managerIds?: string[];
  purposeIds?: string[];
  platformIds?: string[];
  subAccountIds?: string[];
  status?: 'open' | 'closed' | 'all';
};

type Filterable = {
  assetType: string;
  status: string;
  legalOwnerId: string | null;
  realOwnerId: string | null;
  managerId: string | null;
  purposeId: string | null;
  platformId: string | null;
  subAccountId: string | null;
};

const inList = (list: readonly string[] | undefined, v: string | null) =>
  !list || list.length === 0 || (v !== null && list.includes(v));

/** AND giữa các chiều; mảng rỗng/undefined = không giới hạn; status mặc định 'all'. */
export function applyFilter<T extends Filterable>(rows: T[], f: AssetFilter): T[] {
  const status = f.status ?? 'all';
  return rows.filter(
    (r) =>
      (status === 'all' || r.status === status) &&
      inList(f.assetTypes, r.assetType) &&
      inList(f.legalOwnerIds, r.legalOwnerId) &&
      inList(f.realOwnerIds, r.realOwnerId) &&
      inList(f.managerIds, r.managerId) &&
      inList(f.purposeIds, r.purposeId) &&
      inList(f.platformIds, r.platformId) &&
      inList(f.subAccountIds, r.subAccountId),
  );
}
