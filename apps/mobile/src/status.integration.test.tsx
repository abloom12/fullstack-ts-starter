import { renderRouter, screen } from 'expo-router/testing-library';

test('a visitor sees the live API status without the web app', async () => {
  await renderRouter('./src/app');
  // Advance Expo Router's fake clock in small steps so real HTTP can finish.
  const status = await screen.findByText(
    'Connected to the API',
    {},
    { interval: 1, timeout: 5000 },
  );
  expect(status).toBeVisible();
});
