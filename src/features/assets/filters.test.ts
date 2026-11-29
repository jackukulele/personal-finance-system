import { describe, expect, test } from 'vitest';
import { applyFilter } from './filters';

const rows = [
  { id: 1, assetType: 'savings', status: 'open', legalOwnerId: 'a', realOwnerId: 'b', managerId: 'm', purposeId: 'p', platformId: 'x', subAccountId: null },
  { id: 2, assetType: 'metal', status: 'closed', legalOwnerId: 'c', realOwnerId: 'b', managerId: null, purposeId: 'p', platformId: null, subAccountId: null },
  { id: 3, assetType: 'fund_lot', status: 'open', legalOwnerId: 'a', realOwnerId: 'a', managerId: 'm', purposeId: null, platformId: 'x', subAccountId: 's1' },
];
const ids = (f: Parameters<typeof applyFilter>[1]) => applyFilter(rows, f).map((r) => r.id);

describe('applyFilter', () => {
  test('empty filter and status all keep everything', () => {
    expect(ids({})).toEqual([1, 2, 3]);
    expect(ids({ status: 'all' })).toEqual([1, 2, 3]);
  });
  test('status', () => {
    expect(ids({ status: 'open' })).toEqual([1, 3]);
    expect(ids({ status: 'closed' })).toEqual([2]);
  });
  test('each dimension; empty array means no restriction; combined with AND', () => {
    expect(ids({ assetTypes: ['metal', 'fund_lot'] })).toEqual([2, 3]);
    expect(ids({ legalOwnerIds: ['a'] })).toEqual([1, 3]);
    expect(ids({ realOwnerIds: ['b'] })).toEqual([1, 2]);
    expect(ids({ managerIds: ['m'] })).toEqual([1, 3]);
    expect(ids({ purposeIds: ['p'] })).toEqual([1, 2]);
    expect(ids({ platformIds: ['x'] })).toEqual([1, 3]);
    expect(ids({ subAccountIds: ['s1'] })).toEqual([3]);
    expect(ids({ legalOwnerIds: [] })).toEqual([1, 2, 3]);
    expect(ids({ legalOwnerIds: ['a'], realOwnerIds: ['b'], status: 'open' })).toEqual([1]);
  });
});
