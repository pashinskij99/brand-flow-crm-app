import { z } from 'zod';

export const RegisterSchema = z
  .object({
    email: z.string().email('Invalid email address').trim().toLowerCase(),
    password: z
      .string()
      .min(10, 'Password must be at least 10 characters')
      .regex(
        /(?=.*[a-z])/,
        'Password must include at least one lowercase letter',
      )
      .regex(
        /(?=.*[A-Z])/,
        'Password must include at least one uppercase letter',
      )
      .regex(
        /(?=.*\d)/,
        'Password must include at least one digit',
      )
      .regex(
        /(?=.*[!@#$%^&*(),.?":{}|<>])/,
        'Password must include at least one special character',
      ),
    firstName: z.string().min(1, 'First name is required').trim(),
    lastName: z.string().min(1, 'Last name is required').trim(),
    brandName: z.string().min(1, 'Brand name is required').trim(),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type RegisterFormData = z.infer<typeof RegisterSchema>;
