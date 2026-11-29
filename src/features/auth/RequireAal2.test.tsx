// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const getAal = vi.fn();
const listFactors = vi.fn();
const insert = vi.fn().mockResolvedValue({ error: null });
vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      mfa: { getAuthenticatorAssuranceLevel: () => getAal(), listFactors: () => listFactors() },
    },
    from: () => ({ insert: (row: unknown) => insert(row) }),
  },
}));

import { RequireAal2 } from './RequireAal2';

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
    sessionStorage.clear();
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

  test('renders children for aal2 and logs the login once', async () => {
    getAal.mockResolvedValue(aal('aal2'));
    const { unmount } = renderAt();
    expect(await screen.findByText('SECRET')).toBeTruthy();
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][0]).toEqual({ user_agent: navigator.userAgent });
    unmount();
    renderAt();
    expect(await screen.findByText('SECRET')).toBeTruthy();
    expect(insert).toHaveBeenCalledTimes(1);
  });
});
