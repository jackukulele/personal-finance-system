import { useState } from 'react';

/** Trường nhạy cảm: `****` + 4 ký tự cuối, bấm để hiện/ẩn. Giá trị ≤ 4 ký tự chỉ hiện `****`. */
export function MaskedField({ value }: { value: string | null | undefined }) {
  const [shown, setShown] = useState(false);
  if (value === null || value === undefined || value === '') return <span>—</span>;
  const masked = '****' + (value.length > 4 ? value.slice(-4) : '');
  return (
    <button
      type="button"
      aria-pressed={shown}
      title={shown ? 'Bấm để ẩn' : 'Bấm để hiện'}
      onClick={() => setShown((s) => !s)}
      className="inline-flex min-h-11 items-center break-all font-mono"
    >
      {shown ? value : masked}
    </button>
  );
}
