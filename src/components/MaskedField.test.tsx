// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MaskedField } from './MaskedField';

afterEach(cleanup);

describe('MaskedField', () => {
  test('shows ****7890 then full value after click, hides again on second click', () => {
    render(<MaskedField value="1234567890" />);
    const btn = screen.getByRole('button');
    expect(btn.textContent).toBe('****7890');
    fireEvent.click(btn);
    expect(btn.textContent).toBe('1234567890');
    fireEvent.click(btn);
    expect(btn.textContent).toBe('****7890');
  });
  test('short values never leak through the mask', () => {
    render(<MaskedField value="123" />);
    expect(screen.getByRole('button').textContent).toBe('****');
  });
  test('empty value renders a dash and no button', () => {
    render(<MaskedField value={null} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('—')).toBeTruthy();
  });
});
