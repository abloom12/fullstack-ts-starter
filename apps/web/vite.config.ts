import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { z } from 'zod';

export default defineConfig(({ command, mode }) => {
  const plugins = [react(), tailwindcss()];
  if (command !== 'serve' || mode === 'test') return { plugins };
  const env = loadEnv(mode, process.cwd(), ['API_PROXY_TARGET', 'WEB_PORT']);
  const target = z
    .url({ protocol: /^https?$/ })
    .safeParse(env.API_PROXY_TARGET);
  if (!target.success) throw new Error('Invalid API_PROXY_TARGET');
  const port = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .optional()
    .safeParse(env.WEB_PORT);
  if (!port.success) throw new Error('Invalid WEB_PORT');
  return {
    plugins,
    server: {
      host: '127.0.0.1',
      ...(port.data && { port: port.data, strictPort: true }),
      proxy: { '/api': target.data },
    },
  };
});
