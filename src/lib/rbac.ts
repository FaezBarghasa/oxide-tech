import { UserRole, Permission, UserAccount, PortalSection } from '../types/auth';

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
  permissions: Permission[];
  defaultSection: PortalSection;
}

export const ROLE_ORDER: UserRole[] = [
  'admin',
  'manager',
  'accountant',
  'worker',
  'client',
  'visitor',
];

export const ROLES: Record<UserRole, RoleDefinition> = {
  admin: {
    id: 'admin',
    level: 5,
    code: 'L5 · ROOT',
    titleFa: 'مدیر ارشد سیستم (ادمین)',
    titleEn: 'System Administrator',
    shortFa: 'ادمین',
    shortEn: 'Admin',
    summaryFa: 'کنترل کامل بر کاربران، نقش‌ها، لاگ‌های امنیتی، پروژه‌ها و تنظیمات کل پلتفرم.',
    summaryEn: 'Full platform governance over user accounts, role assignments, security audits, and system config.',
    accent: '#ff7f41',
    defaultSection: 'overview',
    permissions: [
      'users:manage',
      'users:view',
      'roles:assign',
      'audit:view',
      'projects:manage',
      'projects:view',
      'workorders:execute',
      'workorders:assign',
      'finance:manage',
      'finance:view',
      'invoices:view_own',
      'orders:view_own',
      'catalog:view',
      'quotes:request',
      'settings:system',
    ],
  },
  manager: {
    id: 'manager',
    level: 4,
    code: 'L4 · EXEC',
    titleFa: 'مدیر عملیات و پروژه',
    titleEn: 'Operations Manager',
    shortFa: 'مدیر',
    shortEn: 'Manager',
    summaryFa: 'مدیریت پروژه‌های سخت‌افزاری، تخصیص دستورات کار به تیم تولید و پایش تحویل‌ها.',
    summaryEn: 'Oversee hardware production pipelines, assign workshop tasks, and review project milestones.',
    accent: '#eab308',
    defaultSection: 'overview',
    permissions: [
      'users:view',
      'audit:view',
      'projects:manage',
      'projects:view',
      'workorders:assign',
      'finance:view',
      'catalog:view',
    ],
  },
  accountant: {
    id: 'accountant',
    level: 3,
    code: 'L3 · FIN',
    titleFa: 'حسابدار و امور مالی',
    titleEn: 'Financial Accountant',
    shortFa: 'حسابدار',
    shortEn: 'Accountant',
    summaryFa: 'صدور پیش‌فاکتور، مدیریت هزینه‌های BOM، تسویه قراردادهای OEM و گزارش‌های مالی.',
    summaryEn: 'Manage invoices, PCB BOM costing, supplier settlements, and OEM contract ledgers.',
    accent: '#10b981',
    defaultSection: 'finance',
    permissions: [
      'finance:manage',
      'finance:view',
      'projects:view',
      'catalog:view',
    ],
  },
  worker: {
    id: 'worker',
    level: 3,
    code: 'L3 · LAB',
    titleFa: 'مهندس و تکنسین تولید',
    titleEn: 'Production Engineer / Worker',
    shortFa: 'کارشناس تولید',
    shortEn: 'Worker',
    summaryFa: 'اجرای دستورات کار مونتاژ PCB، فلش فریمور Rust، تست کالیبراسیون و ثبت گزارش شیفت.',
    summaryEn: 'Execute PCB assembly work orders, Rust firmware flashing, burn-in QA, and shift logs.',
    accent: '#38bdf8',
    defaultSection: 'workorders',
    permissions: [
      'workorders:execute',
      'projects:view',
      'catalog:view',
    ],
  },
  client: {
    id: 'client',
    level: 2,
    code: 'L2 · OEM',
    titleFa: 'مشتری و کارفرمای صنعتی',
    titleEn: 'Industrial Client',
    shortFa: 'مشتری',
    shortEn: 'Client',
    summaryFa: 'پیگیری زنده سفارش‌های سخت‌افزاری، مشاهده فاکتورها، گارانتی دستگاه‌ها و ثبت درخواست.',
    summaryEn: 'Track hardware build milestones, download invoices, monitor warranties, and submit requests.',
    accent: '#c1552c',
    defaultSection: 'client_orders',
    permissions: [
      'orders:view_own',
      'invoices:view_own',
      'catalog:view',
      'quotes:request',
    ],
  },
  visitor: {
    id: 'visitor',
    level: 1,
    code: 'L1 · GUEST',
    titleFa: 'بازدیدکننده (دسترسی مهمان)',
    titleEn: 'Guest Visitor',
    shortFa: 'بازدیدکننده',
    shortEn: 'Visitor',
    summaryFa: 'دسترسی فقط-خواندنی به کاتالوگ ماژول‌ها، دیتاشیت‌های فنی و فرم ثبت استعلام پروژه.',
    summaryEn: 'Read-only access to public hardware specifications, technical datasheets, and project inquiries.',
    accent: '#8f7e74',
    defaultSection: 'catalog',
    permissions: [
      'catalog:view',
      'quotes:request',
    ],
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
  { id: 'users:manage', labelFa: 'ایجاد و مدیریت کاربران', labelEn: 'Create & manage users', groupFa: 'امنیت و دسترسی', groupEn: 'Identity & Access' },
  { id: 'roles:assign', labelFa: 'تغییر نقش و سطح دسترسی', labelEn: 'Assign & revoke roles', groupFa: 'امنیت و دسترسی', groupEn: 'Identity & Access' },
  { id: 'users:view', labelFa: 'مشاهده فهرست پرسنل', labelEn: 'View team directory', groupFa: 'امنیت و دسترسی', groupEn: 'Identity & Access' },
  { id: 'audit:view', labelFa: 'مشاهده لاگ‌های ممیزی', labelEn: 'Inspect audit trail', groupFa: 'امنیت و دسترسی', groupEn: 'Identity & Access' },
  { id: 'projects:manage', labelFa: 'مدیریت و تایید پروژه‌ها', labelEn: 'Manage & approve projects', groupFa: 'عملیات و تولید', groupEn: 'Operations & Lab' },
  { id: 'projects:view', labelFa: 'مشاهده وضعیت پروژه‌ها', labelEn: 'View project status', groupFa: 'عملیات و تولید', groupEn: 'Operations & Lab' },
  { id: 'workorders:assign', labelFa: 'تخصیص دستور کار به خط تولید', labelEn: 'Assign workshop orders', groupFa: 'عملیات و تولید', groupEn: 'Operations & Lab' },
  { id: 'workorders:execute', labelFa: 'اجرا و ثبت تست‌های کارگاهی', labelEn: 'Execute assembly & QA', groupFa: 'عملیات و تولید', groupEn: 'Operations & Lab' },
  { id: 'finance:manage', labelFa: 'صدور فاکتور و مدیریت دفاتر مالی', labelEn: 'Manage ledgers & invoices', groupFa: 'امور مالی', groupEn: 'Finance & Billing' },
  { id: 'finance:view', labelFa: 'مشاهده گزارش‌های مالی', labelEn: 'View financial reports', groupFa: 'امور مالی', groupEn: 'Finance & Billing' },
  { id: 'orders:view_own', labelFa: 'پیگیری سفارش‌های اختصاصی', labelEn: 'Track own hardware orders', groupFa: 'پرتال کارفرما', groupEn: 'Client Portal' },
  { id: 'invoices:view_own', labelFa: 'مشاهده صورت‌حساب‌های خود', labelEn: 'View own billing statements', groupFa: 'پرتال کارفرما', groupEn: 'Client Portal' },
  { id: 'catalog:view', labelFa: 'مشاهده کاتالوگ و دیتاشیت‌ها', labelEn: 'Browse catalog & datasheets', groupFa: 'عمومی', groupEn: 'Public Access' },
  { id: 'quotes:request', labelFa: 'ثبت درخواست مشاوره و استعلام', labelEn: 'Submit quote inquiries', groupFa: 'عمومی', groupEn: 'Public Access' },
  { id: 'settings:system', labelFa: 'تنظیمات هسته سامانه', labelEn: 'System core configuration', groupFa: 'امنیت و دسترسی', groupEn: 'Identity & Access' },
];

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLES[role].permissions.includes(permission);
}

export interface PortalNavItem {
  id: PortalSection;
  labelFa: string;
  labelEn: string;
  requiredPermission?: Permission;
  allowedRoles?: UserRole[];
}

export const PORTAL_NAV_ITEMS: PortalNavItem[] = [
  { id: 'overview', labelFa: 'نمای کلی اتاق فرمان', labelEn: 'Control Overview' },
  { id: 'users', labelFa: 'مدیریت کاربران', labelEn: 'User Directory', requiredPermission: 'users:view' },
  { id: 'roles', labelFa: 'ماتریس نقش‌ها و دسترسی', labelEn: 'Roles & Permissions' },
  { id: 'projects', labelFa: 'پروژه‌های مهندسی', labelEn: 'Hardware Projects', requiredPermission: 'projects:view' },
  { id: 'workorders', labelFa: 'دستورات کار و QA', labelEn: 'Workshop & QA', allowedRoles: ['admin', 'manager', 'worker'] },
  { id: 'finance', labelFa: 'مالی و فاکتورها', labelEn: 'Finance & BOM Ledger', requiredPermission: 'finance:view' },
  { id: 'client_orders', labelFa: 'سفارش‌ها و گارانتی من', labelEn: 'My Orders & Devices', allowedRoles: ['admin', 'client'] },
  { id: 'catalog', labelFa: 'کاتالوگ و استعلام فنی', labelEn: 'Catalog & Datasheets', requiredPermission: 'catalog:view' },
  { id: 'audit', labelFa: 'گزارش رویدادها (Audit)', labelEn: 'Security Audit Log', requiredPermission: 'audit:view' },
  { id: 'profile', labelFa: 'حساب کاربری و امنیت', labelEn: 'Account & Security' },
];

export function getAccessibleNavItems(role: UserRole): PortalNavItem[] {
  return PORTAL_NAV_ITEMS.filter((item) => {
    if (item.allowedRoles && !item.allowedRoles.includes(role)) {
      return false;
    }
    if (item.requiredPermission && !hasPermission(role, item.requiredPermission)) {
      return false;
    }
    return true;
  });
}

// Pre-seeded realistic Oxide Tech accounts covering all 6 roles
export const SEED_USERS: UserAccount[] = [
  {
    id: 'usr-admin-01',
    fullNameFa: 'فائز برق‌آسا',
    fullNameEn: 'Faez Barghasa',
    email: 'admin@oxide-tech.com',
    password: 'oxide-admin',
    role: 'admin',
    departmentFa: 'مدیریت ارشد فناوری و هسته سیستم',
    departmentEn: 'CTO & Core Systems Architecture',
    employeeCode: 'OX-001',
    phone: '+98 935 5085 393',
    status: 'active',
    createdAt: '2026-01-10T08:00:00Z',
    lastLoginAt: '2026-12-14T08:30:00Z',
  },
  {
    id: 'usr-manager-01',
    fullNameFa: 'منیب مختاری',
    fullNameEn: 'Monib Mokhtari',
    email: 'manager@oxide-tech.com',
    password: 'oxide-manager',
    role: 'manager',
    departmentFa: 'مدیریت عملیات و طراحی سخت‌افزار',
    departmentEn: 'Hardware Operations & Production',
    employeeCode: 'OX-002',
    phone: '+98 912 3069 848',
    status: 'active',
    createdAt: '2026-01-10T08:15:00Z',
    lastLoginAt: '2026-12-14T07:45:00Z',
  },
  {
    id: 'usr-accountant-01',
    fullNameFa: 'مریم کاظمی',
    fullNameEn: 'Maryam Kazemi',
    email: 'finance@oxide-tech.com',
    password: 'oxide-finance',
    role: 'accountant',
    departmentFa: 'واحد مالی، بهای تمام‌شده BOM و قراردادها',
    departmentEn: 'Finance, BOM Costing & Contracts',
    employeeCode: 'OX-014',
    phone: '+98 912 4401 218',
    status: 'active',
    createdAt: '2026-02-04T09:00:00Z',
    lastLoginAt: '2026-12-13T16:20:00Z',
  },
  {
    id: 'usr-worker-01',
    fullNameFa: 'امیرحسین رضایی',
    fullNameEn: 'Amirhossein Rezaei',
    email: 'worker@oxide-tech.com',
    password: 'oxide-worker',
    role: 'worker',
    departmentFa: 'خط مونتاژ SMT و آزمایشگاه کالیبراسیون',
    departmentEn: 'SMT Assembly & Calibration Lab',
    employeeCode: 'OX-027',
    phone: '+98 919 8821 304',
    status: 'active',
    createdAt: '2026-03-18T10:30:00Z',
    lastLoginAt: '2026-12-14T06:50:00Z',
  },
  {
    id: 'usr-client-01',
    fullNameFa: 'دکتر سعید نوری (آزمایشگاه پارس‌مد)',
    fullNameEn: 'Dr. Saeed Nouri (ParsMed OEM)',
    email: 'client@parsmed-lab.ir',
    password: 'oxide-client',
    role: 'client',
    departmentFa: 'کارفرمای تجهیزات پزشکی و اتاق تمیز',
    departmentEn: 'Medical & Cleanroom Equipment OEM',
    employeeCode: 'CL-108',
    phone: '+98 912 7105 662',
    status: 'active',
    createdAt: '2026-05-11T11:00:00Z',
    lastLoginAt: '2026-12-12T14:15:00Z',
  },
  {
    id: 'usr-visitor-01',
    fullNameFa: 'کاربر مهمان',
    fullNameEn: 'Guest Visitor',
    email: 'visitor@oxide-tech.com',
    password: 'oxide-visitor',
    role: 'visitor',
    departmentFa: 'دسترسی عمومی و ارزیابی فنی',
    departmentEn: 'Public Evaluation Access',
    employeeCode: 'GS-000',
    status: 'active',
    createdAt: '2026-06-01T00:00:00Z',
  },
];
