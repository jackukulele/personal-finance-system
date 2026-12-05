import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { recordActivity } from './activity';
import { recordLogin } from './loginEvent';

export function MfaEnrollPage() {
  const navigate = useNavigate();
  const [redirect, setRedirect] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // StrictMode chạy effect hai lần; chỉ đăng ký một factor
    started.current = true;
    void (async () => {
      const { data: aal, error: aalErr } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalErr || !aal || !aal.currentLevel) {
        setRedirect('/login');
        return;
      }
      const { data: list } = await supabase.auth.mfa.listFactors();
      const all = list?.all ?? [];
      // Đã có factor đã xác minh: không cho thêm TOTP thứ hai.
      if (all.some((f) => f.factor_type === 'totp' && f.status === 'verified')) {
        setRedirect(aal.currentLevel === 'aal2' ? '/' : '/mfa');
        return;
      }
      // Dọn factor TOTP chưa xác minh còn sót để enroll không bị trùng tên.
      for (const f of all) {
        if (f.factor_type === 'totp' && f.status === 'unverified') {
          await supabase.auth.mfa.unenroll({ factorId: f.id });
        }
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
      if (error || !data) {
        setError('Không tạo được mã QR: ' + (error?.message ?? ''));
        return;
      }
      setFactorId(data.id);
      setQr(data.totp.qr_code);
      setSecret(data.totp.secret);
    })();
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    if (error) {
      setBusy(false);
      const code = (error as { code?: string }).code;
      if (code === 'mfa_verification_failed' || code === 'invalid_credentials') {
        setError('Mã không đúng. Kiểm tra giờ trên điện thoại đang tự động, và dùng mã mới nhất.');
      } else if (code === 'mfa_factor_not_found') {
        setError('Mã QR này đã cũ (trang được mở ở nơi khác). Tải lại trang và quét mã QR mới.');
      } else {
        setError(`Không xác nhận được (${code ?? 'lỗi'}): ${error.message}`);
      }
      return;
    }
    recordActivity(); // đăng nhập mới là một thao tác: RequireAal2 không coi phiên là hết hạn
    await recordLogin();
    setBusy(false);
    navigate('/', { replace: true });
  }

  if (redirect) return <Navigate to={redirect} replace />;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-4">
      <h1 className="text-xl font-semibold">Thiết lập xác thực 2 lớp</h1>
      <p className="text-sm text-slate-600">
        Quét mã QR bằng ứng dụng xác thực (Google Authenticator, Authy…) rồi nhập mã 6 số.
      </p>
      {qr ? (
        <img src={qr} alt="Mã QR xác thực 2 lớp" className="mx-auto h-48 w-48" />
      ) : (
        !error && <p className="text-slate-500">Đang tạo mã QR…</p>
      )}
      {secret && (
        <p className="break-all text-center text-xs text-slate-500">
          Hoặc nhập khoá thủ công: {secret}
        </p>
      )}
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Mã xác thực
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="rounded border border-slate-300 p-2 text-base tracking-widest"
          />
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={busy || !factorId}
          className="rounded bg-slate-900 p-2 text-white disabled:opacity-50"
        >
          Xác nhận
        </button>
      </form>
    </main>
  );
}
