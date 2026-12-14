import type { AppRoute, Permission, PortalSection, UserAccount, UserRole } from '../types/auth';

export interface RoleDefinition {
  id: UserRole;
  level: number;
  code: string;
  titleFa: string;
  titleEn: string;
  shortFa: string;
  shortEn: string;
  summaryFa: string;
  summaryEn: string;
  accent: string;
  workspaceRoute: Exclude<AppRoute, 'index' | 'login'>;
  defaultSection: PortalSection;
  permissions: Permission[];
}

export const ROLE_ORDER: UserRole[] = [
  'super_admin',
  'operations',
  'worker',
  'vip_client',
  'accountant',
  'visitor',
];

export const ROLES: Record<UserRole, RoleDefinition> = {
  super_admin: {
    id: 'super_admin',
    level: 5,
    code: 'SUPER_ADMIN',
    titleFa: 'مدیر ارشد کل (فاتح)',
    titleEn: 'Executive Super Admin (Fateh)',
    shortFa: 'سوپر ادمین',
    shortEn: 'Super Admin',
    summaryFa: 'دسترسی کامل به موتور قیمت‌گذاری CRC +۱۵٪، تحلیل‌های مالی ۱۴۰۰ تا ۱۴۰۵، مدیریت کاربران و امنیت کل سامانه.',
    summaryEn: 'Full executive governance, CRC +15% master pricing controls, 1400–1405 visual analytics, and user/biometric security.',
    accent: '#ff7f41',
    workspaceRoute: 'executive',
    defaultSection: 'overview',
    permissions: [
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
  },
  operations: {
    id: 'operations',
    level: 4,
    code: 'OPERATIONS',
    titleFa: 'مدیر عملیات و تولید (فائز / منیب)',
    titleEn: 'Operations Command (Faez / Monib)',
    shortFa: 'عملیات',
    shortEn: 'Operations',
    summaryFa: 'کنترل بافر ۱۰۰ بردی MTS/MTO، ایمپورتر تک‌کلیکی BOM آلتیوم، خرید بسته‌های ۱۰۰-۵۰۰ و تعمیرات RMA (بدون دسترسی به قیمت‌گذاری فاتح).',
    summaryEn: '100-board Hybrid MTS/MTO buffer, 1-click Altium CSV BOM importer, 100–500 pack purchasing, and RMA repairs (locked out of Fateh pricing).',
    accent: '#eab308',
    workspaceRoute: 'ops',
    defaultSection: 'overview',
    permissions: [
      'audit:view',
      'ops:inventory',
      'ops:bom',
      'ops:rma',
      'workorders:execute',
      'finance:view',
    ],
  },
  accountant: {
    id: 'accountant',
    level: 3,
    code: 'ACCOUNTANT',
    titleFa: 'حسابداری و دفاتر مالی',
    titleEn: 'Finance & Ledger',
    shortFa: 'حسابدار',
    shortEn: 'Accountant',
    summaryFa: 'مدیریت فاکتورها و تسویه قراردادهای OEM بدون دسترسی به تنظیمات حاشیه سود کلان.',
    summaryEn: 'Manage OEM billing statements and settlement ledgers without master CRC pricing overrides.',
    accent: '#10b981',
    workspaceRoute: 'ops',
    defaultSection: 'finance',
    permissions: ['finance:manage', 'finance:view'],
  },
  worker: {
    id: 'worker',
    level: 2,
    code: 'WORKER',
    titleFa: 'مهندس و تکنسین کارگاه',
    titleEn: 'Workshop Workbench',
    shortFa: 'کارگاه',
    shortEn: 'Worker',
    summaryFa: 'تایمرهای خط تولید با همگام‌سازی آفلاین و دستورات کار QA (کاملاً ایزوله از قیمت‌گذاری، لیست مشتریان و مالی).',
    summaryEn: 'Offline-queued workshop timers and assembly QA tasks (strictly locked out of pricing, customer lists, and financials).',
    accent: '#38bdf8',
    workspaceRoute: 'workbench',
    defaultSection: 'workorders',
    permissions: ['workorders:execute'],
  },
  vip_client: {
    id: 'vip_client',
    level: 2,
    code: 'VIP_CLIENT',
    titleFa: 'مشتری ویژه OEM',
    titleEn: 'VIP OEM Client',
    shortFa: 'مشتری VIP',
    shortEn: 'VIP OEM',
    summaryFa: 'دسترسی اختصاصی به کاتالوگ کیت‌های سفارشی، ثبت سفارش مستقیم در موتور MTS/MTO و رهگیری تحویل.',
    summaryEn: 'Private custom hardware kit catalog, direct MTS/MTO ordering, and shipment tracking.',
    accent: '#c1552c',
    workspaceRoute: 'vip-portal',
    defaultSection: 'overview',
    permissions: ['vip:catalog', 'vip:orders', 'quotes:request'],
  },
  visitor: {
    id: 'visitor',
    level: 1,
    code: 'VISITOR',
    titleFa: 'بازدیدکننده مهمان',
    titleEn: 'Guest Visitor',
    shortFa: 'مهمان',
    shortEn: 'Visitor',
    summaryFa: 'بررسی کاتالوگ عمومی کیت‌ها و ارسال استعلام مهندسی.',
    summaryEn: 'Read-only access to public hardware kits and technical inquiry submission.',
    accent: '#8f7e74',
    workspaceRoute: 'vip-portal',
    defaultSection: 'overview',
    permissions: ['vip:catalog', 'quotes:request'],
  },
};

export interface PermissionMeta {
  id: Permission;
  labelFa: string;
  labelEn: string;
  groupFa: string;
  groupEn: string;
}

export const ALL_PERMISSIONS: PermissionMeta[] = [
  { id: 'pricing:master', labelFa: 'موتور قیمت‌گذاری CRC +۱۵٪ و تایید نهایی', labelEn: 'Master CRC +15% pricing controls', groupFa: 'پنل اجرایی ادمین', groupEn: 'Admin Executive' },
  { id: 'analytics:executive', labelFa: 'داشبورد تحلیل‌ها و نمودارهای ادمین', labelEn: 'Admin diagrams & executive analytics', groupFa: 'پنل اجرایی ادمین', groupEn: 'Admin Executive' },
  { id: 'users:manage', labelFa: 'ساخت کاربر، مدیریت دسترسی‌ها و بیومتریک', labelEn: 'Create users, permissions & passkeys', groupFa: 'امنیت و هویت', groupEn: 'Identity & Auth' },
  { id: 'roles:assign', labelFa: 'تغییر نقش و سطح دسترسی کاربران', labelEn: 'Assign & revoke user roles', groupFa: 'امنیت و هویت', groupEn: 'Identity & Auth' },
  { id: 'users:view', labelFa: 'مشاهده فهرست کاربران (فقط ادمین)', labelEn: 'View user directory (Admin only)', groupFa: 'امنیت و هویت', groupEn: 'Identity & Auth' },
  { id: 'audit:view', labelFa: 'مشاهده لاگ‌های ممیزی', labelEn: 'Inspect audit trail', groupFa: 'امنیت و هویت', groupEn: 'Identity & Auth' },
  { id: 'ops:inventory', labelFa: 'موتور هیبرید MTS/MTO و انبار قطعات', labelEn: 'Hybrid MTS/MTO & Stores stock', groupFa: 'عملیات و انبار', groupEn: 'Operations & Stores' },
  { id: 'ops:bom', labelFa: 'ایمپورتر تک‌کلیکی Altium CSV BOM', labelEn: '1-Click Altium CSV BOM importer', groupFa: 'عملیات و انبار', groupEn: 'Operations & Stores' },
  { id: 'ops:rma', labelFa: 'مدیریت تعمیرات و مرجوعی RMA', labelEn: 'RMA repairs & rework tracking', groupFa: 'عملیات و انبار', groupEn: 'Operations & Stores' },
  { id: 'workorders:execute', labelFa: 'تایمر کارگاه و اجرای دستورات QA', labelEn: 'Workshop timers & QA execution', groupFa: 'خط تولید', groupEn: 'Workbench' },
  { id: 'finance:manage', labelFa: 'صدور و تسویه فاکتورها', labelEn: 'Manage invoices & settlements', groupFa: 'امور مالی', groupEn: 'Finance' },
  { id: 'finance:view', labelFa: 'مشاهده گزارش‌های مالی', labelEn: 'View financial reports', groupFa: 'امور مالی', groupEn: 'Finance' },
  { id: 'vip:catalog', labelFa: 'مشاهده کاتالوگ اختصاصی کیت‌ها', labelEn: 'Browse VIP custom kit catalog', groupFa: 'پرتال VIP', groupEn: 'VIP Portal' },
  { id: 'vip:orders', labelFa: 'ثبت سفارش مستقیم کیت OEM', labelEn: 'Place VIP OEM kit orders', groupFa: 'پرتال VIP', groupEn: 'VIP Portal' },
  { id: 'quotes:request', labelFa: 'ارسال درخواست استعلام پروژه', labelEn: 'Submit technical quote requests', groupFa: 'پرتال VIP', groupEn: 'VIP Portal' },
];

export function hasPermission(
  role: UserRole,
  permission: Permission,
  customPermissions?: Permission[] | null
): boolean {
  if (role === 'super_admin') return true;
  if (Array.isArray(customPermissions)) {
    return customPermissions.includes(permission);
  }
  return ROLES[role].permissions.includes(permission);
}

export function getRouteForRole(role: UserRole): Exclude<AppRoute, 'index' | 'login'> {
  return ROLES[role].workspaceRoute;
}

export function getRoutePath(route: AppRoute): string {
  switch (route) {
    case 'index':
      return '/';
    case 'login':
      return '/login';
    case 'workbench':
      return '/workbench';
    case 'ops':
      return '/ops';
    case 'executive':
      return '/executive';
    case 'vip-portal':
      return '/vip-portal';
  }
}

export function canAccessRoute(
  role: UserRole,
  route: AppRoute,
  customPermissions?: Permission[] | null
): boolean {
  if (route === 'index' || route === 'login') return true;
  if (role === 'super_admin') return true; // Full system access across every workspace
  if (route === 'executive') {
    return (
      Array.isArray(customPermissions) &&
      (customPermissions.includes('analytics:executive') || customPermissions.includes('pricing:master'))
    );
  }
  if (route === 'ops') {
    return (
      role === 'operations' ||
      role === 'accountant' ||
      hasPermission(role, 'ops:inventory', customPermissions) ||
      hasPermission(role, 'finance:view', customPermissions)
    );
  }
  if (route === 'workbench') {
    return role === 'worker' || role === 'operations' || hasPermission(role, 'workorders:execute', customPermissions);
  }
  if (route === 'vip-portal') {
    return role === 'vip_client' || role === 'visitor' || hasPermission(role, 'vip:catalog', customPermissions);
  }
  return false;
}

