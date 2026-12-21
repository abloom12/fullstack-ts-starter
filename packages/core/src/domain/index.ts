import { z } from 'zod';

import { profileUpdateSchema } from './profile.ts';

export * from './profile.ts';

export const supportedProviders = [
  { id: 'google', label: 'Google' },
  { id: 'github', label: 'GitHub' },
] as const;
export type SocialProvider = (typeof supportedProviders)[number]['id'];

export const minPasswordLength = 8;
export const maxPasswordLength = 128;
export const emailSchema = z
  .string()
  .trim()
  .pipe(z.email('Enter a valid email address.'));
export const passwordSchema = z
  .string()
  .min(minPasswordLength, `Use at least ${minPasswordLength} characters.`)
  .max(maxPasswordLength, `Use at most ${maxPasswordLength} characters.`);
export const registrationSchema = z.object({
  name: profileUpdateSchema.shape.name,
  email: emailSchema,
  password: passwordSchema,
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
});
