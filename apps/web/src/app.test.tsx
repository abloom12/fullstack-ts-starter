// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { App } from './app';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('a visitor sees the API reply after loading', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({ result: { data: { message: 'Hello from the server' } } }),
  );
  render(<App />);
  expect(screen.getByRole('status').textContent).toMatch(/connecting/i);
  expect(await screen.findByText('Hello from the server')).toBeDefined();
});

test('a visitor can retry after the server becomes available', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        Response.json({
          result: { data: { message: 'Connected to the API' } },
        }),
      ),
  );
  render(<App />);
  expect((await screen.findByRole('alert')).textContent).toMatch(
    /could not connect/i,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Connected to the API')).toBeDefined();
});
