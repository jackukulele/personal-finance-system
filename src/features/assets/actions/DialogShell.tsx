import type { ReactNode } from 'react';
import { ErrorText, SubmitButton, secondaryBtnCls } from '../forms/fields';

export function DialogShell({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92vh] w-full max-w-md overflow-auto rounded-t-lg bg-white p-4 sm:rounded-lg"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" aria-label="Đóng" onClick={onClose} className="min-h-11 min-w-11 rounded border border-slate-300">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function DialogForm(p: {
  onSubmit: () => void;
  onClose: () => void;
  submitLabel: string;
  disabled: boolean;
  pending: boolean;
  error: string | null;
  children: ReactNode;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!p.disabled) p.onSubmit();
      }}
      className="flex flex-col gap-3"
    >
      {p.children}
      <ErrorText error={p.error} />
      <div className="flex gap-2">
        <SubmitButton label={p.submitLabel} disabled={p.disabled} pending={p.pending} />
        <button type="button" onClick={p.onClose} className={secondaryBtnCls}>
          Huỷ
        </button>
      </div>
    </form>
  );
}
