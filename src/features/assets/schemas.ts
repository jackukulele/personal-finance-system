import { z } from 'zod';

const ymd = z.string({ error: 'Cần nhập ngày' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');
const optId = z.string().nullable().optional();
const optText = z.string().nullable().optional();

const decimals = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d === n;
const wholeVnd = (msg: string) => z.number({ error: msg }).int('Số tiền phải là số nguyên (VND)');

const baseShape = {
  openedOn: ymd,
  legalOwnerId: optId,
  realOwnerId: optId,
  managerId: optId,
  purposeId: optId,
  platformId: optId,
  platformTxnRef: optText,
  note: optText,
};

export const savingsSchema = z
  .object({
    ...baseShape,
    principal: wholeVnd('Cần nhập tiền gốc').positive('Tiền gốc phải lớn hơn 0'),
    termMonths: z.number({ error: 'Cần nhập kỳ hạn (tháng)' }).int('Kỳ hạn phải là số nguyên').positive('Kỳ hạn phải lớn hơn 0'),
    maturityOn: ymd,
    annualRate: z.number({ error: 'Cần nhập lãi suất' }).min(0, 'Lãi suất không được âm'),
    interestMode: z.enum(['postpaid', 'prepaid_spent', 'prepaid_subbook'], { error: 'Cần chọn hình thức trả lãi' }),
    prepaidInterest: wholeVnd('Lãi trả trước phải là số nguyên').optional(),
    accountNo: optText,
    bankId: optId,
    hasPaperBook: z.boolean().optional(),
    sources: z
      .array(z.object({ sourceId: z.string(), amount: wholeVnd('Số tiền góp phải là số nguyên').positive('Số tiền góp phải lớn hơn 0') }))
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (v.maturityOn <= v.openedOn) {
      ctx.addIssue({ code: 'custom', path: ['maturityOn'], message: 'Ngày đáo hạn phải sau ngày gửi' });
    }
    if (v.interestMode === 'postpaid') {
      if (v.prepaidInterest !== undefined) {
        ctx.addIssue({ code: 'custom', path: ['prepaidInterest'], message: 'Trả lãi cuối kỳ thì không có lãi trả trước' });
      }
    } else if (v.prepaidInterest === undefined || v.prepaidInterest <= 0) {
      ctx.addIssue({ code: 'custom', path: ['prepaidInterest'], message: 'Trả lãi trước cần nhập lãi trả trước lớn hơn 0' });
    }
    if (v.sources && v.sources.length > 0) {
      const total = v.sources.reduce((s, x) => s + x.amount, 0);
      if (total !== v.principal) {
        ctx.addIssue({ code: 'custom', path: ['sources'], message: 'Tổng các phần góp từ sổ con phải bằng tiền gốc' });
      }
    }
  });

export const cdSchema = z
  .object({
    ...baseShape,
    principal: wholeVnd('Cần nhập tiền gốc').positive('Tiền gốc phải lớn hơn 0'),
    contractNo: optText,
    issuerId: optId,
    maturityOn: ymd,
    rateTableId: z.string({ error: 'Cần chọn bảng lãi' }).min(1, 'Cần chọn bảng lãi'),
    expectedAtMaturity: wholeVnd('Số tiền kỳ vọng phải là số nguyên').nonnegative().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.maturityOn <= v.openedOn) {
      ctx.addIssue({ code: 'custom', path: ['maturityOn'], message: 'Ngày đáo hạn phải sau ngày mua' });
    }
  });

export const metalSchema = z.object({
  ...baseShape,
  metal: z.enum(['gold', 'silver'], { error: 'Cần chọn vàng hoặc bạc' }),
  product: optText,
  guarantorId: optId,
  unit: z.enum(['chi', 'luong', 'gram', 'kg'], { error: 'Cần chọn đơn vị' }),
  quantity: z
    .number({ error: 'Cần nhập số lượng' })
    .positive('Số lượng phải lớn hơn 0')
    .refine((n) => decimals(n, 6), 'Số lượng tối đa 6 chữ số thập phân'),
  total: wholeVnd('Cần nhập tổng tiền').positive('Tổng tiền phải lớn hơn 0'),
  unitPrice: wholeVnd('Đơn giá phải là số nguyên').positive('Đơn giá phải lớn hơn 0').optional(),
  priceKey: z.string({ error: 'Cần nhập mã giá' }).trim().min(1, 'Cần nhập mã giá'),
});

export const fundBuySchema = z.object({
  subAccountId: z.string({ error: 'Cần chọn tiểu khoản' }).min(1, 'Cần chọn tiểu khoản'),
  openedOn: ymd,
  fundCode: z.string({ error: 'Cần nhập mã quỹ' }).trim().min(1, 'Cần nhập mã quỹ'),
  units: z
    .number({ error: 'Cần nhập số đơn vị' })
    .positive('Số đơn vị phải lớn hơn 0')
    .refine((n) => decimals(n, 6), 'Số đơn vị tối đa 6 chữ số thập phân'),
  unitPrice: z
    .number({ error: 'Cần nhập giá CCQ' })
    .positive('Giá CCQ phải lớn hơn 0')
    .refine((n) => decimals(n, 4), 'Giá CCQ tối đa 4 chữ số thập phân'),
  total: wholeVnd('Cần nhập tổng tiền').positive('Tổng tiền phải lớn hơn 0'),
  platformTxnRef: optText,
  issuerId: optId,
});

/** Tách: các phần phải cộng đúng bằng số còn lại (so khớp tới 6 chữ số thập phân). */
export function splitSchema(remaining: number) {
  const scaled = (n: number) => Math.round(n * 1e6);
  return z
    .object({
      parts: z
        .array(
          z.object({
            quantity: z.number({ error: 'Cần nhập số lượng' }).positive('Số lượng phải lớn hơn 0'),
            legalOwnerId: optId,
            realOwnerId: optId,
            managerId: optId,
            purposeId: optId,
            note: optText,
          }),
        )
        .min(1, 'Cần ít nhất một phần'),
    })
    .superRefine((v, ctx) => {
      const sum = v.parts.reduce((s, p) => s + scaled(p.quantity), 0);
      if (sum !== scaled(remaining)) {
        ctx.addIssue({ code: 'custom', path: ['parts'], message: 'Tổng các phần phải bằng số còn lại' });
      }
    });
}
