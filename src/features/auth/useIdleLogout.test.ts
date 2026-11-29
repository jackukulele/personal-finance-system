// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

const signOut = vi.fn();
vi.mock('../../lib/supabase', () => ({
  supabase: { auth: { signOut: (...a: unknown[]) => signOut(...a) } },
}));

import { useIdleLogout } from './useIdleLogout';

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

  test('signOut error falls back to local signout and still calls onLoggedOut', async () => {
    signOut.mockResolvedValueOnce({ error: { message: 'offline' } });
    const onLoggedOut = vi.fn();
    renderHook(() => useIdleLogout(1000, onLoggedOut));
    await vi.advanceTimersByTimeAsync(1000);
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
    expect(onLoggedOut).toHaveBeenCalledTimes(1);
  });

  test('signOut rejection also falls back and calls onLoggedOut', async () => {
    signOut.mockRejectedValueOnce(new Error('network'));
    const onLoggedOut = vi.fn();
    renderHook(() => useIdleLogout(1000, onLoggedOut));
    await vi.advanceTimersByTimeAsync(1000);
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
    expect(onLoggedOut).toHaveBeenCalledTimes(1);
  });
});
