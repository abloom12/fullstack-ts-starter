import { z } from 'zod';

const host = z.union([z.hostname(), z.ipv4(), z.ipv6()]);
const port = z.coerce.number().int().min(1).max(65535);
const origin = z
  .url({ protocol: /^https?$/ })
  .refine((value) => URL.parse(value)?.origin === value);
const settings = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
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
    GOOGLE_CLIENT_ID: z.string().trim().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().trim().min(1).optional(),
    GITHUB_CLIENT_ID: z.string().trim().min(1).optional(),
    GITHUB_CLIENT_SECRET: z.string().trim().min(1).optional(),
    SMTP_HOST: host,
    SMTP_PORT: port,
    SMTP_SECURE: z.stringbool(),
    SMTP_FROM: z.email(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
  })
  .refine(
    (s) => Boolean(s.GOOGLE_CLIENT_ID) === Boolean(s.GOOGLE_CLIENT_SECRET),
    {
      path: ['GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET'],
    },
  )
  .refine(
    (s) => Boolean(s.GITHUB_CLIENT_ID) === Boolean(s.GITHUB_CLIENT_SECRET),
    {
      path: ['GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET'],
    },
  )
  .refine((s) => Boolean(s.SMTP_USER) === Boolean(s.SMTP_PASSWORD), {
    path: ['SMTP_USER and SMTP_PASSWORD'],
  });

export function readSettings() {
  const result = settings.safeParse(process.env);
  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path.join('.'));
    throw new Error('Invalid server settings: ' + names.join(', '));
  }
  const {
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GITHUB_CLIENT_ID,
    GITHUB_CLIENT_SECRET,
    ...rest
  } = result.data;
  return {
    ...rest,
    socialProviders: {
      ...(GOOGLE_CLIENT_ID &&
        GOOGLE_CLIENT_SECRET && {
          google: {
            clientId: GOOGLE_CLIENT_ID,
            clientSecret: GOOGLE_CLIENT_SECRET,
          },
        }),
      ...(GITHUB_CLIENT_ID &&
        GITHUB_CLIENT_SECRET && {
          github: {
            clientId: GITHUB_CLIENT_ID,
            clientSecret: GITHUB_CLIENT_SECRET,
          },
        }),
    },
  };
}
