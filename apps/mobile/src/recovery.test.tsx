import {
  act,
  fireEvent,
  renderRouter,
  screen,
} from 'expo-router/testing-library';
import { DeviceEventEmitter } from 'react-native';

jest
  .spyOn(
    jest.requireMock<typeof import('expo-linking')>('expo-linking'),
    'addEventListener',
  )
  .mockImplementation((type, handler) =>
    DeviceEventEmitter.addListener(type, handler),
  );

const fetch = jest.spyOn(globalThis, 'fetch');

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.example.com';
  fetch.mockImplementation(async () =>
    Response.json({ result: { data: { message: 'Connected' } } }),
  );
});

afterEach(() => fetch.mockReset());
afterAll(() => {
  jest.restoreAllMocks();
});

async function press(name: RegExp) {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

test('a signed-out visitor can request a native reset link without revealing registration', async () => {
  await renderRouter('./src/app');
  await press(/^Forgot password\?$/i);
  await press(/^Send reset link$/i);
  expect(await screen.findByText('Enter a valid email address.')).toBeVisible();
  await fireEvent.changeText(
    screen.getByLabelText('Email address'),
    'lee@example.com',
  );
  fetch.mockRejectedValueOnce(new TypeError('Network request failed'));
  await press(/^Send reset link$/i);
  expect(await screen.findByRole('alert')).toHaveTextContent(/try again/i);
  fetch.mockResolvedValueOnce(Response.json({ status: true }));
  await press(/^Send reset link$/i);
  expect(await screen.findByText(/If an account exists/)).toBeVisible();
  const request = new Request(...fetch.mock.lastCall!);
  expect(request.url).toBe(
    'https://api.example.com/api/auth/request-password-reset',
  );
  expect(await request.json()).toEqual({
    email: 'lee@example.com',
    redirectTo: 'acme://reset-password',
  });
});

test('an open app can validate a new password, retry and return to sign in', async () => {
  await renderRouter('./src/app', { initialUrl: '/forgot-password' });
  await screen.findByLabelText('Email address');
  await act(() => {
    DeviceEventEmitter.emit('url', {
      url: 'acme://reset-password?token=secret',
    });
  });
  const password = await screen.findByLabelText('New password');
  await fireEvent.changeText(password, 'short');
  await press(/^Save new password$/i);
  expect(await screen.findByText('Use at least 8 characters.')).toBeVisible();
  await fireEvent.changeText(password, 'replacement-password');
  fetch.mockRejectedValueOnce(new TypeError('Network request failed'));
  await press(/^Save new password$/i);
  expect(await screen.findByRole('alert')).toHaveTextContent(/try again/i);
  fetch.mockResolvedValueOnce(Response.json({ status: true }));
  await press(/^Save new password$/i);
  expect(await screen.findByText('Password changed')).toBeVisible();
  const request = new Request(...fetch.mock.lastCall!);
  expect(request.url).toBe('https://api.example.com/api/auth/reset-password');
  expect(await request.json()).toEqual({
    token: 'secret',
    newPassword: 'replacement-password',
  });
  await press(/^Sign in$/i);
  expect(await screen.findByLabelText('Password')).toBeVisible();
});

test.each(['error=INVALID_TOKEN', 'token=used'])(
  'a stale link at launch offers a fresh request (%s)',
  async (query) => {
    await renderRouter('./src/app', { initialUrl: '/reset-password?' + query });
    if (query === 'token=used') {
      await fireEvent.changeText(
        await screen.findByLabelText('New password'),
        'replacement-password',
      );
      fetch.mockResolvedValueOnce(
        Response.json(
          { code: 'INVALID_TOKEN', message: 'Invalid token' },
          { status: 400 },
        ),
      );
      await press(/^Save new password$/i);
    }
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /invalid or expired/i,
    );
    await press(/^Request another link$/i);
    expect(await screen.findByLabelText('Email address')).toBeVisible();
  },
);
