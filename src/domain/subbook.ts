/**
 * Chia giá trị sổ phụ cho các sổ nguồn theo tỷ lệ phần góp.
 * Làm tròn xuống từng phần; phần dư cộng lần lượt (từng đơn vị) cho phần có phần lẻ lớn nhất,
 * hoà thì ưu tiên phần đứng trước. Tổng kết quả luôn bằng `value`.
 */
export function allocateSubbook(
  value: number,
  contributions: { sourceId: string; amount: number }[],
): { sourceId: string; value: number }[] {
  const total = contributions.reduce((a, c) => a + c.amount, 0);
  if (contributions.length === 0 || total <= 0) {
    throw new Error('Sổ phụ không có phần góp');
  }
  const parts = contributions.map((c, index) => {
    const exact = (value * c.amount) / total;
    const floor = Math.floor(exact);
    return { index, sourceId: c.sourceId, value: floor, frac: exact - floor };
  });
  let leftover = value - parts.reduce((a, p) => a + p.value, 0);
  const order = [...parts].sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (let i = 0; leftover > 0; i = (i + 1) % order.length, leftover--) {
    order[i].value += 1;
  }
  return parts.map((p) => ({ sourceId: p.sourceId, value: p.value }));
}
