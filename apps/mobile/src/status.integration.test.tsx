import { renderRouter, screen } from 'expo-router/testing-library';

test('a visitor sees the live API status without the web app', async () => {
  await renderRouter('./src/app');
  expect(await screen.findByText('Connected to the API')).toBeVisible();
});
