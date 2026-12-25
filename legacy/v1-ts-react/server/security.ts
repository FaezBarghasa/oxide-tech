import crypto from 'node:crypto';
import type { Permission, UserRole } from '../src/types/auth.ts';

export const ALL_VALID_PERMISSIONS: Permission[] = [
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
];

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  super_admin: [...ALL_VALID_PERMISSIONS],
  operations: [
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
  if (role === 'super_admin') return true;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function userHasPermission(
  role: UserRole,
  customPermissions: Permission[] | null | undefined,
  permission: Permission
): boolean {
  // Super Admin ALWAYS has full system access across every module & control
  if (role === 'super_admin') return true;
  // User directory & role/access management are strictly Admin-only
  if (permission === 'users:manage' || permission === 'users:view' || permission === 'roles:assign') {
    return false;
  }
  if (Array.isArray(customPermissions)) {
    return customPermissions.includes(permission);
  }
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function isValidPermission(value: unknown): value is Permission {
  return typeof value === 'string' && ALL_VALID_PERMISSIONS.includes(value as Permission);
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

// Convert Persian/Arabic numerals and normalize Iranian/international phone formats to E.164 (+989...)
export function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  let ascii = '';
  for (const ch of raw.trim()) {
    const pIdx = persianDigits.indexOf(ch);
    const aIdx = arabicDigits.indexOf(ch);
    if (pIdx >= 0) ascii += String(pIdx);
    else if (aIdx >= 0) ascii += String(aIdx);
    else ascii += ch;
  }
  let cleaned = ascii.replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  }
  if (/^09\d{9}$/.test(cleaned)) {
    return '+98' + cleaned.slice(1);
  }
  if (/^989\d{9}$/.test(cleaned)) {
    return '+' + cleaned;
  }
  if (/^9\d{9}$/.test(cleaned)) {
    return '+98' + cleaned;
  }
  if (/^\+\d{8,15}$/.test(cleaned)) {
    return cleaned;
  }
  return cleaned;
}

export function isValidPhoneNumber(normalized: string): boolean {
  return /^\+\d{9,15}$/.test(normalized);
}

export function normalizeUsername(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function hashPasswordAsync(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) return reject(err);
      resolve(`${salt}:${derived.toString('hex')}`);
    });
  });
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

export function verifyPasswordAsync(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash || !storedHash.includes(':')) return Promise.resolve(false);
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return Promise.resolve(false);
  const expected = Buffer.from(keyHex, 'hex');
  return new Promise((resolve) => {
    crypto.scrypt(password, salt, 64, (err, actual) => {
      if (err || expected.length !== actual.length) return resolve(false);
      resolve(crypto.timingSafeEqual(expected, actual));
    });
  });
}

export function generateSmsOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpCode(code: string): string {
  const salt = crypto.randomBytes(12).toString('hex');
  const digest = crypto.createHmac('sha256', salt).update(code).digest('hex');
  return `${salt}:${digest}`;
}

export function verifyOtpCode(code: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const actualHex = crypto.createHmac('sha256', salt).update(code.trim()).digest('hex');
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(actualHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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

