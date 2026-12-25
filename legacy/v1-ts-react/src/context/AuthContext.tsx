import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import type {
  AccountStatus,
  AppRoute,
  Permission,
  UserAccount,
  UserRole,
  WebAuthnCredentialSummary,
} from '../types/auth';
import { ROLES, getRouteForRole, hasPermission } from '../lib/rbac';
import {
  clearSyncedTimerEvents,
  enqueueTimerEvent,
  getQueuedTimerEvents,
  type QueuedTimerEvent,
} from '../lib/timerSyncQueue';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface AdminCreateUserPayload {
  username: string;
  phone?: string;
  fullNameFa: string;
  fullNameEn: string;
  email?: string;
  password: string;
  role: UserRole;
  departmentFa?: string;
  departmentEn?: string;
  payType?: 'PIECE_RATE' | 'MONTHLY_SALARY' | 'HYBRID';
  monthlySalaryIrr?: number;
  assignedWorkstations?: string[];
  customPermissions?: Permission[] | null;
}

export interface AuthResult {
  ok: boolean;
  noPasskey?: boolean;
  errorFa?: string;
  errorEn?: string;
  user?: UserAccount;
  redirectRoute?: AppRoute;
}

export interface SmsSendResult {
  ok: boolean;
  phone?: string;
  expiresInSec?: number;
  delivered?: boolean;
  sandboxMode?: boolean;
  providerMessage?: string;
  devPreviewCode?: string;
  errorFa?: string;
  errorEn?: string;
}

interface BootstrapStatus {
  adminClaimRequired: boolean;
  passcodeConfigured: boolean;
  requireSmsVerification: boolean;
  allowWebAuthnBiometrics: boolean;
  smsGatewayConfigured: boolean;
  loading: boolean;
}

export interface ApiResponse<T> {
  ok: boolean;
  status: number;
  data?: T;
  noPasskey?: boolean;
  errorFa?: string;
  errorEn?: string;
}

interface AuthContextValue {
  currentUser: UserAccount | null;
  effectiveRole: UserRole | null;
  isAdminPreview: boolean;
  canSwitchPreviewRole: boolean;
  users: UserAccount[];
  webAuthnSupported: boolean;
  webAuthnCredentials: WebAuthnCredentialSummary[];
  bootstrapStatus: BootstrapStatus;
  authLoading: boolean;
  isOnline: boolean;
  pendingTimerCount: number;
  apiRequest: <T>(url: string, options?: RequestInit) => Promise<ApiResponse<T>>;
  fetchAuthedStream: (url: string, signal?: AbortSignal) => Promise<Response>;
  refreshBootstrapStatus: () => Promise<void>;
  refreshUsers: () => Promise<void>;
  refreshWebAuthnCredentials: () => Promise<void>;
  claimAdminPassword: (password: string, username?: string, phone?: string) => Promise<AuthResult>;
  loginWithCredentials: (identifier: string, password: string) => Promise<AuthResult>;
  loginWithPasskey: (identifier: string) => Promise<AuthResult>;
  sendSmsVerification: (phone?: string, lang?: 'fa' | 'en') => Promise<SmsSendResult>;
  verifySmsCode: (code: string) => Promise<AuthResult>;
  registerPasskey: (label?: string) => Promise<AuthResult>;
  deleteWebAuthnCredential: (id: string) => Promise<void>;
  switchAdminPreviewRole: (role: UserRole) => Promise<AuthResult>;
  createManagedUser: (payload: AdminCreateUserPayload) => Promise<AuthResult>;
  logout: () => Promise<void>;
  updateUserRole: (userId: string, newRole: UserRole) => Promise<AuthResult>;
  updateUserAccess: (userId: string, customPermissions: Permission[] | null) => Promise<AuthResult>;
  updateUserStatus: (userId: string, status: AccountStatus) => Promise<AuthResult>;
  setUserPassword: (userId: string, password: string) => Promise<AuthResult>;
  deleteUser: (userId: string) => Promise<AuthResult>;
  updateCurrentProfile: (
    updates: Partial<
      Pick<UserAccount, 'fullNameFa' | 'fullNameEn' | 'departmentFa' | 'departmentEn' | 'phone'>
    >
  ) => Promise<AuthResult>;
  queueAndSyncTimerEvent: (
    event: Omit<QueuedTimerEvent, 'clientEventId' | 'queuedAt'>
  ) => Promise<{ synced: boolean; queuedOffline: boolean }>;
  syncPendingTimers: () => Promise<number>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface ServerAuthPayload {
  token: string;
  user: UserAccount;
  effectiveRole: UserRole;
  isAdminPreview: boolean;
  redirectPath?: string;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Bearer session token stays strictly in React memory (never written to browser storage)
  const tokenRef = useRef<string | null>(null);
  const isOnline = useOnlineStatus();
  const webAuthnSupported =
    typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined';

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [effectiveRole, setEffectiveRole] = useState<UserRole | null>(null);
  const [isAdminPreview, setIsAdminPreview] = useState(false);

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [webAuthnCredentials, setWebAuthnCredentials] = useState<WebAuthnCredentialSummary[]>([]);
  const [authLoading, setAuthLoading] = useState(false);
  const [pendingTimerCount, setPendingTimerCount] = useState<number>(
    () => getQueuedTimerEvents().length
  );

  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatus>({
    adminClaimRequired: false,
    passcodeConfigured: false,
    requireSmsVerification: false,
    allowWebAuthnBiometrics: true,
    smsGatewayConfigured: false,
    loading: true,
  });

  const apiRequestWithToken = useCallback(
    async <T,>(
      url: string,
      options: RequestInit = {},
      overrideToken?: string | null
    ): Promise<ApiResponse<T>> => {
      const headers = new Headers(options.headers);
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      const token = overrideToken ?? tokenRef.current;
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      try {
        const res = await fetch(url, { ...options, headers });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            ok: false,
            status: res.status,
            noPasskey: Boolean(json.noPasskey),
            errorFa: json.errorFa || 'خطا در ارتباط با سرور',
            errorEn: json.errorEn || 'Server request failed',
          };
        }
        return { ok: true, status: res.status, data: json as T };
      } catch {
        return {
          ok: false,
          status: 0,
          errorFa: 'عدم دسترسی به سرور SQLite یا شبکه قطع است.',
          errorEn: 'Network offline or backend server unreachable.',
        };
      }
    },
    []
  );

  const fetchAuthedStream = useCallback(
    (url: string, signal?: AbortSignal): Promise<Response> => {
      const headers = new Headers({ Accept: 'text/event-stream' });
      const token = tokenRef.current;
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(url, { method: 'GET', headers, signal, cache: 'no-store' });
    },
    []
  );

  const apiRequest = useCallback(
    <T,>(url: string, options: RequestInit = {}) => apiRequestWithToken<T>(url, options),
    [apiRequestWithToken]
  );

  const refreshBootstrapStatus = useCallback(async () => {
    const res = await apiRequestWithToken<{
      adminClaimRequired: boolean;
      passcodeConfigured: boolean;
      requireSmsVerification?: boolean;
      allowWebAuthnBiometrics?: boolean;
      smsGatewayConfigured?: boolean;
    }>('/api/auth/bootstrap-status', { method: 'GET' });
    if (res.ok && res.data) {
      setBootstrapStatus({
        adminClaimRequired: res.data.adminClaimRequired,
        passcodeConfigured: res.data.passcodeConfigured,
        requireSmsVerification: Boolean(res.data.requireSmsVerification),
        allowWebAuthnBiometrics: res.data.allowWebAuthnBiometrics ?? true,
        smsGatewayConfigured: Boolean(res.data.smsGatewayConfigured),
        loading: false,
      });
    } else {
      setBootstrapStatus((prev) => ({ ...prev, loading: false }));
    }
  }, [apiRequestWithToken]);

  const refreshUsers = useCallback(
    async (roleOverride?: UserRole | null, tokenOverride?: string | null) => {
      const activeRole = roleOverride ?? effectiveRole;
      // Strict privacy: ONLY super_admin can fetch user directory
      if (activeRole !== 'super_admin' || !hasPermission(activeRole, 'users:view')) {
        setUsers([]);
        return;
      }
      const res = await apiRequestWithToken<{ users: UserAccount[] }>(
        '/api/users',
        { method: 'GET' },
        tokenOverride
      );
      if (res.ok && res.data) {
        setUsers(res.data.users);
      }
    },
    [apiRequestWithToken, effectiveRole]
  );

  const refreshWebAuthnCredentials = useCallback(
    async (tokenOverride?: string | null) => {
      if (!(tokenOverride ?? tokenRef.current)) {
        setWebAuthnCredentials([]);
        return;
      }
      const res = await apiRequestWithToken<{ credentials: WebAuthnCredentialSummary[] }>(
        '/api/webauthn/credentials',
        { method: 'GET' },
        tokenOverride
      );
      if (res.ok && res.data) {
        setWebAuthnCredentials(res.data.credentials);
      }
    },
    [apiRequestWithToken]
  );

  const syncPendingTimers = useCallback(async (): Promise<number> => {
    const queued = getQueuedTimerEvents();
    setPendingTimerCount(queued.length);
    if (!queued.length || !tokenRef.current) return 0;

    const res = await apiRequestWithToken<{ ok: boolean; syncedIds: string[] }>(
      '/api/workshop/timers/sync',
      {
        method: 'POST',
        body: JSON.stringify({ events: queued }),
      }
    );

    if (res.ok && res.data?.syncedIds) {
      const remaining = clearSyncedTimerEvents(res.data.syncedIds);
      setPendingTimerCount(remaining.length);
      return res.data.syncedIds.length;
    }
    return 0;
  }, [apiRequestWithToken]);

  const queueAndSyncTimerEvent = useCallback(
    async (event: Omit<QueuedTimerEvent, 'clientEventId' | 'queuedAt'>) => {
      const queuedEvent: QueuedTimerEvent = {
        ...event,
        clientEventId: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        queuedAt: new Date().toISOString(),
      };
      const updatedQueue = enqueueTimerEvent(queuedEvent);
      setPendingTimerCount(updatedQueue.length);

      if (!navigator.onLine || !tokenRef.current) {
        return { synced: false, queuedOffline: true };
      }

      const syncedCount = await syncPendingTimers();
      return {
        synced: syncedCount > 0,
        queuedOffline: syncedCount === 0,
      };
    },
    [syncPendingTimers]
  );

  const applySession = useCallback(
    async (payload: ServerAuthPayload): Promise<AppRoute> => {
      tokenRef.current = payload.token;
      setCurrentUser(payload.user);
      setEffectiveRole(payload.effectiveRole);
      setIsAdminPreview(payload.isAdminPreview);
      await Promise.all([
        refreshUsers(payload.effectiveRole, payload.token),
        refreshWebAuthnCredentials(payload.token),
      ]);
      if (navigator.onLine) {
        void syncPendingTimers();
      }
      return getRouteForRole(payload.effectiveRole);
    },
    [refreshUsers, refreshWebAuthnCredentials, syncPendingTimers]
  );

  useEffect(() => {
    refreshBootstrapStatus();
  }, [refreshBootstrapStatus]);

  useEffect(() => {
    if (isOnline && currentUser && pendingTimerCount > 0) {
      void syncPendingTimers();
    }
  }, [isOnline, currentUser, pendingTimerCount, syncPendingTimers]);

  const claimAdminPassword = useCallback(
    async (password: string, username?: string, phone?: string): Promise<AuthResult> => {
      setAuthLoading(true);
      try {
        const res = await apiRequestWithToken<ServerAuthPayload>('/api/auth/bootstrap-admin', {
          method: 'POST',
          body: JSON.stringify({ password, username, phone }),
        });
        if (!res.ok || !res.data) {
          return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
        }
        const redirectRoute = await applySession(res.data);
        await refreshBootstrapStatus();
        return { ok: true, user: res.data.user, redirectRoute };
      } finally {
        setAuthLoading(false);
      }
    },
    [apiRequestWithToken, applySession, refreshBootstrapStatus]
  );

  const loginWithCredentials = useCallback(
    async (identifier: string, password: string): Promise<AuthResult> => {
      setAuthLoading(true);
      try {
        const res = await apiRequestWithToken<ServerAuthPayload>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier, password }),
        });
        if (!res.ok || !res.data) {
          return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
        }
        const redirectRoute = await applySession(res.data);
        return { ok: true, user: res.data.user, redirectRoute };
      } finally {
        setAuthLoading(false);
      }
    },
    [apiRequestWithToken, applySession]
  );

  const loginWithPasskey = useCallback(
    async (identifier: string): Promise<AuthResult> => {
      if (!webAuthnSupported) {
        return {
          ok: false,
          errorFa: 'مرورگر یا دستگاه فعلی از احراز هویت بیومتریک WebAuthn پشتیبانی نمی‌کند.',
          errorEn: 'WebAuthn biometric authentication is not supported in this browser.',
        };
      }
      setAuthLoading(true);
      try {
        const optRes = await apiRequestWithToken<{
          challengeId: string;
          options: PublicKeyCredentialRequestOptionsJSON;
        }>('/api/webauthn/authenticate/options', {
          method: 'POST',
          body: JSON.stringify({ identifier }),
        });

        if (!optRes.ok || !optRes.data) {
          return {
            ok: false,
            noPasskey: optRes.noPasskey,
            errorFa: optRes.errorFa,
            errorEn: optRes.errorEn,
          };
        }

        const { startAuthentication } = await import('@simplewebauthn/browser');
        const assertion = await startAuthentication({ optionsJSON: optRes.data.options });

        const verifyRes = await apiRequestWithToken<ServerAuthPayload>(
          '/api/webauthn/authenticate/verify',
          {
            method: 'POST',
            body: JSON.stringify({
              challengeId: optRes.data.challengeId,
              response: assertion,
            }),
          }
        );

        if (!verifyRes.ok || !verifyRes.data) {
          return {
            ok: false,
            errorFa: verifyRes.errorFa,
            errorEn: verifyRes.errorEn,
          };
        }

        const redirectRoute = await applySession(verifyRes.data);
        return { ok: true, user: verifyRes.data.user, redirectRoute };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Biometric prompt cancelled';
        return {
          ok: false,
          errorFa: `فرآیند اثر انگشت / FaceID لغو شد یا با خطا مواجه گردید (${msg}).`,
          errorEn: `Biometric verification cancelled or failed: ${msg}`,
        };
      } finally {
        setAuthLoading(false);
      }
    },
    [apiRequestWithToken, applySession, webAuthnSupported]
  );

  const sendSmsVerification = useCallback(
    async (phone?: string, lang: 'fa' | 'en' = 'fa'): Promise<SmsSendResult> => {
      const res = await apiRequestWithToken<{
        ok: boolean;
        phone: string;
        expiresInSec: number;
        delivered: boolean;
        sandboxMode: boolean;
        providerMessage: string;
        devPreviewCode?: string;
      }>('/api/auth/sms/send', {
        method: 'POST',
        body: JSON.stringify({ phone, lang }),
      });

      if (!res.ok || !res.data) {
        return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
      }

      return {
        ok: true,
        phone: res.data.phone,
        expiresInSec: res.data.expiresInSec,
        delivered: res.data.delivered,
        sandboxMode: res.data.sandboxMode,
        providerMessage: res.data.providerMessage,
        devPreviewCode: res.data.devPreviewCode,
      };
    },
    [apiRequestWithToken]
  );

  const verifySmsCode = useCallback(
    async (code: string): Promise<AuthResult> => {
      const res = await apiRequestWithToken<{ ok: boolean; user: UserAccount }>(
        '/api/auth/sms/verify',
        {
          method: 'POST',
          body: JSON.stringify({ code }),
        }
      );
      if (!res.ok || !res.data) {
        return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
      }
      setCurrentUser(res.data.user);
      return { ok: true, user: res.data.user };
    },
    [apiRequestWithToken]
  );

  const registerPasskey = useCallback(
    async (label = 'Phone Biometric (Fingerprint / FaceID)'): Promise<AuthResult> => {
      if (!webAuthnSupported) {
        return {
          ok: false,
          errorFa: 'این مرورگر از ثبت کلید بیومتریک WebAuthn پشتیبانی نمی‌کند.',
          errorEn: 'WebAuthn passkey enrollment is not supported on this device.',
        };
      }
      setAuthLoading(true);
      try {
        const optRes = await apiRequestWithToken<{
          challengeId: string;
          options: PublicKeyCredentialCreationOptionsJSON;
        }>('/api/webauthn/register/options', {
          method: 'POST',
        });

        if (!optRes.ok || !optRes.data) {
          return { ok: false, errorFa: optRes.errorFa, errorEn: optRes.errorEn };
        }

        const { startRegistration } = await import('@simplewebauthn/browser');
        const attestation = await startRegistration({ optionsJSON: optRes.data.options });

        const verifyRes = await apiRequestWithToken<{ verified: boolean; user: UserAccount }>(
          '/api/webauthn/register/verify',
          {
            method: 'POST',
            body: JSON.stringify({
              challengeId: optRes.data.challengeId,
              label,
              response: attestation,
            }),
          }
        );

        if (!verifyRes.ok || !verifyRes.data) {
          return { ok: false, errorFa: verifyRes.errorFa, errorEn: verifyRes.errorEn };
        }

        setCurrentUser(verifyRes.data.user);
        await refreshWebAuthnCredentials();
        return { ok: true, user: verifyRes.data.user };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Passkey registration cancelled';
        return {
          ok: false,
          errorFa: `ثبت اثر انگشت / FaceID تکمیل نشد (${msg}).`,
          errorEn: `Biometric enrollment failed: ${msg}`,
        };
      } finally {
        setAuthLoading(false);
      }
    },
    [apiRequestWithToken, refreshWebAuthnCredentials, webAuthnSupported]
  );

  const deleteWebAuthnCredential = useCallback(
    async (id: string) => {
      await apiRequestWithToken(`/api/webauthn/credentials/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await refreshWebAuthnCredentials();
    },
    [apiRequestWithToken, refreshWebAuthnCredentials]
  );

  const switchAdminPreviewRole = useCallback(
    async (role: UserRole): Promise<AuthResult> => {
      setAuthLoading(true);
      try {
        const res = await apiRequestWithToken<ServerAuthPayload>('/api/auth/preview-role', {
          method: 'POST',
          body: JSON.stringify({ role }),
        });
        if (!res.ok || !res.data) {
          return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
        }
        const redirectRoute = await applySession(res.data);
        return { ok: true, user: res.data.user, redirectRoute };
      } finally {
        setAuthLoading(false);
      }
    },
    [apiRequestWithToken, applySession]
  );

  const createManagedUser = useCallback(
    async (payload: AdminCreateUserPayload): Promise<AuthResult> => {
      const res = await apiRequestWithToken<{ user: UserAccount }>('/api/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok || !res.data) {
        return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
      }
      await refreshUsers();
      return { ok: true, user: res.data.user };
    },
    [apiRequestWithToken, refreshUsers]
  );

  const logout = useCallback(async () => {
    if (tokenRef.current) {
      await apiRequestWithToken('/api/auth/logout', { method: 'POST' });
    }
    tokenRef.current = null;
    setCurrentUser(null);
    setEffectiveRole(null);
    setIsAdminPreview(false);
    setUsers([]);
    setWebAuthnCredentials([]);
  }, [apiRequestWithToken]);

  const updateUserRole = useCallback(
    async (userId: string, newRole: UserRole): Promise<AuthResult> => {
      const res = await apiRequestWithToken<{ user: UserAccount }>(`/api/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: newRole }),
      });
      if (!res.ok || !res.data) {
        return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
      }
      await refreshUsers();
      return { ok: true, user: res.data.user };
    },
    [apiRequestWithToken, refreshUsers]
  );

  const updateUserAccess = useCallback(
    async (userId: string, customPermissions: Permission[] | null): Promise<AuthResult> => {
      const res = await apiRequestWithToken<{ user: UserAccount }>(`/api/users/${userId}/access`, {
        method: 'PATCH',
        body: JSON.stringify({ customPermissions }),
      });
      if (!res.ok || !res.data) {
        return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
      }
      await refreshUsers();
      return { ok: true, user: res.data.user };
    },
    [apiRequestWithToken, refreshUsers]
  );

  const updateUserStatus = useCallback(
    async (userId: string, status: AccountStatus): Promise<AuthResult> => {
      const res = await apiRequestWithToken<{ user: UserAccount }>(`/api/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok || !res.data) {
        return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
      }
      await refreshUsers();
      return { ok: true, user: res.data.user };
    },
    [apiRequestWithToken, refreshUsers]
  );

  const setUserPassword = useCallback(
    async (userId: string, password: string): Promise<AuthResult> => {
      const res = await apiRequestWithToken<{ user: UserAccount }>(
        `/api/users/${userId}/password`,
        {
          method: 'PATCH',
          body: JSON.stringify({ password }),
        }
      );
      if (!res.ok || !res.data) {
        return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
      }
      await refreshUsers();
      return { ok: true, user: res.data.user };
    },
    [apiRequestWithToken, refreshUsers]
  );

  const deleteUser = useCallback(
    async (userId: string): Promise<AuthResult> => {
      const res = await apiRequestWithToken<{ ok: boolean }>(`/api/users/${userId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
      }
      await refreshUsers();
      return { ok: true };
    },
    [apiRequestWithToken, refreshUsers]
  );

  const updateCurrentProfile = useCallback(
    async (
      updates: Partial<
        Pick<UserAccount, 'fullNameFa' | 'fullNameEn' | 'departmentFa' | 'departmentEn' | 'phone'>
      >
    ): Promise<AuthResult> => {
      const res = await apiRequestWithToken<{ user: UserAccount }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      if (!res.ok || !res.data) {
        return { ok: false, errorFa: res.errorFa, errorEn: res.errorEn };
      }
      setCurrentUser(res.data.user);
      return { ok: true, user: res.data.user };
    },
    [apiRequestWithToken]
  );

  const canSwitchPreviewRole = Boolean(
    currentUser && (effectiveRole === 'super_admin' || isAdminPreview)
  );

  const effectiveUser: UserAccount | null = currentUser
    ? effectiveRole && effectiveRole !== currentUser.role
      ? {
          ...currentUser,
          role: effectiveRole,
          departmentFa: ROLES[effectiveRole].titleFa,
          departmentEn: ROLES[effectiveRole].titleEn,
        }
      : currentUser
    : null;

  return (
    <AuthContext.Provider
      value={{
        currentUser: effectiveUser,
        effectiveRole,
        isAdminPreview,
        canSwitchPreviewRole,
        users,
        webAuthnSupported,
        webAuthnCredentials,
        bootstrapStatus,
        authLoading,
        isOnline,
        pendingTimerCount,
        apiRequest,
        fetchAuthedStream,
        refreshBootstrapStatus,
        refreshUsers: () => refreshUsers(),
        refreshWebAuthnCredentials: () => refreshWebAuthnCredentials(),
        claimAdminPassword,
        loginWithCredentials,
        loginWithPasskey,
        sendSmsVerification,
        verifySmsCode,
        registerPasskey,
        deleteWebAuthnCredential,
        switchAdminPreviewRole,
        createManagedUser,
        logout,
        updateUserRole,
        updateUserAccess,
        updateUserStatus,
        setUserPassword,
        deleteUser,
        updateCurrentProfile,
        queueAndSyncTimerEvent,
        syncPendingTimers,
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
