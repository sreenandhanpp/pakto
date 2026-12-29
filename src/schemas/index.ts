import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const registerSchema = z
  .object({
    name: z.string().min(2, 'Enter your full name'),
    email: z.string().email('Enter a valid email address'),
    password: z
      .string()
      .min(8, 'Minimum 8 characters')
      .regex(/[A-Z]/, 'Include at least one uppercase letter')
      .regex(/[0-9]/, 'Include at least one number'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export const forgotPasswordSchema = z.object({
  email: z.string().email('Enter a valid email address'),
});

export const verifyEmailSchema = z.object({
  email: z.string().email(),
  code: z.string().min(6, 'Enter the 6-digit verification code').max(8),
});

export const registerDeviceSchema = z.object({
  name: z.string().min(2, 'Device name must be at least 2 characters').max(64),
  distro: z.string().min(1),
  version: z.string(),
  architecture: z.string().min(1),
});

export const backupConfigSchema = z.object({
  name: z.string().min(2, 'Give your backup a descriptive name').max(80),
  include_apps: z.boolean(),
  include_runtimes: z.boolean(),
  include_environments: z.boolean(),
  include_settings: z.boolean(),
  include_configs: z.array(z.string()),
  exclusions: z.array(z.string()),
  sync_to_cloud: z.boolean(),
});

export const settingsUrlsSchema = z.object({
  apiBaseUrl: z.string().url('Enter a valid HTTP/HTTPS API URL'),
});

export const createVenvSchema = z.object({
  name: z.string().regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dots, underscores, or hyphens'),
  pythonVersion: z.string().min(1),
  projectPath: z.string().optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type BackupConfigInput = z.infer<typeof backupConfigSchema>;
