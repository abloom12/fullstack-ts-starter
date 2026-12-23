import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { z } from 'zod';

import { readPort } from './port';

export default defineConfig(({ command, mode }) => {
  const plugins = [react(), tailwindcss()];
  if (command !== 'serve' || mode === 'test') return { plugins };
  const env = loadEnv(mode, process.cwd(), ['API_PROXY_TARGET', 'WEB_PORT']);
  const target = z
    .url({ protocol: /^https?$/ })
    .safeParse(env.API_PROXY_TARGET);
  if (!target.success) throw new Error('Invalid API_PROXY_TARGET');
  const port =
    env.WEB_PORT === undefined ? undefined : readPort('WEB_PORT', env.WEB_PORT);
  return {
    plugins,
    server: {
      host: '127.0.0.1',
      ...(port && { port, strictPort: true }),
      proxy: { '/api': target.data },
    },
  };
});
