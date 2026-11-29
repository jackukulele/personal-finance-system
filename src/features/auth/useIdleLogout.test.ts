// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

const signOut = vi.fn().mockResolvedValue({ error: null });
vi.mock('../../lib/supabase', () => ({
  supabase: { auth: { signOut: () => signOut() } },
}));

import { useIdleLogout } from './useIdleLogout';

const MIN = 60 * 1000;

describe('useIdleLogout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    signOut.mockClear();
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

  test('keydown and visibilitychange also reset the timer', () => {
    renderHook(() => useIdleLogout());
    vi.advanceTimersByTime(29 * MIN);
    document.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(29 * MIN);
    document.dispatchEvent(new Event('visibilitychange'));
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
});
