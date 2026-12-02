import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { recordActivity } from './activity';
import { recordLogin } from './loginEvent';

export function MfaVerifyPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data: list, error: listErr } = await supabase.auth.mfa.listFactors();
    const factor = (list?.all ?? []).find((f) => f.factor_type === 'totp' && f.status === 'verified');
    if (listErr || !factor) {
      setBusy(false);
      setError('Không tìm thấy thiết bị xác thực');
      return;
    }
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: factor.id,
      code: code.trim(),
    });
    if (error) {
      setBusy(false);
      setError('Mã không đúng, vui lòng thử lại');
      return;
    }
    recordActivity(); // đăng nhập mới là một thao tác: RequireAal2 không coi phiên là hết hạn
    await recordLogin();
    setBusy(false);
    navigate('/', { replace: true });
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-4">
      <h1 className="text-xl font-semibold">Xác thực 2 lớp</h1>
      <p className="text-sm text-slate-600">Nhập mã 6 số từ ứng dụng xác thực.</p>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <input
          aria-label="Mã xác thực"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="rounded border border-slate-300 p-2 text-base tracking-widest"
        />
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="rounded bg-slate-900 p-2 text-white disabled:opacity-50"
        >
          Xác nhận
        </button>
      </form>
    </main>
  );
}
