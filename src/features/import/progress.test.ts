import { describe, expect, test } from 'vitest';
import { progressText, summarizeProgress } from './progress';

const op = (line: number, date: string, kind: string) => ({ line, date, kind, payload: null });
const ORDERED = [
  op(2, '2016-03-15', 'create_savings'),
  op(3, '2017-03-15', 'create_savings'),
  op(2, '2017-03-15', 'sell'),
  op(5, '2018-01-01', 'create_savings'),
];

describe('summarizeProgress', () => {
  test('reports count, date reached, half-done and pending rows', () => {
    const p = summarizeProgress(ORDERED, 2);
    expect(p).toEqual({ done: 2, total: 4, reachedDate: '2017-03-15', halfDone: [2], pending: [5] });
    expect(progressText(p)).toBe(
      'Đã nhập 2/4 thao tác, tới hết ngày 2017-03-15; dòng đang dở (đã tạo, còn bước sau): 2; dòng chưa nhập: 5',
    );
  });
  test('nothing done and everything done', () => {
    expect(progressText(summarizeProgress(ORDERED, 0))).toContain('Chưa nhập thao tác nào (0/4)');
    const all = summarizeProgress(ORDERED, 4);
    expect(all.halfDone).toEqual([]);
    expect(all.pending).toEqual([]);
  });
});
