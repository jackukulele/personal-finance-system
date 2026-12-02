// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const getAal = vi.fn();
const listFactors = vi.fn();
const insert = vi.fn().mockResolvedValue({ error: null });
const signOut = vi.fn().mockResolvedValue({ error: null });
vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      signOut: (...a: unknown[]) => signOut(...a),
      mfa: { getAuthenticatorAssuranceLevel: () => getAal(), listFactors: () => listFactors() },
    },
    from: () => ({ insert: (row: unknown) => insert(row) }),
  },
}));

import { RequireAal2 } from './RequireAal2';
import { ACTIVITY_KEY } from './activity';

const MIN = 60 * 1000;

function renderAt() {
  return render(
    <MemoryRouter initialEntries={['/secret']}>
      <Routes>
        <Route path="/login" element={<div>LOGIN</div>} />
        <Route path="/mfa" element={<div>MFA</div>} />
        <Route path="/mfa/enroll" element={<div>ENROLL</div>} />
        <Route
          path="/secret"
          element={
            <RequireAal2>
              <div>SECRET</div>
            </RequireAal2>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

const aal = (currentLevel: string | null) => ({
  data: currentLevel ? { currentLevel, nextLevel: 'aal2' } : null,
  error: currentLevel ? null : { message: 'Auth session missing!' },
});
const factors = (...f: { factor_type: string; status: string }[]) => ({
  data: { all: f, totp: f.filter((x) => x.factor_type === 'totp' && x.status === 'verified') },
  error: null,
});

describe('RequireAal2', () => {
  beforeEach(() => {
    getAal.mockReset();
    listFactors.mockReset();
    insert.mockClear();
    signOut.mockClear();
    localStorage.clear();
    localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
  });
  afterEach(cleanup);

  test('redirects to /login without a session', async () => {
    getAal.mockResolvedValue(aal(null));
    renderAt();
    expect(await screen.findByText('LOGIN')).toBeTruthy();
  });

  test('redirects aal1 session with factor to /mfa', async () => {
    getAal.mockResolvedValue(aal('aal1'));
    listFactors.mockResolvedValue(factors({ factor_type: 'totp', status: 'verified' }));
    renderAt();
    expect(await screen.findByText('MFA')).toBeTruthy();
  });

  test('redirects aal1 session without verified factor to /mfa/enroll', async () => {
    getAal.mockResolvedValue(aal('aal1'));
    listFactors.mockResolvedValue(factors({ factor_type: 'totp', status: 'unverified' }));
    renderAt();
    expect(await screen.findByText('ENROLL')).toBeTruthy();
  });

  test('renders children for aal2 without writing a login event (also on remount)', async () => {
    getAal.mockResolvedValue(aal('aal2'));
    const { unmount } = renderAt();
    expect(await screen.findByText('SECRET')).toBeTruthy();
    unmount();
    renderAt();
    expect(await screen.findByText('SECRET')).toBeTruthy();
    expect(insert).not.toHaveBeenCalled();
  });

  test('aal2 session but last activity older than 30 min: local signOut and /login (app reopened later)', async () => {
    getAal.mockResolvedValue(aal('aal2'));
    localStorage.setItem(ACTIVITY_KEY, String(Date.now() - 31 * MIN));
    renderAt();
    expect(await screen.findByText('LOGIN')).toBeTruthy();
    expect(screen.queryByText('SECRET')).toBeNull();
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  test('session with no recorded activity is treated as expired', async () => {
    getAal.mockResolvedValue(aal('aal2'));
    localStorage.removeItem(ACTIVITY_KEY);
    renderAt();
    expect(await screen.findByText('LOGIN')).toBeTruthy();
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  test('recent activity (within 30 min) renders children without signOut', async () => {
    getAal.mockResolvedValue(aal('aal2'));
    localStorage.setItem(ACTIVITY_KEY, String(Date.now() - 29 * MIN));
    renderAt();
    expect(await screen.findByText('SECRET')).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
  });
});
