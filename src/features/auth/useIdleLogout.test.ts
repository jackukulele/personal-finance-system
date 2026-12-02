// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

const signOut = vi.fn();
vi.mock('../../lib/supabase', () => ({
  supabase: { auth: { signOut: (...a: unknown[]) => signOut(...a) } },
}));

import { useIdleLogout } from './useIdleLogout';
import { ACTIVITY_KEY } from './activity';

const MIN = 60 * 1000;

function setVisibility(v: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useIdleLogout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    signOut.mockReset();
    signOut.mockResolvedValue({ error: null });
    setVisibility('visible');
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  test('signs out after 30 minutes idle', () => {
    renderHook(() => useIdleLogout());
    vi.advanceTimersByTime(29 * MIN);
    expect(signOut).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1 * MIN);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('activity resets idle timer', () => {
    renderHook(() => useIdleLogout());
    vi.advanceTimersByTime(29 * MIN);
    document.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(29 * MIN);
    expect(signOut).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1 * MIN);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('keydown resets the timer', () => {
    renderHook(() => useIdleLogout());
    vi.advanceTimersByTime(29 * MIN);
    document.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(29 * MIN);
    document.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(29 * MIN);
    expect(signOut).not.toHaveBeenCalled();
  });

  test('honours a custom timeout and stops after unmount', () => {
    const { unmount } = renderHook(() => useIdleLogout(1000));
    unmount();
    vi.advanceTimersByTime(5000);
    expect(signOut).not.toHaveBeenCalled();
    renderHook(() => useIdleLogout(1000));
    vi.advanceTimersByTime(1000);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('returning visible after >30 min wall-clock (timers frozen) signs out', () => {
    renderHook(() => useIdleLogout());
    setVisibility('hidden');
    vi.setSystemTime(Date.now() + 31 * MIN); // sleep: timers did not fire
    expect(signOut).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('returning visible within 30 min keeps the session', () => {
    renderHook(() => useIdleLogout());
    setVisibility('hidden');
    vi.setSystemTime(Date.now() + 20 * MIN);
    setVisibility('visible');
    expect(signOut).not.toHaveBeenCalled();
    document.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(29 * MIN);
    expect(signOut).not.toHaveBeenCalled();
  });

  test('activity after expiry does not rescue the session', () => {
    renderHook(() => useIdleLogout());
    vi.setSystemTime(Date.now() + 31 * MIN);
    document.dispatchEvent(new Event('pointerdown'));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('idle signOut is local-only and still calls onLoggedOut when it errors', async () => {
    signOut.mockResolvedValueOnce({ error: { message: 'offline' } });
    const onLoggedOut = vi.fn();
    renderHook(() => useIdleLogout(1000, onLoggedOut));
    await vi.advanceTimersByTimeAsync(1000);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(onLoggedOut).toHaveBeenCalledTimes(1);
  });

  test('signOut rejection still calls onLoggedOut', async () => {
    signOut.mockRejectedValueOnce(new Error('network'));
    const onLoggedOut = vi.fn();
    renderHook(() => useIdleLogout(1000, onLoggedOut));
    await vi.advanceTimersByTimeAsync(1000);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(onLoggedOut).toHaveBeenCalledTimes(1);
  });

  test('persists last activity to localStorage, throttled', () => {
    renderHook(() => useIdleLogout());
    expect(localStorage.getItem(ACTIVITY_KEY)).toBeNull(); // mounting is not activity
    const t0 = Date.now();
    document.dispatchEvent(new Event('pointerdown'));
    expect(localStorage.getItem(ACTIVITY_KEY)).toBe(String(t0));
    vi.advanceTimersByTime(5000);
    document.dispatchEvent(new Event('keydown'));
    expect(localStorage.getItem(ACTIVITY_KEY)).toBe(String(t0));
    vi.advanceTimersByTime(10_000);
    document.dispatchEvent(new Event('keydown'));
    expect(localStorage.getItem(ACTIVITY_KEY)).toBe(String(t0 + 15_000));
  });

  test('mount resumes from the stored timestamp instead of restarting the clock', () => {
    localStorage.setItem(ACTIVITY_KEY, String(Date.now() - 25 * MIN));
    renderHook(() => useIdleLogout());
    vi.advanceTimersByTime(5 * MIN - 1);
    expect(signOut).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  test('activity recorded by another tab keeps this tab signed in', () => {
    renderHook(() => useIdleLogout());
    vi.advanceTimersByTime(20 * MIN);
    localStorage.setItem(ACTIVITY_KEY, String(Date.now())); // other tab
    vi.advanceTimersByTime(10 * MIN);
    expect(signOut).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20 * MIN);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('storage that throws does not break the hook', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    renderHook(() => useIdleLogout());
    expect(() => document.dispatchEvent(new Event('pointerdown'))).not.toThrow();
    spy.mockRestore();
  });
});
