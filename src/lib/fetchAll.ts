import { translateError } from './api';

export const PAGE_SIZE = 1000;

type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

/**
 * Đọc toàn bộ bảng qua `.range(from, to)` (PostgREST cắt 1000 dòng/lần) cho tới khi gặp trang ngắn.
 * Truy vấn phải có order() ổn định (có cột duy nhất) để các trang không chồng/sót dòng.
 */
export async function fetchAll<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(translateError(error.message));
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) return out;
  }
}
