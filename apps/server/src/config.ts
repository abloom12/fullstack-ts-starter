import { z } from 'zod';

const settings = z.object({
  HOST: z.union([z.hostname(), z.ipv4(), z.ipv6()]),
  PORT: z.coerce.number().int().min(1).max(65535),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, hostname: /.+/ }),
  BETTER_AUTH_SECRET: z.string().trim().min(32),
});

export function readSettings() {
  const result = settings.safeParse(process.env);
  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path.join('.'));
    throw new Error('Invalid server settings: ' + names.join(', '));
  }
  return result.data;
}
