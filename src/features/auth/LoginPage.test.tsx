// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const signInWithPassword = vi.fn();
vi.mock('../../lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: (a: unknown) => signInWithPassword(a) } },
}));

import { LoginPage } from './LoginPage';
import { ACTIVITY_KEY } from './activity';

function renderLogin() {
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/" element={<div>HOME</div>} />
        <Route path="/login" element={<LoginPage />} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.test' } });
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'x' } });
  fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
}

beforeEach(() => {
  signInWithPassword.mockReset();
  localStorage.clear();
});
afterEach(cleanup);

describe('LoginPage', () => {
  test('successful login records activity so the idle check does not kick the user out', async () => {
    signInWithPassword.mockResolvedValue({ error: null });
    renderLogin();
    expect(await screen.findByText('HOME')).toBeTruthy();
    expect(Number(localStorage.getItem(ACTIVITY_KEY))).toBeGreaterThan(Date.now() - 5000);
  });

  test('failed login records nothing', async () => {
    signInWithPassword.mockResolvedValue({ error: { message: 'bad' } });
    renderLogin();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(localStorage.getItem(ACTIVITY_KEY)).toBeNull();
  });
});
