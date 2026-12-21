import { z } from 'zod';

const host = z.union([z.hostname(), z.ipv4(), z.ipv6()]);
const port = z.coerce.number().int().min(1).max(65535);
const origin = z
  .url({ protocol: /^https?$/ })
  .refine((value) => URL.parse(value)?.origin === value);
const settings = z
  .object({
    HOST: host,
    LOG_LEVEL: z
      .enum(['silent', 'fatal', 'error', 'warn', 'info', 'debug', 'trace'])
      .optional(),
    PORT: port,
    TRUSTED_PROXIES: z
      .string()
      .transform((value) => value.split(','))
      .pipe(z.array(z.union([z.ipv4(), z.ipv6()])))
      .optional(),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, hostname: /.+/ }),
    BETTER_AUTH_SECRET: z.string().trim().min(32),
    BETTER_AUTH_URL: origin,
    MOBILE_API_URL: origin.optional(),
    SMTP_HOST: host,
    SMTP_PORT: port,
    SMTP_SECURE: z.stringbool(),
    SMTP_FROM: z.email(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
  })
  .refine((s) => Boolean(s.SMTP_USER) === Boolean(s.SMTP_PASSWORD), {
    path: ['SMTP_USER and SMTP_PASSWORD'],
  });

export function readSettings() {
  const result = settings.safeParse(process.env);
  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path.join('.'));
    throw new Error('Invalid server settings: ' + names.join(', '));
  }
  return result.data;
}
