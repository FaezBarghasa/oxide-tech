import crypto from 'node:crypto';
import type { Permission, UserRole } from '../src/types/auth.ts';

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  super_admin: [
    'users:manage',
    'users:view',
    'roles:assign',
    'audit:view',
    'pricing:master',
    'analytics:executive',
    'ops:inventory',
    'ops:bom',
    'ops:rma',
    'workorders:execute',
    'finance:manage',
    'finance:view',
    'vip:catalog',
    'vip:orders',
    'quotes:request',
  ],
  operations: [
    'users:view',
    'audit:view',
    'ops:inventory',
    'ops:bom',
    'ops:rma',
    'workorders:execute',
    'finance:view',
  ],
  accountant: ['finance:manage', 'finance:view'],
  worker: ['workorders:execute'],
  vip_client: ['vip:catalog', 'vip:orders', 'quotes:request'],
  visitor: ['vip:catalog', 'quotes:request'],
};

export function roleHasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function isValidRole(value: unknown): value is UserRole {
  return (
    value === 'super_admin' ||
    value === 'operations' ||
    value === 'accountant' ||
    value === 'worker' ||
    value === 'vip_client' ||
    value === 'visitor'
  );
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function verifyPasscodeConstantTime(input: string, configured: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(a, b);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
