import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { CatalogSelect } from '../../../components/CatalogSelect';
import { metalSchema } from '../schemas';
import {
  BaseFields, ErrorText, Field, Issues, MoneyInput, QtyInput, SubmitButton, TextInput,
  baseJson, baseSchemaInput, emptyBase, inputCls, tryQty, tryVnd, useSubmitGuard,
} from './fields';

const UNITS = [
  { value: 'chi', label: 'Chỉ' },
  { value: 'luong', label: 'Lượng' },
  { value: 'gram', label: 'Gram' },
  { value: 'kg', label: 'Kg' },
] as const;

export function MetalForm() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const guard = useSubmitGuard();
  const [base, setBase] = useState(emptyBase());
  const [metal, setMetal] = useState<'gold' | 'silver'>('gold');
  const [product, setProduct] = useState('');
  const [guarantorId, setGuarantorId] = useState<string | null>(null);
  const [unit, setUnit] = useState<(typeof UNITS)[number]['value']>('chi');
  const [quantity, setQuantity] = useState('');
  const [total, setTotal] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [priceKey, setPriceKey] = useState('');

  const parsed = metalSchema.safeParse({
    ...baseSchemaInput(base),
    metal,
    product: product.trim() || null,
    guarantorId,
    unit,
    quantity: tryQty(quantity),
    total: tryVnd(total),
    unitPrice: tryVnd(unitPrice),
    priceKey,
  });
  const issues = parsed.success ? [] : [...new Set(parsed.error.issues.map((i) => i.message))];
  if (unitPrice.trim() !== '' && tryVnd(unitPrice) === undefined) issues.push('Đơn giá không hợp lệ');

  async function submit() {
    if (!parsed.success) return;
    const v = parsed.data;
    await guard.run(async () => {
      const id = await api.createMetal({
        base: { ...baseJson(base), quantity: v.quantity, total: v.total },
        detail: {
          metal: v.metal,
          product: v.product ?? null,
          guarantor_id: v.guarantorId ?? null,
          unit: v.unit,
          unit_price: v.unitPrice ?? null,
          price_key: v.priceKey.trim(),
        },
      });
      await qc.invalidateQueries({ queryKey: ['positions'] });
      nav(`/assets/${id}`);
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-3"
    >
      <Field label="Kim loại">
        {(id) => (
          <select id={id} value={metal} onChange={(e) => setMetal(e.target.value as 'gold' | 'silver')} className={inputCls}>
            <option value="gold">Vàng</option>
            <option value="silver">Bạc</option>
          </select>
        )}
      </Field>
      <TextInput label="Sản phẩm" value={product} onChange={setProduct} />
      <CatalogSelect kind="institution" label="Nơi bảo chứng" allowCreate value={guarantorId} onChange={setGuarantorId} />
      <Field label="Đơn vị">
        {(id) => (
          <select id={id} value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)} className={inputCls}>
            {UNITS.map((u) => (
              <option key={u.value} value={u.value}>
                {u.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <QtyInput label="Số lượng" value={quantity} onChange={setQuantity} />
      <MoneyInput label="Tổng tiền mua" value={total} onChange={setTotal} />
      <MoneyInput label="Đơn giá (tuỳ chọn)" value={unitPrice} onChange={setUnitPrice} />
      <TextInput label="Mã giá" value={priceKey} onChange={setPriceKey} placeholder="vd SJC_GOLD" />
      <BaseFields value={base} onChange={setBase} />
      <Issues issues={issues} />
      <ErrorText error={guard.error} />
      <SubmitButton label="Lưu vàng / bạc" disabled={issues.length > 0} pending={guard.pending} />
    </form>
  );
}
