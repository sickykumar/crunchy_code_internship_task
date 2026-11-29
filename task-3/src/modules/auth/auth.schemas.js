import { z } from 'zod';

export const registerBodySchema = z
  .object({
    name: z
      .string({ required_error: 'Name is required' })
      .trim()
      .min(1, 'Name cannot be empty')
      .max(80, 'Name must be at most 80 characters'),
    email: z
      .string({ required_error: 'Email is required' })
      .trim()
      .toLowerCase()
      .email('Must be a valid email address')
      .max(254),
    password: z
      .string({ required_error: 'Password is required' })
      .min(8, 'Password must be at least 8 characters')
      .max(72, 'Password must be at most 72 characters'),
  })
  .strict();

export const loginBodySchema = z
  .object({
    email: z
      .string({ required_error: 'Email is required' })
      .trim()
      .toLowerCase()
      .email('Must be a valid email address'),
    password: z
      .string({ required_error: 'Password is required' })
      .min(1, 'Password is required')
      .max(72),
  })
  .strict();

export const userIdParamsSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'User id must be a valid MongoDB ObjectId'),
});

export const updateUserRoleBodySchema = z
  .object({
    role: z.enum(['USER', 'MANAGER', 'ADMIN']),
  })
  .strict();
