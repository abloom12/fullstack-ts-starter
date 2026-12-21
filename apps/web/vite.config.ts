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
  return {
    plugins,
    server: {
      host: '127.0.0.1',
      ...(env.WEB_PORT && { port: Number(env.WEB_PORT), strictPort: true }),
      proxy: { '/api': target.data },
    },
  };
});
