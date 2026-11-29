/** Đơn vị vàng/bạc. 1 lượng = 10 chỉ = 37,5 g; 1 kg = 1000 g. */
export type MetalUnit = 'chi' | 'luong' | 'gram' | 'kg';

const GRAMS_PER_UNIT: Record<MetalUnit, number> = {
  chi: 3.75,
  luong: 37.5,
  gram: 1,
  kg: 1000,
};

/** Quy đổi số lượng giữa hai đơn vị (đi qua gram). Ném lỗi nếu qty âm hoặc không hữu hạn. */
export function convertQty(qty: number, from: MetalUnit, to: MetalUnit): number {
  if (!Number.isFinite(qty) || qty < 0) {
    throw new Error('quantity must be a non-negative finite number');
  }
  return (qty * GRAMS_PER_UNIT[from]) / GRAMS_PER_UNIT[to];
}
