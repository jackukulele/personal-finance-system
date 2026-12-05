// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const getAal = vi.fn();
const listFactors = vi.fn();
const enroll = vi.fn();
const unenroll = vi.fn();
const challengeAndVerify = vi.fn();
const insert = vi.fn();
vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: () => getAal(),
        listFactors: () => listFactors(),
        enroll: (a: unknown) => enroll(a),
        unenroll: (a: unknown) => unenroll(a),
        challengeAndVerify: (a: unknown) => challengeAndVerify(a),
      },
    },
    from: (t: string) => ({ insert: (row: unknown) => insert(t, row) }),
  },
}));

import { MfaVerifyPage } from './MfaVerifyPage';
import { MfaEnrollPage } from './MfaEnrollPage';
import { ACTIVITY_KEY } from './activity';

const verified = { id: 'f1', factor_type: 'totp', status: 'verified' };
const factors = (...all: object[]) => ({ data: { all }, error: null });

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<div>HOME</div>} />
        <Route path="/login" element={<div>LOGIN</div>} />
        <Route path="/mfa" element={<MfaVerifyPage />} />
        <Route path="/mfa/enroll" element={<MfaEnrollPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function submitCode(code: string) {
  fireEvent.change(screen.getByLabelText(/Mã xác thực/), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
}

beforeEach(() => {
  for (const m of [getAal, listFactors, enroll, unenroll, challengeAndVerify, insert]) m.mockReset();
  unenroll.mockResolvedValue({ error: null });
  insert.mockResolvedValue({ error: null });
  challengeAndVerify.mockResolvedValue({ error: null });
  localStorage.clear();
});
afterEach(cleanup);

describe('MfaVerifyPage', () => {
  test('inserts exactly one login_events row after successful verify, none on mount', async () => {
    listFactors.mockResolvedValue(factors(verified));
    renderAt('/mfa');
    expect(insert).not.toHaveBeenCalled();
    submitCode('123456');
    expect(await screen.findByText('HOME')).toBeTruthy();
    expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith('login_events', { user_agent: navigator.userAgent });
    expect(Number(localStorage.getItem(ACTIVITY_KEY))).toBeGreaterThan(Date.now() - 5000);
  });

  test('wrong code does not insert', async () => {
    listFactors.mockResolvedValue(factors(verified));
    challengeAndVerify.mockResolvedValue({ error: { message: 'bad' } });
    renderAt('/mfa');
    submitCode('000000');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(insert).not.toHaveBeenCalled();
    expect(localStorage.getItem(ACTIVITY_KEY)).toBeNull();
  });
});

describe('MfaEnrollPage', () => {
  const enrollOk = {
    data: { id: 'new1', totp: { qr_code: 'data:image/svg+xml;utf8,<svg/>', secret: 'S' } },
    error: null,
  };

  test('redirects aal2 user with verified factor to /', async () => {
    getAal.mockResolvedValue({ data: { currentLevel: 'aal2' }, error: null });
    listFactors.mockResolvedValue(factors(verified));
    renderAt('/mfa/enroll');
    expect(await screen.findByText('HOME')).toBeTruthy();
    expect(enroll).not.toHaveBeenCalled();
  });

  test('redirects aal1 user with verified factor to /mfa', async () => {
    getAal.mockResolvedValue({ data: { currentLevel: 'aal1' }, error: null });
    listFactors.mockResolvedValue(factors(verified));
    renderAt('/mfa/enroll');
    expect(await screen.findByText('Xác thực 2 lớp')).toBeTruthy();
    expect(enroll).not.toHaveBeenCalled();
  });

  test('redirects to /login without a session', async () => {
    getAal.mockResolvedValue({ data: null, error: { message: 'missing' } });
    renderAt('/mfa/enroll');
    expect(await screen.findByText('LOGIN')).toBeTruthy();
    expect(enroll).not.toHaveBeenCalled();
  });

  test('enrolls when no verified factor, and logs the login after verify', async () => {
    getAal.mockResolvedValue({ data: { currentLevel: 'aal1' }, error: null });
    listFactors.mockResolvedValue(factors({ id: 'old', factor_type: 'totp', status: 'unverified' }));
    enroll.mockResolvedValue(enrollOk);
    renderAt('/mfa/enroll');
    await screen.findByAltText(/QR/);
    expect(unenroll).toHaveBeenCalledWith({ factorId: 'old' });
    expect(insert).not.toHaveBeenCalled();
    submitCode('654321');
    expect(await screen.findByText('HOME')).toBeTruthy();
    expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: 'new1', code: '654321' });
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
  });
});
