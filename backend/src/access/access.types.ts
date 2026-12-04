import type { Request } from 'express';
export const permissions = [
  'dashboard.read',
  'cameras.read',
  'cameras.manage',
  'network.scan',
  'terminal.connect',
  'settings.manage',
  'users.manage',
  'nas.read',
  'nas.write',
] as const;
export type Permission = (typeof permissions)[number];
export type Role = 'admin' | 'operator' | 'viewer' | 'custom';
export type User = {
  id: string;
  name: string;
  username: string;
  role: Role;
  active: boolean;
  permissions: Permission[];
};
export type AuthRequest = Request & { user: User };
export function rolePermissions(role: Role): Permission[] {
  return role === 'admin'
    ? [...permissions]
    : role === 'operator'
      ? [
          'dashboard.read',
          'cameras.read',
          'cameras.manage',
          'network.scan',
          'nas.read',
          'nas.write',
        ]
      : role === 'viewer'
        ? ['dashboard.read', 'cameras.read', 'nas.read']
        : [];
}
