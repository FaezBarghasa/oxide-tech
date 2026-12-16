import { db } from './connection.ts';
import { isValidPermission, normalizeUsername } from '../security.ts';
import type { AccountStatus, Permission, UserAccount, UserRole } from '../../src/types/auth.ts';

export interface UserRow {
  id: string;
  username: string | null;
  full_name_fa: string;
  full_name_en: string;
  email: string;
  password_hash: string | null;
  role: UserRole;
  department_fa: string;
  department_en: string;
  employee_code: string;
  phone: string | null;
  phone_verified: number | null;
  custom_permissions_json: string | null;
  pay_type?: string | null;
  monthly_salary_irr?: number | null;
  assigned_workstations?: string | null;
  status: AccountStatus;
  created_at: string;
  last_login_at: string | null;
}

export function mapUserRow(row: UserRow): UserAccount {
  const credCount = (
    db
      .prepare('SELECT COUNT(*) AS count FROM webauthn_credentials WHERE user_id = ?')
      .get(row.id) as {
      count: number;
    }
  ).count;

  let customPermissions: Permission[] | null = null;
  if (row.custom_permissions_json) {
    try {
      const parsed = JSON.parse(row.custom_permissions_json);
      if (Array.isArray(parsed)) {
        customPermissions = parsed.filter(isValidPermission);
      }
    } catch {
      customPermissions = null;
    }
  }

  const derivedUsername =
    row.username || normalizeUsername(row.email.split('@')[0]) || row.employee_code.toLowerCase();

  const rawPayType = (row.pay_type || 'PIECE_RATE').toUpperCase();
  const payType: 'PIECE_RATE' | 'MONTHLY_SALARY' | 'HYBRID' =
    rawPayType === 'HYBRID'
      ? 'HYBRID'
      : rawPayType === 'MONTHLY' || rawPayType === 'MONTHLY_SALARY'
      ? 'MONTHLY_SALARY'
      : 'PIECE_RATE';

  return {
    id: row.id,
    username: derivedUsername,
    fullNameFa: row.full_name_fa,
    fullNameEn: row.full_name_en,
    email: row.email,
    role: row.role,
    departmentFa: row.department_fa,
    departmentEn: row.department_en,
    employeeCode: row.employee_code,
    phone: row.phone ?? undefined,
    phoneVerified: Boolean(row.phone_verified),
    customPermissions,
    payType,
    monthlySalaryIrr: Number(row.monthly_salary_irr ?? 0),
    assignedWorkstations: row.assigned_workstations
      ? row.assigned_workstations
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    status: row.status,
    hasPassword: Boolean(row.password_hash),
    passkeyCount: credCount,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at ?? undefined,
  };
}
