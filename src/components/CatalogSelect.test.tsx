// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const insert = vi.fn();
const items = [
  { id: 'p1', name: 'Nguyễn Văn An' },
  { id: 'p2', name: 'Trần Thị Bình' },
];
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (t: string) => ({
      select: () => ({
        eq: () => ({ order: () => Promise.resolve({ data: items, error: null }) }),
      }),
      insert: (row: unknown) => ({
        select: () => ({ single: () => insert(t, row) }),
      }),
    }),
  },
}));

import { CatalogSelect } from './CatalogSelect';

function setup(onChange = vi.fn(), allowCreate = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <CatalogSelect kind="person" label="Chủ sở hữu" value={null} onChange={onChange} allowCreate={allowCreate} />
    </QueryClientProvider>,
  );
  return onChange;
}

beforeEach(() => insert.mockReset());
afterEach(cleanup);

describe('CatalogSelect', () => {
  test('selects an existing item (diacritics-insensitive search)', async () => {
    const onChange = setup();
    const input = screen.getByLabelText('Chủ sở hữu');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'binh' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Trần Thị Bình' }));
    expect(onChange).toHaveBeenCalledWith('p2');
    expect(insert).not.toHaveBeenCalled();
  });

  test('creates a new item when typed name does not exist', async () => {
    insert.mockResolvedValue({ data: { id: 'new1', name: 'Lê Văn Cường' }, error: null });
    const onChange = setup();
    const input = screen.getByLabelText('Chủ sở hữu');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Lê Văn Cường' } });
    fireEvent.click(await screen.findByRole('button', { name: /Tạo mới "Lê Văn Cường"/ }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('new1'));
    expect(insert).toHaveBeenCalledWith('catalog_items', { kind: 'person', name: 'Lê Văn Cường' });
  });

  test('no create option when allowCreate is false', async () => {
    setup(vi.fn(), false);
    const input = screen.getByLabelText('Chủ sở hữu');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Ai đó' } });
    await screen.findByText('Không có kết quả');
    expect(screen.queryByRole('button', { name: /Tạo mới/ })).toBeNull();
  });

  test('two fast Enter presses insert once', async () => {
    let release: (v: unknown) => void = () => {};
    insert.mockReturnValue(new Promise((r) => (release = r)));
    const onChange = setup();
    const input = screen.getByLabelText('Chủ sở hữu');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Lê Văn Cường' } });
    await screen.findByRole('button', { name: /Tạo mới/ });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(insert).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(insert).toHaveBeenCalledTimes(1);
    release({ data: { id: 'n', name: 'Lê Văn Cường' }, error: null });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('n'));
  });
});
