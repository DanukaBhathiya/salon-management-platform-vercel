import { z } from 'zod';

const email = z.string().trim().pipe(z.email('Enter a valid email address'));
const newPassword = z.string().min(10, 'Use at least 10 characters').max(128, 'Use at most 128 characters');

export const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password') });
export const registerSchema = z.object({
  fullName: z.string().trim().min(1, 'Enter your name').max(120, 'Use at most 120 characters'),
  email,
  password: newPassword,
});
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({ password: newPassword });
