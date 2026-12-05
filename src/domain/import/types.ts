export type ImportType = 'savings' | 'cd' | 'metal' | 'fund_ops' | 'prices';
export type ImportOp = { line: number; date: string; kind: string; payload: unknown };
export type ImportError = { line: number; message: string };
export type UnknownName = { kind: string; name: string };
export type Named = { id: string; name: string };
export type CatalogIndex = {
  person: Named[];
  purpose: Named[];
  platform: Named[];
  institution: Named[];
  rateTable: Named[];
  subAccount: Named[];
};
export type ParseResult = { ops: ImportOp[]; errors: ImportError[]; unknownNames: UnknownName[] };
