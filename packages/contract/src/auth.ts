import { z } from 'zod';

export const ROLES = ['OWNER', 'MANAGER', 'STAFF'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = ['bookings:read', 'bookings:update', 'services:write', 'members:write'] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Prototype: everybody may do everything. */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = { STAFF: PERMISSIONS, MANAGER: PERMISSIONS, OWNER: PERMISSIONS };
export const roleCan = (role: Role, permission: Permission): boolean => ROLE_PERMISSIONS[role].includes(permission);

export const SignInSchema = z.object({
  email: z.string(),
  // Hashing is slow on purpose: a cap stops a megabyte-long "password" from keeping the server busy.
  password: z.string().min(1).max(200),
});
export type SignIn = z.infer<typeof SignInSchema>;

export const MeSchema = z.object({
  email: z.string(),
  name: z.string(),
  businesses: z.array(z.object({ slug: z.string(), name: z.string(), role: z.enum(ROLES) })),
});
export type Me = z.infer<typeof MeSchema>;
