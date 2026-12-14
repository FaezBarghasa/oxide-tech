export type UserRole =
  | 'admin'
  | 'manager'
  | 'accountant'
  | 'worker'
  | 'client'
  | 'visitor';

export type Permission =
  | 'users:manage'
  | 'users:view'
  | 'roles:assign'
  | 'audit:view'
  | 'projects:manage'
  | 'projects:view'
  | 'workorders:execute'
  | 'workorders:assign'
  | 'finance:manage'
  | 'finance:view'
  | 'invoices:view_own'
  | 'orders:view_own'
  | 'catalog:view'
  | 'quotes:request'
  | 'settings:system';

export type AccountStatus = 'active' | 'pending' | 'suspended';

export interface UserAccount {
  id: string;
  fullNameFa: string;
  fullNameEn: string;
  email: string;
  password: string; // Stored locally for client-side sandbox; replace with backend hash on server integration
  role: UserRole;
  departmentFa: string;
  departmentEn: string;
  employeeCode: string;
  phone?: string;
  status: AccountStatus;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  actionFa: string;
  actionEn: string;
  target: string;
  severity: 'info' | 'warning' | 'critical';
}

export type AppRoute = 'index' | 'login' | 'portal';

export type PortalSection =
  | 'overview'
  | 'users'
  | 'roles'
  | 'projects'
  | 'workorders'
  | 'finance'
  | 'client_orders'
  | 'catalog'
  | 'audit'
  | 'profile';
