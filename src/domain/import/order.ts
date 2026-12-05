import type { ImportOp } from './types';

/** Thứ hạng trong cùng ngày: tạo/mua/giá → bán/đóng → gán cha. */
function rank(kind: string): number {
  if (kind === 'set_parent') return 2;
  if (kind === 'sell' || kind === 'fund_sell') return 1;
  return 0;
}

/** Theo ngày tăng dần; cùng ngày: mua trước bán, rồi theo thứ tự dòng trong file (ổn định). */
export function orderOps(ops: ImportOp[]): ImportOp[] {
  return ops
    .map((op, i) => ({ op, i }))
    .sort(
      (a, b) =>
        (a.op.date < b.op.date ? -1 : a.op.date > b.op.date ? 1 : 0) ||
        rank(a.op.kind) - rank(b.op.kind) ||
        a.op.line - b.op.line ||
        a.i - b.i,
    )
    .map((x) => x.op);
}
