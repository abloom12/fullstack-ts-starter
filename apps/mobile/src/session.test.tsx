import {
  act,
  fireEvent,
  renderRouter,
  screen,
  waitFor,
} from 'expo-router/testing-library';
import { AppState } from 'react-native';

const fetch = jest.spyOn(globalThis, 'fetch');
const user = { id: '1', email: 'alex@example.com', name: 'Alex' };
const cookie = 'better-auth.session_token=signed-token';

const mockBrowser = jest.fn();
jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: (...args: unknown[]) => mockBrowser(...args),
}));

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => {
  return {
    getItemAsync: async (key: string) => mockStore.get(key) ?? null,
    setItemAsync: async (key: string, value: string) =>
      mockStore.set(key, value),
  };
});

beforeEach(() => {
  mockStore.clear();
  process.env.EXPO_PUBLIC_API_URL = 'https://api.example.com';
  fetch.mockImplementation(async (...args) => {
    const request = new Request(...args);
    const path = new URL(request.url).pathname;
    const authorized = request.headers.get('cookie') === cookie;
    if (path === '/api/auth/sign-in/social') {
      const origin =
        request.headers.get('origin') ?? request.headers.get('expo-origin');
      if (origin !== 'acme://')
        return Response.json({ message: 'Forbidden' }, { status: 403 });
      const body = await request.json();
      if (
        body.provider !== 'google' ||
        body.callbackURL !== 'acme://' ||
        body.errorCallbackURL !== 'acme://'
      )
        throw new Error('Unexpected provider or callback');
      return Response.json({
        redirect: true,
        url: 'https://accounts.google.com/o/oauth2/v2/auth?state=test',
      });
    }
    if (path === '/api/trpc/status')
      return Response.json({
        result: {
          data: { message: 'Connected', providers: ['google', 'future'] },
        },
      });
    if (path === '/api/auth/sign-in/email') {
      const { email, password } = await request.json();
      if (email !== user.email || password !== 'valid-password')
        return Response.json(
          {
            code: 'INVALID_EMAIL_OR_PASSWORD',
            message: 'Invalid email or password',
          },
          { status: 401 },
        );
      return Response.json(
        { token: 'token', user },
        { headers: { 'set-cookie': cookie + '; Path=/; HttpOnly' } },
      );
    }
    if (path === '/api/auth/sign-out' && authorized)
      return Response.json({ success: true });
    if (path === '/api/auth/get-session')
      return Response.json(
        authorized
          ? {
              user,
              session: { id: '1', expiresAt: new Date(Date.now() + 60000) },
            }
          : null,
      );
    if (path === '/api/trpc/viewer' && authorized)
      return Response.json({ result: { data: user } });
    if (path === '/api/trpc/profile.get' && authorized)
      return Response.json({
        result: { data: { name: 'Alex Smith', email: user.email } },
      });
    throw new Error('Unexpected request');
  });
});

afterAll(() => fetch.mockRestore());

async function press(name: RegExp) {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

test('a visitor opening home must sign in and can correct a wrong password', async () => {
  await renderRouter('./src/app', { initialUrl: '/home' });
  await fireEvent.changeText(
    await screen.findByLabelText('Email address'),
    user.email,
  );
  await fireEvent.changeText(screen.getByLabelText('Password'), 'incorrect');
  await press(/^Sign in$/i);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    /incorrect email address or password/i,
  );
  await fireEvent.changeText(
    screen.getByLabelText('Password'),
    'valid-password',
  );
  await press(/^Sign in$/i);
  expect(await screen.findByText(user.email)).toBeVisible();
  expect(screen).toHavePathname('/home');
});

async function signIn() {
  await renderRouter('./src/app');
  await fireEvent.changeText(
    await screen.findByLabelText('Email address'),
    user.email,
  );
  await fireEvent.changeText(
    screen.getByLabelText('Password'),
    'valid-password',
  );
  await press(/^Sign in$/i);
  await screen.findByText(user.email);
}

test('restarting offline hides private data until the saved session is confirmed', async () => {
  await signIn();
  await screen.unmount();
  const reply = Promise.withResolvers<Response>();
  fetch.mockImplementationOnce(() => reply.promise);
  await renderRouter('./src/app');
  expect(screen.queryByText(user.email)).toBeNull();
  reply.reject(new TypeError('Network request failed'));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    /check your session/i,
  );
  expect(screen.queryByLabelText('Password')).toBeNull();
  await press(/^Retry$/i);
  expect(await screen.findByText(user.email)).toBeVisible();
});

test('sign-out clears the saved session and blocks returning to home', async () => {
  await signIn();
  await press(/^Sign out$/i);
  expect(await screen.findByLabelText('Password')).toBeVisible();
  expect(screen.queryByText(user.email)).toBeNull();
  await screen.unmount();
  await renderRouter('./src/app', { initialUrl: '/home' });
  expect(await screen.findByLabelText('Password')).toBeVisible();
});

test('when offline, sign-out hides private data and warns that server revocation is unconfirmed', async () => {
  await signIn();
  fetch.mockRejectedValueOnce(new TypeError('Network request failed'));
  await press(/^Sign out$/i);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    /could not confirm/i,
  );
  expect(screen.queryByText(user.email)).toBeNull();
  expect(screen.getByLabelText('Password')).toBeVisible();
});

test('a protected API rejection returns the user to sign-in', async () => {
  await signIn();
  await screen.unmount();
  fetch
    .mockResolvedValueOnce(
      Response.json({
        user,
        session: { id: '1', expiresAt: new Date(Date.now() + 60000) },
      }),
    )
    .mockResolvedValueOnce(
      Response.json(
        {
          error: {
            message: 'UNAUTHORIZED',
            code: -32001,
            data: { code: 'UNAUTHORIZED', httpStatus: 401 },
          },
        },
        { status: 401 },
      ),
    );
  await renderRouter('./src/app');
  expect(await screen.findByLabelText('Password')).toBeVisible();
  expect(screen.queryByText(user.email)).toBeNull();
});

test('profile loads from home and retries a failed fetch', async () => {
  await signIn();
  const reply = Promise.withResolvers<Response>();
  fetch.mockImplementationOnce(() => reply.promise);
  await press(/^Edit profile$/i);
  expect(await screen.findByText('Loading profile…')).toBeVisible();
  reply.reject(new TypeError('Network request failed'));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    /load your profile/i,
  );
  await press(/^Retry$/i);
  expect(await screen.findByDisplayValue('Alex Smith')).toBeVisible();
  expect(screen.getByText(user.email)).toBeVisible();
});

test('profile validates edits, retries an offline save and displays the saved name', async () => {
  await signIn();
  await press(/^Edit profile$/i);
  const input = await screen.findByLabelText('Name');
  await fireEvent.changeText(input, '   ');
  await press(/^Save changes$/i);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Enter your name.',
  );
  await fireEvent.changeText(input, ' Alex Lake ');
  fetch.mockRejectedValueOnce(new TypeError('Network request failed'));
  await press(/^Save changes$/i);
  expect(await screen.findByRole('alert')).toHaveTextContent(/could not save/i);
  expect(screen.getByDisplayValue(' Alex Lake ')).toBeVisible();
  const reply = Promise.withResolvers<Response>();
  fetch.mockImplementationOnce(() => reply.promise);
  await press(/^Save changes$/i);
  expect(
    await screen.findByRole('button', { name: /^Saving…$/i }),
  ).toBeDisabled();
  const request = new Request(...fetch.mock.lastCall!);
  expect(request.url).toBe('https://api.example.com/api/trpc/profile.update');
  expect(request.headers.get('cookie')).toBe(cookie);
  expect(request.headers.get('origin')).toBe('acme://');
  expect(await request.json()).toEqual({ name: 'Alex Lake' });
  reply.resolve(
    Response.json({
      result: { data: { name: 'Alex Lake', email: user.email } },
    }),
  );
  expect(await screen.findByText('Profile saved.')).toBeVisible();
  expect(screen.getByDisplayValue('Alex Lake')).toBeVisible();
  await fireEvent.changeText(input, 'Alex Banks');
  await waitFor(() => expect(screen.queryByText('Profile saved.')).toBeNull());
});

test('a session change on resume discards the previous profile and draft', async () => {
  const subscribe = jest.spyOn(AppState, 'addEventListener');
  subscribe.mockClear();
  await signIn();
  await press(/^Edit profile$/i);
  await fireEvent.changeText(
    await screen.findByLabelText('Name'),
    'Private draft',
  );
  const next = { id: '2', name: 'Sam', email: 'sam@example.com' };
  fetch.mockImplementation(async (...args) => {
    const path = new URL(new Request(...args).url).pathname;
    if (path === '/api/auth/get-session')
      return Response.json({
        user: next,
        session: { id: '2', expiresAt: new Date(Date.now() + 60000) },
      });
    if (path === '/api/trpc/viewer' || path === '/api/trpc/profile.get')
      return Response.json({ result: { data: next } });
    throw new Error('Unexpected request');
  });
  await act(() => {
    for (const [type, listener] of subscribe.mock.calls)
      if (type === 'change') listener('active');
  });
  expect(await screen.findByText(next.email)).toBeVisible();
  expect(screen.queryByDisplayValue('Private draft')).toBeNull();
  expect(screen.queryByText(user.email)).toBeNull();
});

test.each([
  { request: 'profile', button: /^Edit profile$/i, visible: 'sam@example.com' },
  {
    request: 'device-list',
    button: /^Manage sessions$/i,
    visible: 'Sam’s phone',
  },
])(
  'a late $request 401 cannot sign out the next account',
  async ({ request, button, visible }) => {
    jest.useFakeTimers();
    try {
      const subscribe = jest.spyOn(AppState, 'addEventListener');
      subscribe.mockClear();
      await signIn();
      const pending = Promise.withResolvers<Response>();
      fetch.mockImplementationOnce(() => pending.promise);
      await press(button);
      expect(
        await screen.findByText(/Loading (profile|sessions)…/),
      ).toBeVisible();

      const next = { id: '2', name: 'Sam', email: 'sam@example.com' };
      fetch.mockImplementation(async (...args) => {
        const path = new URL(new Request(...args).url).pathname;
        if (path === '/api/auth/get-session')
          return Response.json({
            user: next,
            session: { id: '2', expiresAt: new Date(Date.now() + 60000) },
          });
        if (path === '/api/auth/list-sessions')
          return Response.json([
            { ...current, id: '2', userAgent: 'Sam’s phone' },
          ]);
        if (path === '/api/trpc/viewer' || path === '/api/trpc/profile.get')
          return Response.json({ result: { data: next } });
        throw new Error('Unexpected request');
      });
      await act(() => {
        for (const [type, listener] of subscribe.mock.calls)
          if (type === 'change') listener('active');
      });
      expect(await screen.findByText(visible)).toBeVisible();

      await act(async () => {
        pending.resolve(
          Response.json(
            request === 'device-list'
              ? { code: 'UNAUTHORIZED', message: 'Unauthorized' }
              : {
                  error: {
                    message: 'UNAUTHORIZED',
                    code: -32001,
                    data: { code: 'UNAUTHORIZED', httpStatus: 401 },
                  },
                },
            { status: 401 },
          ),
        );
        // Flush the session change notification before checking the screen.
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByText(visible)).toBeVisible();
      expect(screen.queryByText(user.email)).toBeNull();
    } finally {
      await screen.unmount();
      jest.useRealTimers();
    }
  },
);

test('expiry removes cached account details before a new sign-in', async () => {
  jest.useFakeTimers();
  try {
    await signIn();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(61000);
    });
    expect(await screen.findByLabelText('Password')).toBeVisible();
    expect(screen.queryByText(user.email)).toBeNull();
    const next = { id: '2', name: 'Sam', email: 'sam@example.com' };
    const viewer = Promise.withResolvers<Response>();
    fetch
      .mockResolvedValueOnce(
        Response.json(
          { token: 'token', user: next },
          { headers: { 'set-cookie': cookie + '; Path=/; HttpOnly' } },
        ),
      )
      .mockResolvedValueOnce(
        Response.json({
          user: next,
          session: { id: '2', expiresAt: new Date(Date.now() + 60000) },
        }),
      )
      .mockImplementationOnce(() => viewer.promise);
    await fireEvent.changeText(
      screen.getByLabelText('Email address'),
      next.email,
    );
    await fireEvent.changeText(
      screen.getByLabelText('Password'),
      'valid-password',
    );
    await press(/^Sign in$/i);
    expect(await screen.findByText('Loading account…')).toBeVisible();
    expect(screen.queryByText(user.email)).toBeNull();
    viewer.resolve(Response.json({ result: { data: next } }));
    expect(await screen.findByText(next.email)).toBeVisible();
  } finally {
    await screen.unmount();
    jest.useRealTimers();
  }
});

test('social sign-in can recover from dismissal and denied consent before reaching home', async () => {
  // A development build may include Metro's host in a generated app link.
  jest
    .spyOn(
      jest.requireMock<typeof import('expo-linking')>('expo-linking'),
      'createURL',
    )
    .mockReturnValue('acme://192.0.2.1:8081');
  mockBrowser
    .mockResolvedValueOnce({ type: 'cancel' })
    .mockResolvedValueOnce({
      type: 'success',
      url: 'acme://?error=access_denied',
    })
    .mockResolvedValueOnce({
      type: 'success',
      url:
        'acme://?cookie=' + encodeURIComponent(cookie + '; Path=/; HttpOnly'),
    });
  await renderRouter('./src/app');
  const google = /^Continue with Google$/i;
  await press(google);
  expect(await screen.findByRole('alert')).toHaveTextContent(/try again/i);
  expect(screen.queryByRole('button', { name: /github|future/i })).toBeNull();
  await press(google);
  expect(await screen.findByRole('alert')).toHaveTextContent(/try again/i);
  expect(screen.getByLabelText('Password')).toBeVisible();
  await press(google);
  expect(await screen.findByText(user.email)).toBeVisible();
  expect(screen).toHavePathname('/home');
});

const current = {
  id: '1',
  token: 'local-secret',
  createdAt: new Date(),
  userAgent: 'Current phone',
};

test('active sessions show the current device and allow revoking another', async () => {
  await signIn();
  const list = Promise.withResolvers<Response>();
  fetch.mockImplementationOnce(() => list.promise);
  await press(/^Manage sessions$/i);
  expect(await screen.findByText('Loading sessions…')).toBeVisible();
  list.resolve(
    Response.json([
      current,
      {
        id: '2',
        token: 'remote-secret',
        createdAt: new Date(),
        userAgent: 'Work tablet',
      },
    ]),
  );
  expect(await screen.findByText('Current session')).toBeVisible();
  expect(screen.getByText('Work tablet')).toBeVisible();
  expect(screen.queryByText(/secret/)).toBeNull();

  const revoke = Promise.withResolvers<Response>();
  fetch
    .mockImplementationOnce(() => revoke.promise)
    .mockResolvedValueOnce(Response.json([current]));
  await press(/Revoke session.*Work tablet/i);
  expect(await screen.findByText('Revoking session…')).toBeVisible();
  revoke.resolve(Response.json({ status: true }));
  expect(await screen.findByText('Session revoked.')).toBeVisible();
  expect(screen.queryByText('Work tablet')).toBeNull();
  expect(screen.queryByRole('button', { name: /Revoke session/i })).toBeNull();
  expect(screen.getByText('Current session')).toBeVisible();
});

test('sessions can be retried after an outage and a rejected session returns to sign-in', async () => {
  await signIn();
  fetch.mockRejectedValueOnce(new TypeError('Network request failed'));
  await press(/^Manage sessions$/i);
  expect(await screen.findByRole('alert')).toHaveTextContent(/load sessions/i);
  fetch.mockResolvedValueOnce(
    Response.json([
      current,
      { id: '2', token: 'other', createdAt: new Date(), userAgent: 'Laptop' },
    ]),
  );
  await press(/^Retry$/i);
  fetch.mockResolvedValueOnce(Response.json({ status: false }));
  await press(/Revoke session.*Laptop/i);
  expect(await screen.findByRole('alert')).toHaveTextContent(/revoke session/i);
  fetch.mockResolvedValueOnce(
    Response.json(
      { code: 'UNAUTHORIZED', message: 'Unauthorized' },
      { status: 401 },
    ),
  );
  await press(/Revoke session.*Laptop/i);
  expect(await screen.findByLabelText('Password')).toBeVisible();
  expect(screen.queryByText('Laptop')).toBeNull();
  expect(screen.queryByText(user.email)).toBeNull();
});

test('older sessions explain how to regain access to device management', async () => {
  await signIn();
  fetch.mockResolvedValueOnce(
    Response.json(
      { code: 'SESSION_NOT_FRESH', message: 'Session is not fresh' },
      { status: 403 },
    ),
  );
  await press(/^Manage sessions$/i);
  expect(await screen.findByRole('alert')).toHaveTextContent(/sign in again/i);
  await press(/^Back to home$/i);
  await press(/^Sign out$/i);
  expect(await screen.findByLabelText('Password')).toBeVisible();
});
