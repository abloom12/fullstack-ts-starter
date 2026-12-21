import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

afterEach(() => {
  jest.restoreAllMocks();
});

test('opening the home route shows a loading message and the configured API reply', async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.example.com';
  const reply = Promise.withResolvers<Response>();
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    if (url !== 'https://api.example.com/api/trpc/status') {
      throw new Error('Unexpected endpoint');
    }
    return reply.promise;
  });
  await renderRouter('./src/app', { initialUrl: '/' });
  expect(screen).toHavePathname('/');
  expect(await screen.findByText('Connecting to the API…')).toBeVisible();
  reply.resolve(
    Response.json({ result: { data: { message: 'Hello from the server' } } }),
  );
  expect(await screen.findByText('Hello from the server')).toBeVisible();
});

test('a visitor can retry after losing their connection', async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.example.com';
  jest
    .spyOn(globalThis, 'fetch')
    .mockRejectedValueOnce(new TypeError('Network request failed'))
    .mockResolvedValueOnce(
      Response.json({ result: { data: { message: 'Connected to the API' } } }),
    );

  await renderRouter('./src/app');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    /could not connect/i,
  );
  await fireEvent.press(screen.getByRole('button', { name: /^Retry$/i }));
  expect(await screen.findByText('Connected to the API')).toBeVisible();
});

test.each(['bad', 'https://name:secret@example.com', 'ftp://example.com'])(
  'invalid configuration identifies the public setting without exposing its value',
  async (value) => {
    process.env.EXPO_PUBLIC_API_URL = value;
    await expect(renderRouter('./src/app')).rejects.toThrow(
      /^Invalid EXPO_PUBLIC_API_URL$/,
    );
  },
);
