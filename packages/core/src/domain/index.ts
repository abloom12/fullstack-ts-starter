import { z } from 'zod';

export const minPasswordLength = 8;
export const maxPasswordLength = 128;
export const emailSchema = z
  .string()
  .trim()
  .pipe(z.email('Enter a valid email address.'));
export const registrationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter your name.')
    .max(100, 'Use at most 100 characters.'),
  email: emailSchema,
  password: z
    .string()
    .min(minPasswordLength, `Use at least ${minPasswordLength} characters.`)
    .max(maxPasswordLength, `Use at most ${maxPasswordLength} characters.`),
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
});
