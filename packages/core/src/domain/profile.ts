import { z } from 'zod';

export const profileUpdateSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, 'Enter your name.')
    .max(100, 'Use at most 100 characters.')
    .refine(
      (name) => !name.includes('\0'),
      'Remove null characters from your name.',
    ),
});

export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;
export type Profile = ProfileUpdate & { email: string };
