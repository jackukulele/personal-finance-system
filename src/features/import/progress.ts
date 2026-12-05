import type { ImportOp } from '../../domain/csvImport';

export type Progress = {
  done: number;
  total: number;
  /** Ngày của thao tác đã nhập cuối cùng (thao tác chạy theo thứ tự ngày). */
  reachedDate: string | null;
  /** Dòng đã nhập một phần (có thao tác đã chạy và thao tác còn lại). */
  halfDone: number[];
  /** Dòng chưa có thao tác nào được nhập. */
  pending: number[];
};

const asc = (a: number, b: number) => a - b;

export function summarizeProgress(ordered: ImportOp[], done: number): Progress {
  const doneLines = new Set(ordered.slice(0, done).map((o) => o.line));
  const todoLines = new Set(ordered.slice(done).map((o) => o.line));
  return {
    done,
    total: ordered.length,
    reachedDate: done > 0 ? ordered[done - 1].date : null,
    halfDone: [...todoLines].filter((l) => doneLines.has(l)).sort(asc),
    pending: [...todoLines].filter((l) => !doneLines.has(l)).sort(asc),
  };
}

const list = (lines: number[], max = 20) =>
  lines.slice(0, max).join(', ') + (lines.length > max ? `, … (+${lines.length - max})` : '');

export function progressText(p: Progress): string {
  const head =
    p.done === 0
      ? `Chưa nhập thao tác nào (0/${p.total})`
      : `Đã nhập ${p.done}/${p.total} thao tác, tới hết ngày ${p.reachedDate}`;
  const parts = [head];
  if (p.halfDone.length > 0) parts.push(`dòng đang dở (đã tạo, còn bước sau): ${list(p.halfDone)}`);
  if (p.pending.length > 0) parts.push(`dòng chưa nhập: ${list(p.pending)}`);
  return parts.join('; ');
}

export const DISCARD_WARNING =
  'Đã có dữ liệu được nhập từ tệp hiện tại. Chọn tệp mới sẽ bỏ theo dõi tiến độ; nếu tệp mới chứa các dòng đã nhập, chúng sẽ bị nhập trùng (không tự hoàn tác). Tiếp tục?';
