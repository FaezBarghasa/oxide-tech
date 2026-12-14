import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { UserAccount, UserRole, AuditLogEntry, AccountStatus } from '../types/auth';
import { SEED_USERS, ROLES } from '../lib/rbac';

const USERS_STORAGE_KEY = 'oxide_tech_users_v1';
const SESSION_STORAGE_KEY = 'oxide_tech_session_v1';
const AUDIT_STORAGE_KEY = 'oxide_tech_audit_v1';

interface RegisterPayload {
  fullNameFa: string;
  fullNameEn: string;
  email: string;
  password: string;
  role: UserRole;
  departmentFa?: string;
  departmentEn?: string;
  phone?: string;
}

interface AuthResult {
  ok: boolean;
  errorFa?: string;
  errorEn?: string;
  user?: UserAccount;
}

interface AuthContextValue {
  currentUser: UserAccount | null;
  users: UserAccount[];
  auditLogs: AuditLogEntry[];
  loginWithCredentials: (email: string, password: string) => AuthResult;
  loginAsRole: (role: UserRole) => AuthResult;
  loginAsVisitor: () => AuthResult;
  registerAccount: (payload: RegisterPayload, autoSignIn?: boolean) => AuthResult;
  logout: () => void;
  updateUserRole: (userId: string, newRole: UserRole) => void;
  updateUserStatus: (userId: string, status: AccountStatus) => void;
  deleteUser: (userId: string) => void;
  updateCurrentProfile: (updates: Partial<Pick<UserAccount, 'fullNameFa' | 'fullNameEn' | 'departmentFa' | 'departmentEn' | 'phone' | 'password'>>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const INITIAL_AUDIT: AuditLogEntry[] = [
  {
    id: 'aud-01',
    timestamp: '2026-12-14T08:30:00Z',
    actorName: 'Faez Barghasa',
    actorRole: 'admin',
    actionFa: 'تنظیم ماتریس دسترسی ۶ نقشه RBAC',
    actionEn: 'Initialized 6-role RBAC permission matrix',
    target: 'system/rbac-core',
    severity: 'info',
  },
  {
    id: 'aud-02',
    timestamp: '2026-12-14T07:45:00Z',
    actorName: 'Monib Mokhtari',
    actorRole: 'manager',
    actionFa: 'تایید دستور کار مونتاژ برد هود لامینار #WO-408',
    actionEn: 'Approved Laminar Hood PCB batch #WO-408',
    target: 'workorders/WO-408',
    severity: 'info',
  },
  {
    id: 'aud-03',
    timestamp: '2026-12-13T16:20:00Z',
    actorName: 'Maryam Kazemi',
    actorRole: 'accountant',
    actionFa: 'ثبت پیش‌فاکتور قرارداد پارس‌مد #INV-2026-094',
    actionEn: 'Issued OEM invoice #INV-2026-094 for ParsMed',
    target: 'finance/INV-2026-094',
    severity: 'info',
  },
];

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<UserAccount[]>(() => {
    const stored = loadFromStorage<UserAccount[]>(USERS_STORAGE_KEY, SEED_USERS);
    return Array.isArray(stored) && stored.length > 0 ? stored : SEED_USERS;
  });

  const [currentUserId, setCurrentUserId] = useState<string | null>(() => {
    return loadFromStorage<string | null>(SESSION_STORAGE_KEY, null);
  });

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    return loadFromStorage<AuditLogEntry[]>(AUDIT_STORAGE_KEY, INITIAL_AUDIT);
  });

  useEffect(() => {
    try {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    } catch {
      // ignore quota errors
    }
  }, [users]);

  useEffect(() => {
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(currentUserId));
    } catch {
      // ignore quota errors
    }
  }, [currentUserId]);

  useEffect(() => {
    try {
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(auditLogs.slice(0, 60)));
    } catch {
      // ignore quota errors
    }
  }, [auditLogs]);

  const currentUser = users.find((u) => u.id === currentUserId) || null;

  const appendAudit = useCallback(
    (entry: Omit<AuditLogEntry, 'id' | 'timestamp'>) => {
      const next: AuditLogEntry = {
        ...entry,
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      };
      setAuditLogs((prev) => [next, ...prev].slice(0, 60));
    },
    []
  );

  const loginWithCredentials = useCallback(
    (email: string, password: string): AuthResult => {
      const normalized = email.trim().toLowerCase();
      const matched = users.find((u) => u.email.toLowerCase() === normalized);

      if (!matched || matched.password !== password) {
        return {
          ok: false,
          errorFa: 'ایمیل یا رمز عبور نامعتبر است.',
          errorEn: 'Invalid email address or password.',
        };
      }

      if (matched.status === 'suspended') {
        return {
          ok: false,
          errorFa: 'این حساب کاربری توسط مدیر سیستم مسدود شده است.',
          errorEn: 'This account has been suspended by an administrator.',
        };
      }

      const now = new Date().toISOString();
      setUsers((prev) =>
        prev.map((u) => (u.id === matched.id ? { ...u, lastLoginAt: now } : u))
      );
      setCurrentUserId(matched.id);
      appendAudit({
        actorName: matched.fullNameEn,
        actorRole: matched.role,
        actionFa: `ورود موفق با نقش ${ROLES[matched.role].shortFa}`,
        actionEn: `Signed in as ${ROLES[matched.role].titleEn}`,
        target: matched.email,
        severity: 'info',
      });
      return { ok: true, user: matched };
    },
    [users, appendAudit]
  );

  const loginAsRole = useCallback(
    (role: UserRole): AuthResult => {
      const matched = users.find((u) => u.role === role && u.status === 'active');
      if (!matched) {
        return {
          ok: false,
          errorFa: 'حساب فعالی برای این نقش یافت نشد.',
          errorEn: 'No active account found for this role.',
        };
      }
      const now = new Date().toISOString();
      setUsers((prev) =>
        prev.map((u) => (u.id === matched.id ? { ...u, lastLoginAt: now } : u))
      );
      setCurrentUserId(matched.id);
      appendAudit({
        actorName: matched.fullNameEn,
        actorRole: matched.role,
        actionFa: `ورود سریع به محیط نقش ${ROLES[matched.role].shortFa}`,
        actionEn: `Quick access sign-in as ${ROLES[matched.role].titleEn}`,
        target: matched.email,
        severity: 'info',
      });
      return { ok: true, user: matched };
    },
    [users, appendAudit]
  );

  const loginAsVisitor = useCallback((): AuthResult => {
    return loginAsRole('visitor');
  }, [loginAsRole]);

  const registerAccount = useCallback(
    (payload: RegisterPayload, autoSignIn = true): AuthResult => {
      const normalizedEmail = payload.email.trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return {
          ok: false,
          errorFa: 'لطفاً یک نشانی ایمیل معتبر وارد کنید.',
          errorEn: 'Please enter a valid email address.',
        };
      }
      if (payload.password.length < 6) {
        return {
          ok: false,
          errorFa: 'رمز عبور باید حداقل ۶ کاراکتر باشد.',
          errorEn: 'Password must be at least 6 characters.',
        };
      }
      if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
        return {
          ok: false,
          errorFa: 'کاربری با این ایمیل از قبل ثبت شده است.',
          errorEn: 'An account with this email already exists.',
        };
      }

      const roleDef = ROLES[payload.role];
      const prefixMap: Record<UserRole, string> = {
        admin: 'OX-ADM',
        manager: 'OX-MGR',
        accountant: 'OX-FIN',
        worker: 'OX-LAB',
        client: 'CL',
        visitor: 'GS',
      };

      const newUser: UserAccount = {
        id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fullNameFa: payload.fullNameFa.trim() || payload.fullNameEn.trim(),
        fullNameEn: payload.fullNameEn.trim() || payload.fullNameFa.trim(),
        email: normalizedEmail,
        password: payload.password,
        role: payload.role,
        departmentFa: payload.departmentFa?.trim() || roleDef.titleFa,
        departmentEn: payload.departmentEn?.trim() || roleDef.titleEn,
        employeeCode: `${prefixMap[payload.role]}-${String(users.length + 101).slice(-3)}`,
        phone: payload.phone?.trim(),
        status: 'active',
        createdAt: new Date().toISOString(),
        lastLoginAt: autoSignIn ? new Date().toISOString() : undefined,
      };

      setUsers((prev) => [newUser, ...prev]);
      if (autoSignIn) {
        setCurrentUserId(newUser.id);
      }
      appendAudit({
        actorName: currentUser?.fullNameEn || newUser.fullNameEn,
        actorRole: currentUser?.role || newUser.role,
        actionFa: `ایجاد حساب جدید با نقش ${roleDef.shortFa}`,
        actionEn: `Registered new ${roleDef.titleEn} account`,
        target: newUser.email,
        severity: newUser.role === 'admin' ? 'warning' : 'info',
      });
      return { ok: true, user: newUser };
    },
    [users, currentUser, appendAudit]
  );

  const logout = useCallback(() => {
    if (currentUser) {
      appendAudit({
        actorName: currentUser.fullNameEn,
        actorRole: currentUser.role,
        actionFa: 'خروج امن از پرتال',
        actionEn: 'Signed out of workspace session',
        target: currentUser.email,
        severity: 'info',
      });
    }
    setCurrentUserId(null);
  }, [currentUser, appendAudit]);

  const updateUserRole = useCallback(
    (userId: string, newRole: UserRole) => {
      const target = users.find((u) => u.id === userId);
      if (!target || target.role === newRole) return;
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u)));
      appendAudit({
        actorName: currentUser?.fullNameEn || 'System',
        actorRole: currentUser?.role || 'admin',
        actionFa: `تغییر نقش ${target.fullNameFa} به ${ROLES[newRole].shortFa}`,
        actionEn: `Changed role of ${target.fullNameEn} to ${ROLES[newRole].titleEn}`,
        target: target.email,
        severity: newRole === 'admin' ? 'critical' : 'warning',
      });
    },
    [users, currentUser, appendAudit]
  );

  const updateUserStatus = useCallback(
    (userId: string, status: AccountStatus) => {
      const target = users.find((u) => u.id === userId);
      if (!target) return;
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status } : u)));
      appendAudit({
        actorName: currentUser?.fullNameEn || 'System',
        actorRole: currentUser?.role || 'admin',
        actionFa: `تغییر وضعیت حساب ${target.fullNameFa} به ${status}`,
        actionEn: `Updated account status of ${target.fullNameEn} to ${status}`,
        target: target.email,
        severity: status === 'suspended' ? 'warning' : 'info',
      });
    },
    [users, currentUser, appendAudit]
  );

  const deleteUser = useCallback(
    (userId: string) => {
      const target = users.find((u) => u.id === userId);
      if (!target || target.id === currentUserId) return;
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      appendAudit({
        actorName: currentUser?.fullNameEn || 'System',
        actorRole: currentUser?.role || 'admin',
        actionFa: `حذف حساب کاربری ${target.fullNameFa}`,
        actionEn: `Removed account ${target.fullNameEn}`,
        target: target.email,
        severity: 'critical',
      });
    },
    [users, currentUser, currentUserId, appendAudit]
  );

  const updateCurrentProfile = useCallback(
    (
      updates: Partial<
        Pick<
          UserAccount,
          'fullNameFa' | 'fullNameEn' | 'departmentFa' | 'departmentEn' | 'phone' | 'password'
        >
      >
    ) => {
      if (!currentUserId) return;
      setUsers((prev) =>
        prev.map((u) => (u.id === currentUserId ? { ...u, ...updates } : u))
      );
      if (currentUser) {
        appendAudit({
          actorName: currentUser.fullNameEn,
          actorRole: currentUser.role,
          actionFa: 'به‌روزرسانی مشخصات پروفایل کاربری',
          actionEn: 'Updated account profile & credentials',
          target: currentUser.email,
          severity: 'info',
        });
      }
    },
    [currentUserId, currentUser, appendAudit]
  );

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        users,
        auditLogs,
        loginWithCredentials,
        loginAsRole,
        loginAsVisitor,
        registerAccount,
        logout,
        updateUserRole,
        updateUserStatus,
        deleteUser,
        updateCurrentProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
