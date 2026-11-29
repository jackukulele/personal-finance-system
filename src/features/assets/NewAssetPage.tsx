import { useState } from 'react';
import { SavingsForm } from './forms/SavingsForm';
import { CdForm } from './forms/CdForm';
import { MetalForm } from './forms/MetalForm';
import { FundBuyForm } from './forms/FundBuyForm';

const TYPES = [
  { key: 'savings', label: 'Tiết kiệm' },
  { key: 'cd', label: 'CCCD' },
  { key: 'metal', label: 'Vàng / Bạc' },
  { key: 'fund', label: 'Quỹ' },
] as const;
type Key = (typeof TYPES)[number]['key'];

export function NewAssetPage() {
  const [type, setType] = useState<Key>('savings');
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Thêm tài sản</h1>
      <div role="group" aria-label="Loại tài sản" className="grid grid-cols-4 gap-1">
        {TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={type === t.key}
            onClick={() => setType(t.key)}
            className={`min-h-11 rounded border px-1 text-sm ${
              type === t.key ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {type === 'savings' && <SavingsForm />}
      {type === 'cd' && <CdForm />}
      {type === 'metal' && <MetalForm />}
      {type === 'fund' && <FundBuyForm />}
    </section>
  );
}
