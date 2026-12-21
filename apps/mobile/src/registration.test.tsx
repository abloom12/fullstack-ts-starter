import {
  act,
  fireEvent,
  renderRouter,
  screen,
} from 'expo-router/testing-library';
import { DeviceEventEmitter } from 'react-native';

const fetch = jest.spyOn(globalThis, 'fetch');
// Expo Router's testing library stubs native events. Restore the URL listener
// so the warm-link test can exercise the full redirect.
jest
  .spyOn(
    jest.requireMock<typeof import('expo-linking')>('expo-linking'),
    'addEventListener',
  )
  .mockImplementation((type, handler) =>
    DeviceEventEmitter.addListener(type, handler),
  );

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.example.com';
});

afterEach(() => {
  fetch.mockReset();
});
afterAll(() => {
  jest.restoreAllMocks();
});

test('a visitor can reach registration and correct invalid input', async () => {
  fetch.mockResolvedValue(
    Response.json({ result: { data: { message: 'Connected' } } }),
  );
  await renderRouter('./src/app');
  await fireEvent.press(
    await screen.findByRole('button', { name: /^Register$/i }),
  );
  expect(screen).toHavePathname('/register');
  await fireEvent.changeText(screen.getByLabelText('Email address'), 'alex');
  await fireEvent.press(
    screen.getByRole('button', { name: /^Create account$/i }),
  );
  expect(await screen.findByText('Enter a valid email address.')).toBeVisible();
  expect(screen.getByText('Enter your name.')).toBeVisible();
  expect(screen.getByText('Use at least 8 characters.')).toBeVisible();
  expect(screen.getByDisplayValue('alex')).toBeVisible();
});

test('registration can retry offline, prevents duplicate submissions and sends a native callback', async () => {
  const reply = Promise.withResolvers<Response>();
  fetch
    .mockRejectedValueOnce(new TypeError('Network request failed'))
    .mockImplementationOnce(() => reply.promise);
  await renderRouter('./src/app', { initialUrl: '/register' });
  await fireEvent.changeText(await screen.findByLabelText('Name'), ' Alex ');
  await fireEvent.changeText(
    screen.getByLabelText('Email address'),
    'alex@example.com',
  );
  await fireEvent.changeText(
    screen.getByLabelText('Password'),
    'valid-password',
  );
  const submit = () =>
    fireEvent.press(screen.getByRole('button', { name: /^Create account$/i }));
  await submit();
  expect(await screen.findByRole('alert')).toHaveTextContent(/connection/i);
  expect(screen.getByDisplayValue('alex@example.com')).toBeVisible();
  await submit();
  expect(
    screen.getByRole('button', { name: /^Creating account…$/i }),
  ).toBeDisabled();
  reply.resolve(
    Response.json({
      user: { name: 'Alex', email: 'alex@example.com', emailVerified: false },
      token: null,
    }),
  );
  expect(await screen.findByText('Check your inbox')).toBeVisible();
  const request = new Request(...fetch.mock.lastCall!);
  expect(request.url).toBe('https://api.example.com/api/auth/sign-up/email');
  expect(await request.json()).toEqual({
    name: 'Alex',
    email: 'alex@example.com',
    password: 'valid-password',
    callbackURL: 'acme://verify-email?verified=1',
  });
});

test('an open app handles the email verification redirect', async () => {
  await renderRouter('./src/app', { initialUrl: '/register' });
  await screen.findByLabelText('Name');
  await act(() => {
    DeviceEventEmitter.emit('url', { url: 'acme://verify-email?verified=1' });
  });
  expect(await screen.findByText('Email verified')).toBeVisible();
  expect(screen).toHavePathname('/verify-email');
});

test.each(['TOKEN_EXPIRED', 'INVALID_TOKEN'])(
  'a cold launch with %s lets the user request a fresh app link',
  async (error) => {
    fetch.mockResolvedValue(Response.json({ status: true }));
    await renderRouter('./src/app', {
      initialUrl: '/verify-email?verified=1&error=' + error,
    });
    expect(await screen.findByText(/invalid or expired/)).toBeVisible();
    await fireEvent.changeText(
      screen.getByLabelText('Email address'),
      'alex@example.com',
    );
    await fireEvent.press(
      screen.getByRole('button', { name: /^Resend email$/i }),
    );
    expect(await screen.findByText('Check your inbox')).toBeVisible();
    const request = new Request(...fetch.mock.lastCall!);
    expect(request.url).toBe(
      'https://api.example.com/api/auth/send-verification-email',
    );
    expect(await request.json()).toEqual({
      email: 'alex@example.com',
      callbackURL: 'acme://verify-email?verified=1',
    });
  },
);
