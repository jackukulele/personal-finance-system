/**
 * Chia giá trị sổ phụ cho các sổ nguồn theo tỷ lệ phần góp.
 * Làm tròn xuống từng phần; phần dư cộng lần lượt (từng đơn vị) cho phần có phần lẻ lớn nhất,
 * hoà thì ưu tiên phần đứng trước. Tổng kết quả luôn bằng `value`.
 */
export function allocateSubbook(
  value: number,
  contributions: { sourceId: string; amount: number }[],
): { sourceId: string; value: number }[] {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Giá trị sổ phụ phải là số nguyên');
  if (contributions.some((c) => !Number.isSafeInteger(c.amount) || c.amount < 0)) {
    throw new Error('Phần góp phải là số nguyên');
  }
  const total = contributions.reduce((a, c) => a + BigInt(c.amount), 0n);
  if (contributions.length === 0 || total <= 0n) {
    throw new Error('Sổ phụ không có phần góp');
  }
  const v = BigInt(value);
  const parts = contributions.map((c, index) => {
    const num = v * BigInt(c.amount);
    return { index, sourceId: c.sourceId, value: num / total, rem: num % total };
  });
  let leftover = v - parts.reduce((a, p) => a + p.value, 0n);
  if (leftover < 0n) throw new Error('Phân bổ sổ phụ không hợp lệ');
  const order = [...parts].sort((a, b) =>
    a.rem === b.rem ? a.index - b.index : a.rem > b.rem ? -1 : 1,
  );
  for (let i = 0; leftover > 0n; i = (i + 1) % order.length, leftover--) {
    order[i].value += 1n;
  }
  return parts.map((p) => ({ sourceId: p.sourceId, value: Number(p.value) }));
}
