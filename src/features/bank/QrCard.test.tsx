// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const toCanvas = vi.fn();
vi.mock('qrcode', () => ({
  default: { toCanvas: (...a: unknown[]) => toCanvas(...a) },
  toCanvas: (...a: unknown[]) => toCanvas(...a),
}));

import { QrCard } from './QrCard';

const account = { nickname: 'Mẹ', bank_bin: '970436', account_no: '0011004123456', holder_name: 'NGUYEN VAN A' };
const writeText = vi.fn();

beforeEach(() => {
  toCanvas.mockReset();
  toCanvas.mockResolvedValue(undefined);
  writeText.mockReset();
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});
afterEach(cleanup);

describe('QrCard', () => {
  test('renders a canvas whose payload contains the account number', async () => {
    render(<QrCard account={account} />);
    await waitFor(() => expect(toCanvas).toHaveBeenCalled());
    const [canvas, payload] = toCanvas.mock.calls[0];
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    expect(payload).toContain('0011004123456');
    expect(payload).toContain('970436');
  });

  test('amount and message are embedded in the payload', async () => {
    render(<QrCard account={account} />);
    await waitFor(() => expect(toCanvas).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Số tiền (không bắt buộc)'), { target: { value: '150.000' } });
    fireEvent.change(screen.getByLabelText('Nội dung (không bắt buộc)'), { target: { value: 'tra tien' } });
    await waitFor(() => {
      const last = toCanvas.mock.calls.at(-1)![1] as string;
      expect(last).toContain('150000');
      expect(last).toContain('tra tien');
    });
  });

  test('copy button writes account number to clipboard', async () => {
    render(<QrCard account={account} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sao chép số TK' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('0011004123456'));
  });

  test('invalid amount clears and hides the canvas (no stale QR) and keeps the error visible', async () => {
    render(<QrCard account={account} />);
    await waitFor(() => expect(toCanvas).toHaveBeenCalled());
    const canvas = screen.getByLabelText('Mã QR') as HTMLCanvasElement;
    canvas.width = 256; // as if a QR had been drawn
    canvas.height = 256;
    const calls = toCanvas.mock.calls.length;
    fireEvent.change(screen.getByLabelText('Số tiền (không bắt buộc)'), { target: { value: 'abc' } });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(canvas.hidden).toBe(true);
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    expect(toCanvas.mock.calls.length).toBe(calls);
    expect((screen.getByRole('button', { name: 'Lưu ảnh QR' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Số tiền (không bắt buộc)'), { target: { value: '150.000' } });
    await waitFor(() => expect(canvas.hidden).toBe(false));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('clipboard failure shows an error but does not disable saving the QR', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    render(<QrCard account={account} />);
    await waitFor(() => expect(toCanvas).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Sao chép số TK' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Không sao chép được');
    expect((screen.getByRole('button', { name: 'Lưu ảnh QR' }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByLabelText('Mã QR') as HTMLCanvasElement).hidden).toBe(false);
  });

  test('copied-label timer is cleared on unmount', async () => {
    vi.useFakeTimers();
    try {
      const spy = vi.spyOn(globalThis, 'clearTimeout');
      const { unmount } = render(<QrCard account={account} />);
      fireEvent.click(screen.getByRole('button', { name: 'Sao chép số TK' }));
      await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Đã sao chép' })).toBeTruthy());
      spy.mockClear();
      unmount();
      expect(spy).toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
