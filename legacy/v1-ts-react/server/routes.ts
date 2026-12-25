import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import {
  db,
  getDbGeneration,
  getSurrealConfigSummary,
  getRuntimeIntegrationConfig,
  getSystemSettingBool,
  getSystemSettingNum,
  insertAuditLog,
  isSurrealReady,
  mapUserRow,
  runThresholdPurchaseWorker,
} from './db.ts';
import type { UserRow } from './db.ts';
import { mountErpRoutes } from './erpRoutes.ts';
import { mountPricingRoutes } from './routes/pricing.routes.ts';
import { mountCmsRoutes } from './routes/cms.routes.ts';
import { mountCartRoutes } from './routes/cart.routes.ts';
import {
  generateSessionToken,
  generateSmsOtpCode,
  hashOtpCode,
  hashPassword,
  hashPasswordAsync,
  hashSessionToken,
  isValidPermission,
  isValidPhoneNumber,
  isValidRole,
  normalizePhone,
  normalizeUsername,
  userHasPermission,
  verifyOtpCode,
  verifyPasscodeConstantTime,
  verifyPassword,
  verifyPasswordAsync,
} from './security.ts';
import crypto from 'node:crypto';
import { dispatchSmsOtp } from './sms.ts';
import {
  createRateLimiter,
  sanitizeHostHeader,
  sanitizeProtoHeader,
} from './securityMiddleware.ts';
import type { Permission, UserAccount, UserRole } from '../src/types/auth.ts';

const DUMMY_SCRYPT_HASH = hashPassword('oxide-timing-defense-constant-work-v1');

const loginRateLimiter = createRateLimiter({
  bucket: 'auth-login',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
});

const bootstrapRateLimiter = createRateLimiter({
  bucket: 'auth-bootstrap',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
});

const smsVerifyRateLimiter = createRateLimiter({
  bucket: 'auth-sms-verify',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
});

const webAuthnRateLimiter = createRateLimiter({
  bucket: 'webauthn-auth',
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
});

interface AuthContext {
  tokenHash: string;
  user: UserAccount;
  effectiveRole: UserRole;
  impersonatorId: string | null;
  isAdminPreview: boolean;
}

interface AuthedRequest extends Request {
  auth?: AuthContext;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const CHALLENGE_TTL_MS = 1000 * 60 * 5; // 5 minutes
const RP_NAME = 'Oxide Tech Industrial OS';

function getWorkspacePathForRole(role: UserRole): string {
  switch (role) {
    case 'super_admin':
      return '/executive';
    case 'operations':
    case 'accountant':
      return '/ops';
    case 'worker':
      return '/workbench';
    case 'vip_client':
    case 'visitor':
      return '/vip-portal';
  }
}

export function getWebAuthnRpInfo(req: Request): { rpID: string; expectedOrigins: string[] } {
  const hostHeader =
    sanitizeHostHeader(req.get('x-forwarded-host') || req.get('host')) || 'localhost:3000';
  const hostname = hostHeader.split(':')[0].toLowerCase();
  const rpID = /^[a-z0-9.-]+$/.test(hostname) ? hostname : 'localhost';
  const proto = sanitizeProtoHeader(req.get('x-forwarded-proto') || req.protocol);
  const expectedOrigins = new Set<string>();
  // Derive expected origins strictly from server-authoritative Host / APP_URL (never trust req.get('origin'))
  expectedOrigins.add(`${proto}://${hostHeader}`);
  expectedOrigins.add(`https://${hostHeader}`);
  expectedOrigins.add(`http://${hostHeader}`);
  const configuredAppUrl = process.env.APP_URL?.trim();
  if (configuredAppUrl) {
    try {
      const parsedAppUrl = new URL(configuredAppUrl);
      if (parsedAppUrl.protocol === 'https:' || parsedAppUrl.protocol === 'http:') {
        expectedOrigins.add(parsedAppUrl.origin);
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }
  return { rpID, expectedOrigins: Array.from(expectedOrigins) };
}

function createSession(
  userId: string,
  effectiveRole: UserRole,
  impersonatorId: string | null = null
): string {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const ttlHours = Math.max(1, Math.min(168, getSystemSettingNum('session_ttl_hours', 12)));
  const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, effective_role, impersonator_id, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(tokenHash, userId, effectiveRole, impersonatorId, now.toISOString(), expiresAt);

  return token;
}

function getBearerToken(req: Request): string | null {
  const header = req.header('authorization');
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) return null;
  return token.trim();
}

const MAX_AUTH_CACHE = 2048;
const authSessionCache = new Map<
  string,
  { auth: AuthContext; expiresAtMs: number; gen: number }
>();
let authCacheGen = -1;

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ errorFa: 'احراز هویت الزامی است.', errorEn: 'Authentication required.' });
    return;
  }

  const tokenHash = hashSessionToken(token);
  const currentGen = getDbGeneration();
  const nowMs = Date.now();

  if (authCacheGen !== currentGen) {
    authSessionCache.clear();
    authCacheGen = currentGen;
  } else {
    const cached = authSessionCache.get(tokenHash);
    if (cached && cached.gen === currentGen && cached.expiresAtMs > nowMs) {
      req.auth = cached.auth;
      next();
      return;
    }
  }

  const row = db
    .prepare(
      `SELECT s.token_hash, s.user_id, s.effective_role, s.impersonator_id, s.expires_at,
              u.id, u.username, u.full_name_fa, u.full_name_en, u.email, u.password_hash, u.role,
              u.department_fa, u.department_en, u.employee_code, u.phone, u.phone_verified,
              u.custom_permissions_json, u.status, u.created_at, u.last_login_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | (UserRow & {
        token_hash: string;
        user_id: string;
        effective_role: UserRole;
        impersonator_id: string | null;
        expires_at: string;
      })
    | undefined;

  if (!row) {
    res.status(401).json({ errorFa: 'نشست کاربری نامعتبر یا منقضی شده است.', errorEn: 'Invalid or expired session.' });
    return;
  }

  const expiresAtMs = new Date(row.expires_at).getTime();
  if (expiresAtMs <= nowMs) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    res.status(401).json({ errorFa: 'نشست شما منقضی شده است.', errorEn: 'Session expired.' });
    return;
  }

  if (row.status === 'suspended') {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
    res.status(403).json({ errorFa: 'حساب کاربری مسدود شده است.', errorEn: 'Account is suspended.' });
    return;
  }

  let effectiveRole = row.role;
  let isAdminPreview = false;

  if (row.impersonator_id) {
    const adminRow = db
      .prepare('SELECT id, role, status FROM users WHERE id = ?')
      .get(row.impersonator_id) as { id: string; role: UserRole; status: string } | undefined;
    if (adminRow && adminRow.role === 'super_admin' && adminRow.status === 'active') {
      effectiveRole = row.effective_role;
      isAdminPreview = effectiveRole !== 'super_admin';
    }
  }

  const authCtx: AuthContext = {
    tokenHash: row.token_hash,
    user: mapUserRow(row),
    effectiveRole,
    impersonatorId: row.impersonator_id,
    isAdminPreview,
  };

  if (authSessionCache.size >= MAX_AUTH_CACHE) {
    const oldest = authSessionCache.keys().next().value;
    if (oldest !== undefined) authSessionCache.delete(oldest);
  }
  authSessionCache.set(tokenHash, { auth: authCtx, expiresAtMs, gen: currentGen });

  req.auth = authCtx;
  next();
}

function requirePermission(permission: Permission) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const checkPermission = () => {
      if (!req.auth) {
        res.status(401).json({ errorFa: 'احراز هویت الزامی است.', errorEn: 'Authentication required.' });
        return;
      }
      if (!userHasPermission(req.auth.effectiveRole, req.auth.user.customPermissions, permission)) {
        res.status(403).json({
          errorFa: 'شما مجوز لازم برای دسترسی به این بخش را ندارید.',
          errorEn: 'Insufficient role clearance for this protected resource.',
        });
        return;
      }
      next();
    };

    if (!req.auth) {
      requireAuth(req, res, checkPermission);
      return;
    }
    checkPermission();
  };
}

function findUserByIdentifier(rawIdentifier: string): UserRow | undefined {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  const normalizedPhone = normalizePhone(trimmed);

  const byDirect = db
    .prepare(
      `SELECT * FROM users
       WHERE lower(username) = ?
          OR lower(email) = ?
          OR lower(employee_code) = ?
          OR (? != '' AND replace(replace(replace(coalesce(phone,''), ' ', ''), '-', ''), '(', '') = ?)
       LIMIT 1`
    )
    .get(lower, lower, lower, normalizedPhone, normalizedPhone) as unknown as UserRow | undefined;

  if (byDirect) return byDirect;

  if (normalizedPhone) {
    const allWithPhone = db
      .prepare('SELECT * FROM users WHERE phone IS NOT NULL')
      .all() as unknown as UserRow[];
    return allWithPhone.find((u) => normalizePhone(u.phone) === normalizedPhone);
  }
  return undefined;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function scheduleHybridProductionOrder(params: {
  clientUserId: string | null;
  clientName: string;
  kitId: string;
  qty: number;
  isCustomBoard: boolean;
  scrapPct: number;
  actorName: string;
  actorRole: UserRole;
}) {
  const kit = db.prepare('SELECT * FROM kits WHERE id = ?').get(params.kitId) as
    | {
        id: string;
        name_fa: string;
        name_en: string;
        sub_assembly_stock: number;
        approved_price_toman: number;
      }
    | undefined;

  if (!kit) {
    throw new Error('KIT_NOT_FOUND');
  }

  const orderId = `ORD-${Date.now().toString().slice(-5)}`;
  const now = new Date().toISOString();
  const canFulfillFromBuffer = !params.isCustomBoard && kit.sub_assembly_stock >= params.qty;
  const mode = canFulfillFromBuffer ? 'MTS_BUFFER' : 'MTO_CASCADE';
  const clampedScrap = Math.min(5, Math.max(1, params.scrapPct || 2.5));

  db.exec('BEGIN IMMEDIATE');
  try {
    if (canFulfillFromBuffer) {
      db.prepare('UPDATE kits SET sub_assembly_stock = sub_assembly_stock - ?, updated_at = ? WHERE id = ?').run(
        params.qty,
        now,
        kit.id
      );
    } else {
      const remainingToBuild = params.isCustomBoard
        ? params.qty
        : Math.max(0, params.qty - kit.sub_assembly_stock);
      if (!params.isCustomBoard && kit.sub_assembly_stock > 0) {
        db.prepare('UPDATE kits SET sub_assembly_stock = 0, updated_at = ? WHERE id = ?').run(
          now,
          kit.id
        );
      }

      // Cascade raw BOM component demand to Stores inflated by 1%-5% scrap allowance
      const activeBom = db
        .prepare('SELECT id FROM bom_revisions WHERE kit_id = ? AND is_active = 1 LIMIT 1')
        .get(kit.id) as { id: string } | undefined;

      if (activeBom && remainingToBuild > 0) {
        const bomItems = db
          .prepare('SELECT matched_part_code, quantity FROM bom_items WHERE revision_id = ? AND matched_part_code IS NOT NULL')
          .all(activeBom.id) as unknown as Array<{ matched_part_code: string; quantity: number }>;

        for (const item of bomItems) {
          const requiredQty = Math.ceil(
            remainingToBuild * item.quantity * (1 + clampedScrap / 100)
          );
          db.prepare(
            `UPDATE stores_parts
             SET stock_qty = MAX(0, stock_qty - ?), updated_at = ?
             WHERE part_code = ?`
          ).run(requiredQty, now, item.matched_part_code);
        }
      }
    }

    const statusText =
      mode === 'MTS_BUFFER'
        ? 'Final Kit Assembly Scheduled (Sub-Assembly Buffer)'
        : `Raw BOM Cascaded to Stores (+${clampedScrap}% Scrap Allowance)`;

    const totalIrr = kit.approved_price_toman * 10 * params.qty;
    const depositDueAt = new Date(Date.now() + 5 * 86400000).toISOString();
    const deliveryDueAt = new Date(Date.now() + 12 * 86400000).toISOString();

    db.prepare(
      `INSERT INTO production_orders (
        id, client_user_id, client_name, kit_id, qty, is_custom_board, mode, scrap_allowance_pct,
        variant_spec, total_irr, prepayment_pct, deposit_paid, balance_paid,
        deposit_due_at, delivery_due_at, sla_state, store_credit_irr, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 50, 0, 0, ?, ?, 'AWAITING_DEPOSIT', 0, ?, ?)`
    ).run(
      orderId,
      params.clientUserId,
      params.clientName,
      kit.id,
      params.qty,
      params.isCustomBoard ? 1 : 0,
      mode,
      mode === 'MTS_BUFFER' ? 0 : clampedScrap,
      'Standard Option B Spec',
      totalIrr,
      depositDueAt,
      deliveryDueAt,
      statusText,
      now
    );

    const alertsCreated = runThresholdPurchaseWorker();
    db.exec('COMMIT');

    insertAuditLog({
      actorName: params.actorName,
      actorRole: params.actorRole,
      actionFa: `ثبت سفارش ${params.qty} عددی ${kit.name_fa} (${mode})`,
      actionEn: `Scheduled ${params.qty}x ${kit.name_en} via ${mode}${alertsCreated > 0 ? ` (${alertsCreated} pack alerts)` : ''}`,
      target: `orders/${orderId}`,
      severity: alertsCreated > 0 ? 'warning' : 'info',
    });

    return { orderId, mode, alertsCreated, statusText };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function createApiRouter() {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    const cfg = getSurrealConfigSummary();
    res.json({
      ok: true,
      engine: 'surrealdb',
      mode: cfg.mode,
      namespace: cfg.namespace,
      database: cfg.database,
      connected: isSurrealReady(),
      timestamp: new Date().toISOString(),
    });
  });

  // ------------------------------------------------------------------
  // 1. AUTHENTICATION, FIRST-RUN ADMIN CLAIM & WEBAUTHN BIOMETRICS
  // ------------------------------------------------------------------
  router.get('/auth/bootstrap-status', (_req, res) => {
    const passcodeConfigured = Boolean(process.env.OXIDE_ADMIN_PASSCODE?.trim());
    const adminRow = db
      .prepare("SELECT password_hash FROM users WHERE role = 'super_admin' ORDER BY created_at ASC LIMIT 1")
      .get() as { password_hash: string | null } | undefined;

    const adminClaimRequired = !passcodeConfigured && Boolean(adminRow && !adminRow.password_hash);
    const requireSmsVerification = getSystemSettingBool('require_sms_verification', false);
    const allowWebAuthnBiometrics = getSystemSettingBool('allow_webauthn_biometrics', true);
    const cfg = getRuntimeIntegrationConfig();
    const smsGatewayConfigured = Boolean(cfg.smsProviderUrl && cfg.smsApiKey);
    res.json({
      adminClaimRequired,
      passcodeConfigured,
      requireSmsVerification,
      allowWebAuthnBiometrics,
      smsGatewayConfigured,
    });
  });

  router.post('/auth/bootstrap-admin', bootstrapRateLimiter, async (req, res) => {
    if (process.env.OXIDE_ADMIN_PASSCODE?.trim()) {
      res.status(409).json({
        errorFa: 'گذرواژه مدیر کل از طریق متغیر محیطی سرور تنظیم شده است.',
        errorEn: 'Super Admin passcode is already configured via server environment.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rawUsername = typeof req.body?.username === 'string' ? normalizeUsername(req.body.username) : '';
    const rawPhone = typeof req.body?.phone === 'string' ? normalizePhone(req.body.phone) : '';

    if (password.length < 8) {
      res.status(400).json({
        errorFa: 'رمز عبور مدیر کل باید حداقل ۸ کاراکتر باشد.',
        errorEn: 'Super Admin password must be at least 8 characters.',
      });
      return;
    }
    if (rawPhone && !isValidPhoneNumber(rawPhone)) {
      res.status(400).json({
        errorFa: 'فرمت شماره موبایل معتبر نیست (مثال: 09123456789).',
        errorEn: 'Invalid phone number format (e.g. +989123456789 or 09123456789).',
      });
      return;
    }

    try {
      // Offload scrypt derivation to libuv worker thread BEFORE opening SQLite write transaction
      const hashed = await hashPasswordAsync(password);

      db.exec('BEGIN IMMEDIATE');
      const adminRow = db
        .prepare("SELECT * FROM users WHERE role = 'super_admin' ORDER BY created_at ASC LIMIT 1")
        .get() as unknown as UserRow | undefined;

      if (!adminRow || adminRow.password_hash) {
        db.exec('ROLLBACK');
        res.status(409).json({
          errorFa: 'حساب مدیر کل قبلاً فعال شده است.',
          errorEn: 'Super Admin credentials have already been claimed.',
        });
        return;
      }

      const now = new Date().toISOString();
      const nextUsername = rawUsername.length >= 3 ? rawUsername : adminRow.username || 'fateh';
      const nextPhone = rawPhone || adminRow.phone;

      db.prepare(
        'UPDATE users SET username = ?, phone = ?, password_hash = ?, last_login_at = ? WHERE id = ?'
      ).run(nextUsername, nextPhone, hashed, now, adminRow.id);
      db.exec('COMMIT');

      const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(adminRow.id) as unknown as UserRow;
      const user = mapUserRow(updated);
      const token = createSession(user.id, 'super_admin', null);

      insertAuditLog({
        actorName: user.fullNameEn,
        actorRole: 'super_admin',
        actionFa: 'تنظیم اولیه رمز عبور مدیر کل و قفل مسیر راه‌اندازی',
        actionEn: 'Claimed Super Admin credentials and locked bootstrap route',
        target: user.username,
        severity: 'warning',
      });

      res.json({
        token,
        user,
        effectiveRole: 'super_admin' as UserRole,
        isAdminPreview: false,
        redirectPath: getWorkspacePathForRole('super_admin'),
      });
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({
        errorFa: 'خطا در فعال‌سازی حساب مدیر کل.',
        errorEn: 'Failed to claim Super Admin credentials.',
      });
    }
  });

  // Login using Username OR Phone Number (or Email) + Password
  router.post('/auth/login', loginRateLimiter, async (req, res) => {
    const identifier =
      typeof req.body?.identifier === 'string'
        ? req.body.identifier.trim()
        : typeof req.body?.email === 'string'
        ? req.body.email.trim()
        : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password || identifier.length > 160 || password.length > 256) {
      res.status(400).json({
        errorFa: 'نام کاربری یا شماره موبایل و رمز عبور الزامی هستند.',
        errorEn: 'Username or phone number and password are required.',
      });
      return;
    }

    const row = findUserByIdentifier(identifier);
    const envPasscode = process.env.OXIDE_ADMIN_PASSCODE?.trim();

    if (!row) {
      // Non-blocking constant-work timing defense to prevent user enumeration without stalling the event loop
      await verifyPasswordAsync(password, DUMMY_SCRYPT_HASH);
      res.status(401).json({
        errorFa: 'نام کاربری / شماره موبایل یا رمز عبور نامعتبر است.',
        errorEn: 'Invalid username/phone number or password.',
      });
      return;
    }

    let authenticated = false;

    if (row.role === 'super_admin' && envPasscode) {
      authenticated = verifyPasscodeConstantTime(password, envPasscode);
    } else if (row.password_hash) {
      authenticated = await verifyPasswordAsync(password, row.password_hash);
    } else {
      await verifyPasswordAsync(password, DUMMY_SCRYPT_HASH);
      if (row.role === 'super_admin' && !envPasscode) {
        res.status(401).json({
          errorFa: 'ابتدا گذرواژه مدیر کل را در بخش راه‌اندازی اولیه تنظیم کنید.',
          errorEn: 'Claim initial Super Admin password first.',
        });
        return;
      }
      res.status(401).json({
        errorFa: 'نام کاربری / شماره موبایل یا رمز عبور نامعتبر است.',
        errorEn: 'Invalid username/phone number or password.',
      });
      return;
    }

    if (!authenticated) {
      res.status(401).json({
        errorFa: 'نام کاربری / شماره موبایل یا رمز عبور نامعتبر است.',
        errorEn: 'Invalid username/phone number or password.',
      });
      return;
    }

    if (row.status === 'suspended') {
      res.status(403).json({
        errorFa: 'این حساب کاربری مسدود شده است.',
        errorEn: 'This account has been suspended.',
      });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, row.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id) as unknown as UserRow;
    const user = mapUserRow(updated);
    const token = createSession(user.id, user.role, null);

    insertAuditLog({
      actorName: user.fullNameEn,
      actorRole: user.role,
      actionFa: `ورود موفق با نام کاربری/موبایل (${user.role})`,
      actionEn: `Signed in via username/phone (${user.role})`,
      target: user.username,
      severity: 'info',
    });

    res.json({
      token,
      user,
      effectiveRole: user.role,
      isAdminPreview: false,
      redirectPath: getWorkspacePathForRole(user.role),
    });
  });

  // Public self-registration & guest bypass are disabled: ONLY Super Admin can create users
  router.post('/auth/register', (_req, res) => {
    res.status(403).json({
      errorFa: 'ثبت‌نام عمومی غیرفعال است. ساخت حساب کاربری فقط توسط مدیر کل (Admin) انجام می‌شود.',
      errorEn: 'Public registration is disabled. Only the System Admin can create user accounts.',
    });
  });

  router.post('/auth/visitor', (_req, res) => {
    res.status(403).json({
      errorFa: 'ورود مهمان غیرفعال است. لطفاً با نام کاربری یا شماره موبایل و رمز عبور وارد شوید.',
      errorEn: 'Guest bypass is disabled. Sign in with your Admin-provisioned username or phone number.',
    });
  });

  // SMS Phone Number Verification — Send 6-Digit OTP
  router.post('/auth/sms/send', requireAuth, async (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const requestedPhone =
      typeof req.body?.phone === 'string' && req.body.phone.trim()
        ? normalizePhone(req.body.phone)
        : normalizePhone(auth.user.phone);
    const lang: 'fa' | 'en' = req.body?.lang === 'en' ? 'en' : 'fa';

    if (!requestedPhone || !isValidPhoneNumber(requestedPhone)) {
      res.status(400).json({
        errorFa: 'شماره موبایل معتبر وارد کنید (مثال: 09123456789 یا +989123456789).',
        errorEn: 'Enter a valid mobile number (e.g. +989123456789 or 09123456789).',
      });
      return;
    }

    // Prevent stealing another user's verified phone number
    const phoneConflict = db
      .prepare('SELECT id FROM users WHERE phone = ? AND id != ?')
      .get(requestedPhone, auth.user.id);
    if (phoneConflict) {
      res.status(409).json({
        errorFa: 'این شماره موبایل برای حساب دیگری ثبت شده است.',
        errorEn: 'This phone number is already associated with another account.',
      });
      return;
    }

    // Rate-limit: 30-second cooldown between SMS sends for the same user
    const recent = db
      .prepare(
        `SELECT created_at FROM sms_verifications
         WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`
      )
      .get(auth.user.id) as { created_at: string } | undefined;

    if (recent && Date.now() - new Date(recent.created_at).getTime() < 30000) {
      res.status(429).json({
        errorFa: 'لطفاً ۳۰ ثانیه قبل از ارسال مجدد کد پیامکی صبر کنید.',
        errorEn: 'Please wait 30 seconds before requesting another SMS code.',
      });
      return;
    }

    const otpCode = generateSmsOtpCode();
    const codeHash = hashOtpCode(otpCode);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const id = `sms-${crypto.randomBytes(12).toString('hex')}`;

    db.prepare(
      `INSERT INTO sms_verifications (id, user_id, phone, code_hash, purpose, attempts, expires_at, verified_at, created_at)
       VALUES (?, ?, ?, ?, 'verify_phone', 0, ?, NULL, ?)`
    ).run(id, auth.user.id, requestedPhone, codeHash, expiresAt, now);

    const dispatch = await dispatchSmsOtp(requestedPhone, otpCode, lang);

    insertAuditLog({
      actorName: auth.user.fullNameEn,
      actorRole: auth.effectiveRole,
      actionFa: `ارسال کد پیامکی تایید شماره موبایل (${requestedPhone})`,
      actionEn: `Dispatched SMS verification OTP to ${requestedPhone}`,
      target: auth.user.username,
      severity: 'info',
    });

    const showSandboxCode = dispatch.sandboxMode && process.env.NODE_ENV !== 'production';
    res.json({
      ok: true,
      phone: requestedPhone,
      expiresInSec: 300,
      delivered: dispatch.delivered,
      sandboxMode: dispatch.sandboxMode,
      providerMessage: dispatch.providerMessage,
      ...(showSandboxCode ? { devPreviewCode: otpCode } : {}),
    });
  });

  // SMS Phone Number Verification — Verify 6-Digit OTP
  router.post('/auth/sms/verify', smsVerifyRateLimiter, requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    // Normalize Persian/Arabic digits in OTP input too
    const code = normalizePhone(rawCode).replace(/[^0-9]/g, '');

    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({
        errorFa: 'کد پیامکی باید دقیقاً ۶ رقم باشد.',
        errorEn: 'Verification code must be exactly 6 digits.',
      });
      return;
    }

    const pending = db
      .prepare(
        `SELECT * FROM sms_verifications
         WHERE user_id = ? AND verified_at IS NULL
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(auth.user.id) as
      | {
          id: string;
          phone: string;
          code_hash: string;
          attempts: number;
          expires_at: string;
        }
      | undefined;

    if (!pending) {
      res.status(404).json({
        errorFa: 'کد تایید فعالی یافت نشد. لطفاً دوباره کد پیامکی درخواست کنید.',
        errorEn: 'No active SMS verification code found. Request a new code first.',
      });
      return;
    }

    if (new Date(pending.expires_at).getTime() <= Date.now()) {
      res.status(400).json({
        errorFa: 'کد پیامکی منقضی شده است. لطفاً کد جدید دریافت کنید.',
        errorEn: 'SMS verification code has expired. Request a new code.',
      });
      return;
    }

    if (pending.attempts >= 5) {
      res.status(429).json({
        errorFa: 'تعداد تلاش‌های ناموفق به حد مجاز رسید. لطفاً کد جدید دریافت کنید.',
        errorEn: 'Maximum verification attempts reached. Request a new code.',
      });
      return;
    }

    if (!verifyOtpCode(code, pending.code_hash)) {
      db.prepare('UPDATE sms_verifications SET attempts = attempts + 1 WHERE id = ?').run(pending.id);
      res.status(400).json({
        errorFa: 'کد پیامکی واردشده صحیح نیست.',
        errorEn: 'Incorrect SMS verification code.',
      });
      return;
    }

    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE sms_verifications SET verified_at = ? WHERE id = ?').run(now, pending.id);
      db.prepare('UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?').run(
        pending.phone,
        auth.user.id
      );
      db.exec('COMMIT');
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({
        errorFa: 'خطا در ثبت تایید شماره موبایل.',
        errorEn: 'Failed to finalize phone verification.',
      });
      return;
    }

    insertAuditLog({
      actorName: auth.user.fullNameEn,
      actorRole: auth.effectiveRole,
      actionFa: `تایید موفق شماره موبایل با پیامک (${pending.phone})`,
      actionEn: `Verified phone number via SMS OTP (${pending.phone})`,
      target: auth.user.username,
      severity: 'info',
    });

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(auth.user.id) as unknown as UserRow;
    res.json({ ok: true, user: mapUserRow(updated) });
  });

  // WebAuthn: Registration Options (Authenticated User)
  router.post('/webauthn/register/options', requireAuth, async (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const { rpID } = getWebAuthnRpInfo(req);

    const existingCreds = db
      .prepare('SELECT id, transports FROM webauthn_credentials WHERE user_id = ?')
      .all(auth.user.id) as unknown as Array<{ id: string; transports: string | null }>;

    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID,
      userName: auth.user.email,
      userDisplayName: auth.user.fullNameEn,
      userID: Buffer.from(auth.user.id, 'utf8'),
      attestationType: 'none',
      excludeCredentials: existingCreds.map((c) => ({
        id: c.id,
        transports: c.transports ? (JSON.parse(c.transports) as string[]) : undefined,
      })),
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'preferred',
        userVerification: 'required',
      },
    });

    const challengeId = `ch-${crypto.randomBytes(16).toString('hex')}`;
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS).toISOString();
    db.prepare(
      `INSERT INTO webauthn_challenges (id, user_id, challenge, flow, expires_at)
       VALUES (?, ?, ?, 'register', ?)`
    ).run(challengeId, auth.user.id, options.challenge, expiresAt);

    res.json({ challengeId, options });
  });

  // WebAuthn: Verify Passkey Registration (Authenticated User)
  router.post('/webauthn/register/verify', requireAuth, async (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const label = typeof req.body?.label === 'string' && req.body.label.trim()
      ? req.body.label.trim().slice(0, 60)
      : 'Phone Biometric (Fingerprint / FaceID)';
    const response = req.body?.response as RegistrationResponseJSON | undefined;

    if (!challengeId || !response) {
      res.status(400).json({ errorFa: 'داده بیومتریک ناقص است.', errorEn: 'Missing WebAuthn registration payload.' });
      return;
    }

    const chRow = db
      .prepare("SELECT * FROM webauthn_challenges WHERE id = ? AND user_id = ? AND flow = 'register'")
      .get(challengeId, auth.user.id) as
      | { id: string; challenge: string; expires_at: string }
      | undefined;

    if (!chRow || new Date(chRow.expires_at).getTime() <= Date.now()) {
      res.status(400).json({ errorFa: 'چالش بیومتریک منقضی شده است.', errorEn: 'WebAuthn challenge expired.' });
      return;
    }

    db.prepare('DELETE FROM webauthn_challenges WHERE id = ?').run(challengeId);

    try {
      const { rpID, expectedOrigins } = getWebAuthnRpInfo(req);
      const verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: chRow.challenge,
        expectedOrigin: expectedOrigins,
        expectedRPID: rpID,
        requireUserVerification: true,
      });

      if (!verification.verified || !verification.registrationInfo) {
        res.status(400).json({ errorFa: 'تایید بیومتریک ناموفق بود.', errorEn: 'Biometric verification failed.' });
        return;
      }

      const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
      const publicKeyB64 = Buffer.from(credential.publicKey).toString('base64url');
      const transportsJson = JSON.stringify(response.response?.transports ?? ['internal']);

      db.prepare(
        `INSERT OR REPLACE INTO webauthn_credentials (
          id, user_id, public_key, counter, transports, device_type, backed_up, label, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        credential.id,
        auth.user.id,
        publicKeyB64,
        credential.counter,
        transportsJson,
        credentialDeviceType,
        credentialBackedUp ? 1 : 0,
        label,
        new Date().toISOString()
      );

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `ثبت اثر انگشت / FaceID روی دستگاه (${label})`,
        actionEn: `Enrolled biometric passkey (${label})`,
        target: auth.user.email,
        severity: 'info',
      });

      const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(auth.user.id) as unknown as UserRow;
      res.json({ verified: true, user: mapUserRow(updatedUser) });
    } catch (err) {
      console.error('[WebAuthn] Registration verify error:', err instanceof Error ? err.message : err);
      res.status(400).json({
        errorFa: 'خطا در تایید سنسور بیومتریک دستگاه.',
        errorEn: 'Biometric passkey registration could not be verified.',
      });
    }
  });

  // WebAuthn: List & delete own enrolled credentials
  router.get('/webauthn/credentials', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const creds = db
      .prepare(
        `SELECT id, label, device_type AS deviceType, backed_up AS backedUp, created_at AS createdAt
         FROM webauthn_credentials WHERE user_id = ? ORDER BY created_at DESC`
      )
      .all(auth.user.id) as unknown as Array<{
      id: string;
      label: string;
      deviceType: string;
      backedUp: number;
      createdAt: string;
    }>;

    res.json({
      credentials: creds.map((c) => ({ ...c, backedUp: Boolean(c.backedUp) })),
    });
  });

  router.delete('/webauthn/credentials/:id', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const credId = String(req.params.id);
    db.prepare('DELETE FROM webauthn_credentials WHERE id = ? AND user_id = ?').run(
      credId,
      auth.user.id
    );
    res.json({ ok: true });
  });

  // WebAuthn: Authentication Options (Public - requires typed username or phone number)
  router.post('/webauthn/authenticate/options', webAuthnRateLimiter, async (req, res) => {
    const identifier =
      typeof req.body?.identifier === 'string'
        ? req.body.identifier.trim()
        : typeof req.body?.email === 'string'
        ? req.body.email.trim()
        : '';
    if (!identifier) {
      res.status(400).json({
        errorFa: 'ابتدا نام کاربری یا شماره موبایل خود را وارد کنید.',
        errorEn: 'Enter your username or phone number first.',
      });
      return;
    }

    const matched = findUserByIdentifier(identifier);
    const userRow = matched && matched.status === 'active' ? matched : undefined;

    if (!userRow) {
      res.status(404).json({
        errorFa: 'کلید بیومتریک معتبری برای این مشخصات یافت نشد.',
        errorEn: 'No active biometric passkey found for those credentials.',
      });
      return;
    }

    const creds = db
      .prepare('SELECT id, transports FROM webauthn_credentials WHERE user_id = ?')
      .all(userRow.id) as unknown as Array<{ id: string; transports: string | null }>;

    if (creds.length === 0) {
      res.status(404).json({
        noPasskey: true,
        errorFa: 'هنوز اثر انگشت / FaceID برای این حساب ثبت نشده است. با رمز عبور وارد شده و در پنل کاربری بیومتریک را فعال کنید.',
        errorEn: 'No biometric passkey enrolled for this account yet. Sign in with password first and enroll Fingerprint / FaceID in one tap.',
      });
      return;
    }

    const { rpID } = getWebAuthnRpInfo(req);
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
      allowCredentials: creds.map((c) => ({
        id: c.id,
        transports: c.transports ? (JSON.parse(c.transports) as string[]) : undefined,
      })),
    });

    const challengeId = `ch-${crypto.randomBytes(16).toString('hex')}`;
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS).toISOString();
    db.prepare(
      `INSERT INTO webauthn_challenges (id, user_id, challenge, flow, expires_at)
       VALUES (?, ?, ?, 'authenticate', ?)`
    ).run(challengeId, userRow.id, options.challenge, expiresAt);

    res.json({ challengeId, options });
  });

  // WebAuthn: Verify Authentication Assertion
  router.post('/webauthn/authenticate/verify', webAuthnRateLimiter, async (req, res) => {
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const response = req.body?.response as AuthenticationResponseJSON | undefined;

    if (!challengeId || !response) {
      res.status(400).json({ errorFa: 'پاسخ بیومتریک نامعتبر است.', errorEn: 'Invalid assertion payload.' });
      return;
    }

    const chRow = db
      .prepare("SELECT * FROM webauthn_challenges WHERE id = ? AND flow = 'authenticate'")
      .get(challengeId) as
      | { id: string; user_id: string; challenge: string; expires_at: string }
      | undefined;

    if (!chRow || new Date(chRow.expires_at).getTime() <= Date.now()) {
      res.status(400).json({ errorFa: 'چالش ورود بیومتریک منقضی شده است.', errorEn: 'Biometric login challenge expired.' });
      return;
    }

    db.prepare('DELETE FROM webauthn_challenges WHERE id = ?').run(challengeId);

    const credRow = db
      .prepare('SELECT * FROM webauthn_credentials WHERE id = ? AND user_id = ?')
      .get(response.id, chRow.user_id) as
      | {
          id: string;
          user_id: string;
          public_key: string;
          counter: number;
          transports: string | null;
        }
      | undefined;

    if (!credRow) {
      res.status(401).json({ errorFa: 'کلید بیومتریک با این حساب همخوانی ندارد.', errorEn: 'Credential does not match account.' });
      return;
    }

    const userRow = db
      .prepare("SELECT * FROM users WHERE id = ? AND status = 'active'")
      .get(chRow.user_id) as unknown as UserRow | undefined;

    if (!userRow) {
      res.status(403).json({ errorFa: 'حساب فعال نیست.', errorEn: 'Account inactive or suspended.' });
      return;
    }

    try {
      const { rpID, expectedOrigins } = getWebAuthnRpInfo(req);
      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: chRow.challenge,
        expectedOrigin: expectedOrigins,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: credRow.id,
          publicKey: new Uint8Array(Buffer.from(credRow.public_key, 'base64url')),
          counter: credRow.counter,
          transports: credRow.transports ? JSON.parse(credRow.transports) : undefined,
        },
      });

      if (!verification.verified) {
        res.status(401).json({ errorFa: 'تایید اثر انگشت ناموفق بود.', errorEn: 'Biometric verification failed.' });
        return;
      }

      const now = new Date().toISOString();
      db.prepare('UPDATE webauthn_credentials SET counter = ? WHERE id = ?').run(
        verification.authenticationInfo.newCounter,
        credRow.id
      );
      db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, userRow.id);

      const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id) as unknown as UserRow;
      const user = mapUserRow(updated);
      const token = createSession(user.id, user.role, null);

      insertAuditLog({
        actorName: user.fullNameEn,
        actorRole: user.role,
        actionFa: 'ورود بیومتریک موفق با اثر انگشت / FaceID',
        actionEn: 'Authenticated via WebAuthn Biometric Passkey',
        target: user.email,
        severity: 'info',
      });

      res.json({
        token,
        user,
        effectiveRole: user.role,
        isAdminPreview: false,
        redirectPath: getWorkspacePathForRole(user.role),
      });
    } catch (err) {
      console.error('[WebAuthn] Authentication verify error:', err instanceof Error ? err.message : err);
      res.status(401).json({
        errorFa: 'تایید بیومتریک ناموفق بود.',
        errorEn: 'Biometric authentication could not be verified.',
      });
    }
  });

  // Super Admin Role Preview Switcher
  router.post('/auth/preview-role', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const targetRole = req.body?.role;
    if (!isValidRole(targetRole)) {
      res.status(400).json({ errorFa: 'نقش نامعتبر است.', errorEn: 'Invalid role.' });
      return;
    }

    const realAdminId =
      auth.impersonatorId || (auth.user.role === 'super_admin' ? auth.user.id : null);

    if (!realAdminId) {
      res.status(403).json({
        errorFa: 'تغییر نمای نقش فقط برای مدیر ارشد کل (فاتح) مجاز است.',
        errorEn: 'Only Fateh (SUPER_ADMIN) can preview other workspace roles.',
      });
      return;
    }

    const adminRow = db.prepare('SELECT * FROM users WHERE id = ?').get(realAdminId) as unknown as UserRow | undefined;
    if (!adminRow || adminRow.role !== 'super_admin' || adminRow.status !== 'active') {
      res.status(403).json({ errorFa: 'دسترسی غیرمجاز.', errorEn: 'Unauthorized.' });
      return;
    }

    const repRow =
      (db
        .prepare("SELECT * FROM users WHERE role = ? AND status = 'active' ORDER BY created_at ASC LIMIT 1")
        .get(targetRole) as unknown as UserRow | undefined) || adminRow;

    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(auth.tokenHash);
    const token = createSession(repRow.id, targetRole, realAdminId);

    res.json({
      token,
      user: mapUserRow(repRow),
      effectiveRole: targetRole,
      isAdminPreview: targetRole !== 'super_admin',
      redirectPath: getWorkspacePathForRole(targetRole),
    });
  });

  router.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(auth.tokenHash);
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // 2. WORKBENCH (/workbench) — WORKER + OPERATIONS + SUPER_ADMIN
  //    Strictly locked out of pricing, customer lists, and financials!
  // ------------------------------------------------------------------
  router.get('/workbench/data', requireAuth, requirePermission('workorders:execute'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const workOrders = db
      .prepare(
        `SELECT id, board_fa AS boardFa, board_en AS boardEn, assignee_fa AS assigneeFa,
                assignee_en AS assigneeEn, stage, batch, updated_at AS updatedAt
         FROM work_orders ORDER BY id DESC`
      )
      .all();

    const timerLogs = db
      .prepare(
        `SELECT id, worker_id AS workerId, worker_name AS workerName, work_order_id AS workOrderId,
                action, duration_sec AS durationSec, units_completed AS unitsCompleted, notes, synced_at AS syncedAt
         FROM workshop_timers
         WHERE worker_id = ?
         ORDER BY synced_at DESC LIMIT 30`
      )
      .all(auth.user.id);

    const metric = db
      .prepare(
        `SELECT piecework_units AS pieceworkUnits, strikes, last_qa_note AS lastQaNote
         FROM worker_metrics WHERE worker_id = ?`
      )
      .get(auth.user.id) || { pieceworkUnits: 0, strikes: 0, lastQaNote: '' };

    // Strictly non-financial workshop metadata for Karen's Post-Test Triage & 3-Strike QC
    const kitsBasic = db
      .prepare('SELECT id, code, name_fa AS nameFa, name_en AS nameEn FROM kits ORDER BY code ASC')
      .all();

    const spareParts = db
      .prepare('SELECT part_code AS partCode, comment, stock_qty AS stockQty FROM stores_parts ORDER BY part_code ASC')
      .all();

    // Strict User Privacy: only Super Admin can list other operators or view other workers' strikes
    const isSuperAdmin = auth.effectiveRole === 'super_admin';
    const workshopOperators = isSuperAdmin
      ? db
          .prepare(
            `SELECT id, full_name_fa AS fullNameFa, full_name_en AS fullNameEn, username
             FROM users WHERE role = 'worker' ORDER BY employee_code ASC`
          )
          .all()
      : [];

    const recentStrikes = isSuperAdmin
      ? db
          .prepare(
            `SELECT id, worker_id AS workerId, worker_name AS workerName, work_order_id AS workOrderId,
                    defect_cause AS defectCause, strike_number AS strikeNumber, penalty_irr AS penaltyIrr,
                    notes, created_at AS createdAt
             FROM quality_strikes
             ORDER BY created_at DESC LIMIT 12`
          )
          .all()
      : db
          .prepare(
            `SELECT id, worker_id AS workerId, worker_name AS workerName, work_order_id AS workOrderId,
                    defect_cause AS defectCause, strike_number AS strikeNumber, penalty_irr AS penaltyIrr,
                    notes, created_at AS createdAt
             FROM quality_strikes
             WHERE worker_id = ?
             ORDER BY created_at DESC LIMIT 12`
          )
          .all(auth.user.id);

    res.json({
      workOrders,
      timerLogs,
      metric,
      kitsBasic,
      spareParts,
      workshopOperators,
      recentStrikes,
    });
  });

  // Background Sync / Direct sync endpoint for Workshop Timers
  router.post('/workshop/timers/sync', requireAuth, requirePermission('workorders:execute'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const rawEvents = (Array.isArray(req.body?.events) ? req.body.events : [req.body]).slice(0, 50);
    const syncedIds: string[] = [];
    const now = new Date().toISOString();

    for (const ev of rawEvents) {
      if (!ev || typeof ev.workOrderId !== 'string') continue;
      const action =
        ev.action === 'start' || ev.action === 'pause' || ev.action === 'complete' || ev.action === 'scrap'
          ? ev.action
          : 'complete';
      const durationSec = Math.min(86400, Math.max(0, Math.round(Number(ev.durationSec) || 0)));
      const unitsCompleted = Math.min(500, Math.max(0, Math.round(Number(ev.unitsCompleted) || 0)));
      const clientEventId =
        typeof ev.clientEventId === 'string' && ev.clientEventId.trim()
          ? ev.clientEventId.trim().slice(0, 96)
          : `evt-${crypto.randomBytes(10).toString('hex')}`;
      const notes = typeof ev.notes === 'string' ? ev.notes.slice(0, 240) : null;

      const existing = db
        .prepare('SELECT id FROM workshop_timers WHERE client_event_id = ?')
        .get(clientEventId);

      if (!existing) {
        const id = `tm-${crypto.randomBytes(10).toString('hex')}`;
        db.prepare(
          `INSERT INTO workshop_timers (
            id, worker_id, worker_name, work_order_id, action, duration_sec, units_completed, notes, client_event_id, synced_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          auth.user.id,
          auth.user.fullNameEn,
          ev.workOrderId,
          action,
          durationSec,
          unitsCompleted,
          notes,
          clientEventId,
          now
        );

        if (action === 'complete' && unitsCompleted > 0) {
          db.prepare(
            `INSERT INTO worker_metrics (worker_id, piecework_units, piecework_earned_toman, open_advance_toman, strikes, last_qa_note)
             VALUES (?, ?, ?, 0, 0, ?)
             ON CONFLICT(worker_id) DO UPDATE SET
               piecework_units = piecework_units + ?,
               piecework_earned_toman = piecework_earned_toman + ?,
               last_qa_note = ?`
          ).run(
            auth.user.id,
            unitsCompleted,
            unitsCompleted * 200000,
            `Completed ${unitsCompleted} units on ${ev.workOrderId}`,
            unitsCompleted,
            unitsCompleted * 200000,
            `Completed ${unitsCompleted} units on ${ev.workOrderId}`
          );
        }

        if (action === 'scrap') {
          db.prepare(
            `INSERT INTO worker_metrics (worker_id, piecework_units, piecework_earned_toman, open_advance_toman, strikes, last_qa_note)
             VALUES (?, 0, 0, 0, 1, ?)
             ON CONFLICT(worker_id) DO UPDATE SET
               strikes = MIN(3, strikes + 1),
               last_qa_note = ?`
          ).run(auth.user.id, notes || `Scrap logged on ${ev.workOrderId}`, notes || `Scrap logged on ${ev.workOrderId}`);
        }
      }

      syncedIds.push(clientEventId);
    }

    res.json({ ok: true, syncedIds });
  });

  router.patch('/workorders/:id/advance', requireAuth, requirePermission('workorders:execute'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const id = String(req.params.id);
    const wo = db.prepare('SELECT id, stage FROM work_orders WHERE id = ?').get(id) as
      | { id: string; stage: 'queued' | 'in_progress' | 'qa_passed' }
      | undefined;

    if (!wo) {
      res.status(404).json({ errorFa: 'دستور کار یافت نشد.', errorEn: 'Work order not found.' });
      return;
    }

    const nextStage =
      wo.stage === 'queued'
        ? 'in_progress'
        : wo.stage === 'in_progress'
        ? 'qa_passed'
        : 'queued';

    db.prepare('UPDATE work_orders SET stage = ?, updated_at = ? WHERE id = ?').run(
      nextStage,
      new Date().toISOString(),
      id
    );

    insertAuditLog({
      actorName: auth.user.fullNameEn,
      actorRole: auth.effectiveRole,
      actionFa: `به‌روزرسانی وضعیت ${id} به ${nextStage}`,
      actionEn: `Advanced work order ${id} to ${nextStage}`,
      target: `workorders/${id}`,
      severity: 'info',
    });

    const updated = db
      .prepare(
        `SELECT id, board_fa AS boardFa, board_en AS boardEn, assignee_fa AS assigneeFa,
                assignee_en AS assigneeEn, stage, batch, updated_at AS updatedAt
         FROM work_orders WHERE id = ?`
      )
      .get(id);

    res.json({ workOrder: updated });
  });

  // ------------------------------------------------------------------
  // 3. OPERATIONS (/ops) — FAEZ & MONIB + SUPER_ADMIN
  //    Phase 3: Hybrid MTS/MTO, 1-Click Altium CSV Importer,
  //    100-500 Pack Alerts & Substitutes, RMA Repairs
  // ------------------------------------------------------------------
  router.get('/ops/overview', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const canOps = userHasPermission(auth.effectiveRole, auth.user.customPermissions, 'ops:inventory');
    const canFinance = userHasPermission(auth.effectiveRole, auth.user.customPermissions, 'finance:view');

    if (!canOps && !canFinance) {
      res.status(403).json({ errorFa: 'دسترسی غیرمجاز.', errorEn: 'Forbidden.' });
      return;
    }

    const kits = canOps
      ? db
          .prepare(
            `SELECT id, code, name_fa AS nameFa, name_en AS nameEn, category,
                    sub_assembly_stock AS subAssemblyStock, monthly_buffer_target AS monthlyBufferTarget,
                    bom_revision AS bomRevision, approved_price_toman AS approvedPriceToman,
                    updated_at AS updatedAt
             FROM kits ORDER BY code ASC`
          )
          .all()
      : [];

    const storesParts = canOps
      ? db
          .prepare(
            `SELECT p.part_code AS partCode, p.comment, p.footprint, p.stock_qty AS stockQty,
                    p.safety_threshold AS safetyThreshold, p.recommended_pack_qty AS recommendedPackQty,
                    p.unit_price_toman AS unitPriceToman, p.scrap_pct AS scrapPct,
                    p.substitute_part_code AS substitutePartCode,
                    sub.stock_qty AS substituteStockQty,
                    p.updated_at AS updatedAt
             FROM stores_parts p
             LEFT JOIN stores_parts sub ON sub.part_code = p.substitute_part_code
             ORDER BY (p.stock_qty < p.safety_threshold) DESC, p.part_code ASC`
          )
          .all()
      : [];

    const rawRevs = canOps
      ? (db
          .prepare(
            `SELECT r.id, r.kit_id AS kitId, k.name_en AS kitNameEn, r.revision,
                    r.firmware_notes AS firmwareNotes, r.is_active AS isActive,
                    r.imported_by AS importedBy, r.created_at AS createdAt
             FROM bom_revisions r
             JOIN kits k ON k.id = r.kit_id
             ORDER BY r.is_active DESC, r.created_at DESC LIMIT 12`
          )
          .all() as unknown as Array<{
          id: string;
          kitId: string;
          kitNameEn: string;
          revision: string;
          firmwareNotes: string;
          isActive: number;
          importedBy: string;
          createdAt: string;
        }>)
      : [];

    // Batch ALL BOM items for the active revisions in 1 SQL query (eliminates 1 + N loop queries)
    const itemsByRevision = new Map<string, Array<Record<string, unknown>>>();
    if (rawRevs.length > 0) {
      const revIds = rawRevs.map((r) => r.id);
      const placeholders = revIds.map(() => '?').join(',');
      const allItems = db
        .prepare(
          `SELECT b.id, b.revision_id AS revisionId, b.comment, b.designator, b.footprint, b.quantity,
                  b.matched_part_code AS matchedPartCode, s.stock_qty AS storesStock
           FROM bom_items b
           LEFT JOIN stores_parts s ON s.part_code = b.matched_part_code
           WHERE b.revision_id IN (${placeholders})`
        )
        .all(...revIds) as unknown as Array<Record<string, unknown> & { revisionId: string }>;
      for (const item of allItems) {
        const { revisionId, ...rest } = item;
        let list = itemsByRevision.get(revisionId);
        if (!list) {
          list = [];
          itemsByRevision.set(revisionId, list);
        }
        list.push(rest);
      }
    }

    const bomRevisions = rawRevs.map((r) => ({
      ...r,
      isActive: Boolean(r.isActive),
      items: itemsByRevision.get(r.id) || [],
    }));

    const purchaseAlerts = canOps
      ? db
          .prepare(
            `SELECT a.id, a.part_code AS partCode, p.comment AS partComment,
                    p.stock_qty AS currentStock, a.threshold, a.order_pack_qty AS orderPackQty,
                    a.estimated_cost_toman AS estimatedCostToman,
                    a.substitute_part_code AS substitutePartCode,
                    sub.stock_qty AS substituteStock,
                    a.status, a.created_at AS createdAt
             FROM purchase_alerts a
             JOIN stores_parts p ON p.part_code = a.part_code
             LEFT JOIN stores_parts sub ON sub.part_code = a.substitute_part_code
             ORDER BY (a.status = 'open') DESC, a.created_at DESC`
          )
          .all()
      : [];

    const productionOrders = canOps
      ? db
          .prepare(
            `SELECT o.id, o.client_name AS clientName, o.kit_id AS kitId,
                    k.name_fa AS kitNameFa, k.name_en AS kitNameEn,
                    o.qty, o.is_custom_board AS isCustomBoard, o.mode,
                    o.scrap_allowance_pct AS scrapAllowancePct, o.variant_spec AS variantSpec,
                    o.total_irr AS totalIrr, o.prepayment_pct AS prepaymentPct,
                    o.deposit_paid AS depositPaid, o.balance_paid AS balancePaid,
                    o.deposit_due_at AS depositDueAt, o.delivery_due_at AS deliveryDueAt,
                    o.hold_expires_at AS holdExpiresAt, o.sla_state AS slaState,
                    o.store_credit_irr AS storeCreditIrr, o.status, o.created_at AS createdAt
             FROM production_orders o
             JOIN kits k ON k.id = o.kit_id
             ORDER BY o.created_at DESC LIMIT 25`
          )
          .all()
      : [];

    const rmaRepairs = canOps
      ? db
          .prepare(
            `SELECT id, kit_name_fa AS kitNameFa, kit_name_en AS kitNameEn,
                    client_name AS clientName, is_warranty AS isWarranty,
                    revenue_toman AS revenueToman, rework_cost_toman AS reworkCostToman,
                    status, created_at AS createdAt
             FROM rma_repairs ORDER BY created_at DESC`
          )
          .all()
      : [];

    const invoices = canFinance
      ? db
          .prepare(
            `SELECT id, client_user_id AS clientUserId, client_fa AS clientFa, client_en AS clientEn,
                    project_fa AS projectFa, project_en AS projectEn,
                    amount_irr AS amountIrr, amount_usd AS amountUsd, status, date
             FROM invoices ORDER BY date DESC`
          )
          .all()
      : [];

    const auditLogs =
      auth.effectiveRole === 'super_admin' &&
      userHasPermission(auth.effectiveRole, auth.user.customPermissions, 'audit:view')
        ? db
            .prepare(
              `SELECT id, timestamp, actor_name AS actorName, actor_role AS actorRole,
                      action_fa AS actionFa, action_en AS actionEn, target, severity
               FROM audit_logs ORDER BY timestamp DESC LIMIT 40`
            )
            .all()
        : [];

    res.json({
      kits,
      storesParts,
      bomRevisions,
      purchaseAlerts,
      productionOrders,
      rmaRepairs,
      invoices,
      auditLogs,
    });
  });

  // Hybrid MTS / MTO Order Scheduler
  router.post('/ops/orders/schedule', requireAuth, requirePermission('ops:inventory'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const kitId = typeof req.body?.kitId === 'string' ? req.body.kitId : '';
    const clientName =
      typeof req.body?.clientName === 'string' && req.body.clientName.trim()
        ? req.body.clientName.trim()
        : 'Internal Production Batch';
    const qty = Math.max(1, Math.min(500, Math.round(Number(req.body?.qty) || 1)));
    const isCustomBoard = Boolean(req.body?.isCustomBoard);
    const scrapPct = Math.min(5, Math.max(1, Number(req.body?.scrapPct) || 2.5));

    try {
      const result = scheduleHybridProductionOrder({
        clientUserId: null,
        clientName,
        kitId,
        qty,
        isCustomBoard,
        scrapPct,
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
      });
      res.status(201).json(result);
    } catch {
      res.status(404).json({ errorFa: 'کیت مورد نظر یافت نشد.', errorEn: 'Target kit not found.' });
    }
  });

  // 1-Click Altium Designer CSV BOM Importer
  router.post('/ops/bom/import', requireAuth, requirePermission('ops:bom'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const kitId = typeof req.body?.kitId === 'string' ? req.body.kitId : '';
    const revision = typeof req.body?.revision === 'string' ? req.body.revision.trim() : '';
    const firmwareNotes =
      typeof req.body?.firmwareNotes === 'string' ? req.body.firmwareNotes.trim() : '';
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    if (!kitId || !revision || rawItems.length === 0) {
      res.status(400).json({
        errorFa: 'شناسه کیت، نسخه جدید BOM و حداقل یک سطر قطعه الزامی است.',
        errorEn: 'Kit ID, revision label, and at least one BOM row are required.',
      });
      return;
    }

    const kit = db.prepare('SELECT id, name_fa, name_en FROM kits WHERE id = ?').get(kitId) as
      | { id: string; name_fa: string; name_en: string }
      | undefined;

    if (!kit) {
      res.status(404).json({ errorFa: 'کیت یافت نشد.', errorEn: 'Kit not found.' });
      return;
    }

    const storesParts = db
      .prepare('SELECT part_code, comment, footprint FROM stores_parts')
      .all() as unknown as Array<{ part_code: string; comment: string; footprint: string }>;

    const revId = `bom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      // Archive previous active PCB BOM revision as read-only historical document
      db.prepare('UPDATE bom_revisions SET is_active = 0 WHERE kit_id = ?').run(kitId);
      db.prepare(
        `INSERT INTO bom_revisions (id, kit_id, revision, firmware_notes, is_active, imported_by, created_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)`
      ).run(revId, kitId, revision, firmwareNotes || 'Standard Rust no_std firmware build', auth.user.fullNameEn, now);

      const insertItem = db.prepare(
        `INSERT INTO bom_items (id, revision_id, comment, designator, footprint, quantity, matched_part_code)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      let matchedCount = 0;
      rawItems.forEach((raw: Record<string, unknown>, idx: number) => {
        const comment = typeof raw.comment === 'string' ? raw.comment.trim() : '';
        const designator = typeof raw.designator === 'string' ? raw.designator.trim() : `U${idx + 1}`;
        const footprint = typeof raw.footprint === 'string' ? raw.footprint.trim() : 'SMD';
        const quantity = Math.max(1, Math.round(Number(raw.quantity) || 1));
        if (!comment) return;

        const norm = comment.toUpperCase();
        const found = storesParts.find(
          (p) =>
            p.part_code.toUpperCase() === norm ||
            norm.includes(p.part_code.toUpperCase()) ||
            p.part_code.toUpperCase().includes(norm)
        );
        if (found) matchedCount++;

        insertItem.run(
          `bi-${Date.now()}-${idx}`,
          revId,
          comment,
          designator,
          footprint,
          quantity,
          found ? found.part_code : null
        );
      });

      db.prepare('UPDATE kits SET bom_revision = ?, updated_at = ? WHERE id = ?').run(
        revision,
        now,
        kitId
      );
      db.exec('COMMIT');

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `ایمپورت فایل BOM آلتیوم (${revision}) برای ${kit.name_fa} (${matchedCount} قطعه منطبق)`,
        actionEn: `Imported Altium BOM ${revision} for ${kit.name_en} (${matchedCount}/${rawItems.length} matched in Stores)`,
        target: `bom/${kitId}`,
        severity: 'info',
      });

      res.status(201).json({ ok: true, revisionId: revId, matchedCount });
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ errorFa: 'خطا در ثبت BOM جدید.', errorEn: 'Failed to import BOM.' });
    }
  });

  // Record 100-500 Pack Purchase -> Restock Stores + Trigger Fateh's CRC +15% Proposal if price rose!
  router.post('/ops/purchases/record', requireAuth, requirePermission('ops:inventory'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const partCode = typeof req.body?.partCode === 'string' ? req.body.partCode.trim() : '';
    const packQty = Math.max(100, Math.min(500, Math.round(Number(req.body?.packQty) || 100)));
    const newUnitPriceToman = Math.max(100, Math.round(Number(req.body?.unitPriceToman) || 0));

    const part = db.prepare('SELECT * FROM stores_parts WHERE part_code = ?').get(partCode) as
      | { part_code: string; comment: string; stock_qty: number; unit_price_toman: number }
      | undefined;

    if (!part) {
      res.status(404).json({ errorFa: 'قطعه در انبار یافت نشد.', errorEn: 'Component not found in Stores.' });
      return;
    }

    const oldUnitPrice = part.unit_price_toman;
    const effectivePrice = newUnitPriceToman > 0 ? newUnitPriceToman : oldUnitPrice;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE stores_parts
         SET stock_qty = stock_qty + ?, unit_price_toman = ?, updated_at = ?
         WHERE part_code = ?`
      ).run(packQty, effectivePrice, now, partCode);

      db.prepare(
        `UPDATE purchase_alerts SET status = 'ordered' WHERE part_code = ? AND status = 'open'`
      ).run(partCode);

      // Phase 5 Trigger: Whenever supplier price rises, recalculate affected kits with CRC +15% Inflation Buffer!
      let proposalsCreated = 0;
      if (effectivePrice > oldUnitPrice) {
        const deltaPerUnit = effectivePrice - oldUnitPrice;
        const affectedKits = db
          .prepare(
            `SELECT DISTINCT k.id, k.name_en, k.base_cost_toman, k.crc_margin_pct, bi.quantity
             FROM bom_items bi
             JOIN bom_revisions br ON br.id = bi.revision_id AND br.is_active = 1
             JOIN kits k ON k.id = br.kit_id
             WHERE bi.matched_part_code = ?`
          )
          .all(partCode) as unknown as Array<{
          id: string;
          name_en: string;
          base_cost_toman: number;
          crc_margin_pct: number;
          quantity: number;
        }>;

        // If no BOM link matched directly yet, apply inflation impact to primary Laminar kit so proposal inbox updates visibly
        const targets =
          affectedKits.length > 0
            ? affectedKits
            : (db
                .prepare('SELECT id, name_en, base_cost_toman, crc_margin_pct, 2 AS quantity FROM kits LIMIT 1')
                .all() as unknown as Array<{
                id: string;
                name_en: string;
                base_cost_toman: number;
                crc_margin_pct: number;
                quantity: number;
              }>);

        for (const k of targets) {
          const newBaseCost = k.base_cost_toman + deltaPerUnit * k.quantity;
          const crcBufferedCost = Math.round(newBaseCost * 1.15); // +15% CRC Inflation Buffer
          const proposedPrice = Math.round(crcBufferedCost * (1 + k.crc_margin_pct / 100));
          const propId = `CRC-${Date.now().toString().slice(-4)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;

          db.prepare(
            `INSERT INTO price_proposals (
              id, kit_id, triggered_by_part, old_unit_cost_toman, new_unit_cost_toman,
              crc_cost_with_buffer_toman, proposed_price_toman, margin_pct, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
          ).run(
            propId,
            k.id,
            partCode,
            k.base_cost_toman,
            newBaseCost,
            crcBufferedCost,
            proposedPrice,
            k.crc_margin_pct,
            now
          );
          proposalsCreated++;
        }
      }

      db.exec('COMMIT');

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `ثبت خرید بسته ${packQty} عددی ${partCode}${proposalsCreated > 0 ? ' + ارسال پیشنهاد CRC به فاتح' : ''}`,
        actionEn: `Restocked ${packQty}x ${partCode} @ ${effectivePrice.toLocaleString()} Toman${proposalsCreated > 0 ? ' -> queued CRC +15% proposal for Fateh' : ''}`,
        target: `stores/${partCode}`,
        severity: proposalsCreated > 0 ? 'warning' : 'info',
      });

      res.json({ ok: true, proposalsCreated });
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ errorFa: 'خطا در ثبت خرید انبار.', errorEn: 'Failed to record purchase.' });
    }
  });

  router.patch('/ops/rma/:id/status', requireAuth, requirePermission('ops:rma'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const row = db.prepare('SELECT id, status FROM rma_repairs WHERE id = ?').get(id) as
      | { id: string; status: 'open' | 'repaired' | 'closed' }
      | undefined;

    if (!row) {
      res.status(404).json({ errorFa: 'پرونده RMA یافت نشد.', errorEn: 'RMA record not found.' });
      return;
    }

    const nextStatus =
      row.status === 'open' ? 'repaired' : row.status === 'repaired' ? 'closed' : 'open';
    db.prepare('UPDATE rma_repairs SET status = ? WHERE id = ?').run(nextStatus, id);
    res.json({ ok: true, status: nextStatus });
  });

  // ------------------------------------------------------------------
  // 4. EXECUTIVE (/executive) — FATEH (SUPER_ADMIN) ONLY!
  //    Phase 5: CRC +15% Inflation Buffer Inbox, 1400-1405 Cost Curve,
  //    Scrap Loss Monitor, RMA Revenue vs Rework, Worker 3-Strike Ledger
  // ------------------------------------------------------------------
  router.get(
    '/executive/analytics',
    requireAuth,
    requirePermission('pricing:master'),
    requirePermission('analytics:executive'),
    (_req, res) => {
      const priceProposals = db
        .prepare(
          `SELECT p.id, p.kit_id AS kitId, k.name_fa AS kitNameFa, k.name_en AS kitNameEn,
                  p.triggered_by_part AS triggeredByPart,
                  p.old_unit_cost_toman AS oldUnitCostToman,
                  p.new_unit_cost_toman AS newUnitCostToman,
                  p.crc_cost_with_buffer_toman AS crcCostWithBufferToman,
                  p.proposed_price_toman AS proposedPriceToman,
                  p.margin_pct AS marginPct, p.status, p.created_at AS createdAt
           FROM price_proposals p
           JOIN kits k ON k.id = p.kit_id
           ORDER BY (p.status = 'pending') DESC, p.created_at DESC`
        )
        .all();

      const kits = db
        .prepare(
          `SELECT id, code, name_fa AS nameFa, name_en AS nameEn, category,
                  sub_assembly_stock AS subAssemblyStock, monthly_buffer_target AS monthlyBufferTarget,
                  bom_revision AS bomRevision, base_cost_toman AS baseCostToman,
                  crc_margin_pct AS crcMarginPct, approved_price_toman AS approvedPriceToman,
                  updated_at AS updatedAt
           FROM kits ORDER BY code ASC`
        )
        .all();

      const historicalCosts = db
        .prepare(
          `SELECT year, pcb_bare_toman AS pcbBareToman, semiconductors_toman AS semiconductorsToman,
                  assembly_labor_toman AS assemblyLaborToman, total_board_cost_toman AS totalBoardCostToman,
                  inflation_yoy_pct AS inflationYoYPct
           FROM historical_board_costs ORDER BY year ASC`
        )
        .all();

      const scrapMetrics = db
        .prepare(
          `SELECT month_fa AS monthFa, month_en AS monthEn, scrapped_boards AS scrappedBoards,
                  scrap_value_toman AS scrapValueToman, scrap_value_irr AS scrapValueIrr
           FROM monthly_scrap_metrics ORDER BY id ASC`
        )
        .all();

      const rmaRepairs = db
        .prepare(
          `SELECT id, kit_name_fa AS kitNameFa, kit_name_en AS kitNameEn,
                  client_name AS clientName, is_warranty AS isWarranty,
                  revenue_toman AS revenueToman, rework_cost_toman AS reworkCostToman,
                  status, created_at AS createdAt
           FROM rma_repairs ORDER BY created_at DESC`
        )
        .all();

      const workerPerformance = db
        .prepare(
          `SELECT u.id AS workerId, u.full_name_fa AS nameFa, u.full_name_en AS nameEn, u.email,
                  COALESCE(m.piecework_units, 0) AS pieceworkUnits,
                  COALESCE(m.piecework_earned_toman, 0) AS pieceworkEarnedToman,
                  COALESCE(m.open_advance_toman, 0) AS openAdvanceToman,
                  COALESCE(m.strikes, 0) AS strikes,
                  COALESCE(m.last_qa_note, '') AS lastQaNote
           FROM users u
           LEFT JOIN worker_metrics m ON m.worker_id = u.id
           WHERE u.role = 'worker'
           ORDER BY u.employee_code ASC`
        )
        .all();

      const productionOrders = db
        .prepare(
          `SELECT o.id, o.client_name AS clientName, o.kit_id AS kitId,
                  k.name_fa AS kitNameFa, k.name_en AS kitNameEn,
                  o.qty, o.is_custom_board AS isCustomBoard, o.mode,
                  o.scrap_allowance_pct AS scrapAllowancePct, o.status, o.created_at AS createdAt
           FROM production_orders o
           JOIN kits k ON k.id = o.kit_id
           ORDER BY o.created_at DESC LIMIT 12`
        )
        .all();

      res.json({
        priceProposals,
        kits,
        historicalCosts,
        scrapMetrics,
        rmaRepairs,
        workerPerformance,
        productionOrders,
      });
    }
  );

  // Fateh 1-Tap CRC Price Approval
  router.post(
    '/executive/proposals/:id/approve',
    requireAuth,
    requirePermission('pricing:master'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);

      const prop = db.prepare('SELECT * FROM price_proposals WHERE id = ?').get(id) as
        | {
            id: string;
            kit_id: string;
            status: string;
            new_unit_cost_toman: number;
            proposed_price_toman: number;
            margin_pct: number;
          }
        | undefined;

      if (!prop) {
        res.status(404).json({ errorFa: 'پیشنهاد قیمت یافت نشد.', errorEn: 'Price proposal not found.' });
        return;
      }

      if (prop.status !== 'pending') {
        res.status(409).json({
          errorFa: 'این پیشنهاد قیمت قبلاً تعیین تکلیف شده است.',
          errorEn: 'This price proposal has already been processed.',
        });
        return;
      }

      const now = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        const updateRes = db
          .prepare("UPDATE price_proposals SET status = 'approved' WHERE id = ? AND status = 'pending'")
          .run(id);
        if (updateRes.changes === 0) {
          db.exec('ROLLBACK');
          res.status(409).json({
            errorFa: 'این پیشنهاد قیمت قبلاً تایید شده است.',
            errorEn: 'Price proposal already approved.',
          });
          return;
        }
        db.prepare(
          `UPDATE kits
           SET base_cost_toman = ?, crc_margin_pct = ?, approved_price_toman = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          prop.new_unit_cost_toman,
          prop.margin_pct,
          prop.proposed_price_toman,
          now,
          prop.kit_id
        );
        db.exec('COMMIT');

        insertAuditLog({
          actorName: auth.user.fullNameEn,
          actorRole: auth.effectiveRole,
          actionFa: `تایید تک‌کلیکی قیمت CRC (${prop.proposed_price_toman.toLocaleString()} تومان)`,
          actionEn: `Approved CRC +15% price proposal ${id} -> ${prop.proposed_price_toman.toLocaleString()} Toman`,
          target: `pricing/${prop.kit_id}`,
          severity: 'warning',
        });

        res.json({ ok: true });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در تایید قیمت.', errorEn: 'Failed to approve proposal.' });
      }
    }
  );

  router.post(
    '/executive/proposals/:id/reject',
    requireAuth,
    requirePermission('pricing:master'),
    (req: AuthedRequest, res) => {
      const id = String(req.params.id);
      db.prepare("UPDATE price_proposals SET status = 'rejected' WHERE id = ?").run(id);
      res.json({ ok: true });
    }
  );

  router.patch(
    '/executive/kits/:id/pricing',
    requireAuth,
    requirePermission('pricing:master'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      const marginPct = Math.max(5, Math.min(200, Number(req.body?.marginPct) || 30));

      const kit = db.prepare('SELECT id, name_en, base_cost_toman FROM kits WHERE id = ?').get(id) as
        | { id: string; name_en: string; base_cost_toman: number }
        | undefined;
      if (!kit) {
        res.status(404).json({ errorFa: 'کیت یافت نشد.', errorEn: 'Kit not found.' });
        return;
      }

      const crcBufferedCost = Math.round(kit.base_cost_toman * 1.15);
      const newApprovedPrice = Math.round(crcBufferedCost * (1 + marginPct / 100));

      db.prepare(
        `UPDATE kits SET crc_margin_pct = ?, approved_price_toman = ?, updated_at = ? WHERE id = ?`
      ).run(marginPct, newApprovedPrice, new Date().toISOString(), id);

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `تنظیم دستی حاشیه سود ${kit.name_en} به ${marginPct}%`,
        actionEn: `Adjusted ${kit.name_en} CRC margin to ${marginPct}% (${newApprovedPrice.toLocaleString()} Toman)`,
        target: `pricing/${id}`,
        severity: 'warning',
      });

      res.json({ ok: true, approvedPriceToman: newApprovedPrice });
    }
  );

  // ------------------------------------------------------------------
  // 5. VIP OEM PORTAL (/vip-portal) — VIP_CLIENT + VISITOR + SUPER_ADMIN
  // ------------------------------------------------------------------
  router.get('/vip/portal', requireAuth, requirePermission('vip:catalog'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const catalog = db
      .prepare(
        `SELECT id, code, name_fa AS nameFa, name_en AS nameEn, category,
                sub_assembly_stock AS subAssemblyStock, monthly_buffer_target AS monthlyBufferTarget,
                bom_revision AS bomRevision, approved_price_toman AS approvedPriceToman,
                updated_at AS updatedAt
         FROM kits ORDER BY code ASC`
      )
      .all();

    const orders =
      auth.effectiveRole === 'vip_client' || auth.effectiveRole === 'super_admin'
        ? db
            .prepare(
              `SELECT o.id, o.client_name AS clientName, o.kit_id AS kitId,
                      k.name_fa AS kitNameFa, k.name_en AS kitNameEn,
                      o.qty, o.is_custom_board AS isCustomBoard, o.mode,
                      o.scrap_allowance_pct AS scrapAllowancePct, o.variant_spec AS variantSpec,
                      o.total_irr AS totalIrr, o.prepayment_pct AS prepaymentPct,
                      o.deposit_paid AS depositPaid, o.balance_paid AS balancePaid,
                      o.deposit_due_at AS depositDueAt, o.delivery_due_at AS deliveryDueAt,
                      o.hold_expires_at AS holdExpiresAt, o.sla_state AS slaState,
                      o.store_credit_irr AS storeCreditIrr, o.status, o.created_at AS createdAt
               FROM production_orders o
               JOIN kits k ON k.id = o.kit_id
               WHERE o.client_user_id = ? OR ? = 'super_admin'
               ORDER BY o.created_at DESC LIMIT 15`
            )
            .all(auth.user.id, auth.effectiveRole)
        : [];

    const inquiries = db
      .prepare(
        `SELECT id, submitted_by_name AS submittedByName, submitted_by_email AS submittedByEmail,
                message, status, created_at AS createdAt
         FROM quote_inquiries WHERE submitted_by_user_id = ? ORDER BY created_at DESC LIMIT 15`
      )
      .all(auth.user.id);

    res.json({ catalog, orders, inquiries });
  });

  router.post('/vip/orders', requireAuth, requirePermission('vip:orders'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const kitId = typeof req.body?.kitId === 'string' ? req.body.kitId : '';
    const qty = Math.max(1, Math.min(200, Math.round(Number(req.body?.qty) || 1)));
    const isCustomBoard = Boolean(req.body?.isCustomBoard);
    const variantSpec =
      typeof req.body?.variantSpec === 'string' && req.body.variantSpec.trim()
        ? req.body.variantSpec.trim().slice(0, 180)
        : null;

    try {
      const result = scheduleHybridProductionOrder({
        clientUserId: auth.user.id,
        clientName: auth.user.fullNameEn,
        kitId,
        qty,
        isCustomBoard,
        scrapPct: 2.5,
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
      });

      const kitRow = db.prepare('SELECT approved_price_toman FROM kits WHERE id = ?').get(kitId) as
        | { approved_price_toman: number }
        | undefined;
      const defaultTaxPct = getSystemSettingNum('default_tax_pct', 0);
      const defaultPrepaymentPct = getSystemSettingNum('default_prepayment_pct', 50);
      const depositDays = getSystemSettingNum('prepayment_deadline_days', 5);
      const subtotalIrr = (kitRow?.approved_price_toman ?? 12500000) * 10 * qty;
      const totalIrr = Math.round(subtotalIrr * (1 + defaultTaxPct / 100));
      const depositDue = new Date(Date.now() + depositDays * 86400000).toISOString();
      const deliveryDue = new Date(Date.now() + 14 * 86400000).toISOString();

      db.prepare(
        `UPDATE production_orders
         SET variant_spec = ?, total_irr = ?, prepayment_pct = ?,
             deposit_due_at = ?, delivery_due_at = ?, sla_state = 'AWAITING_DEPOSIT'
         WHERE id = ?`
      ).run(variantSpec, totalIrr, defaultPrepaymentPct, depositDue, deliveryDue, result.orderId);

      res.status(201).json(result);
    } catch {
      res.status(404).json({ errorFa: 'کیت یافت نشد.', errorEn: 'Kit not found.' });
    }
  });

  router.post('/inquiries', requireAuth, requirePermission('quotes:request'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (message.length < 5) {
      res.status(400).json({
        errorFa: 'شرح استعلام باید حداقل ۵ کاراکتر باشد.',
        errorEn: 'Please provide at least 5 characters.',
      });
      return;
    }

    const id = `INQ-${Date.now().toString().slice(-6)}`;
    db.prepare(
      `INSERT INTO quote_inquiries (id, submitted_by_user_id, submitted_by_name, submitted_by_email, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'new', ?)`
    ).run(id, auth.user.id, auth.user.fullNameEn, auth.user.email, message, new Date().toISOString());

    res.status(201).json({ ok: true, id });
  });

  // ------------------------------------------------------------------
  // 6. ADMIN-ONLY USER DIRECTORY & GRANULAR ACCESS CONTROL
  // ------------------------------------------------------------------
  router.get('/users', requireAuth, requirePermission('users:view'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all() as unknown as UserRow[];
    res.json({ users: rows.map(mapUserRow) });
  });

  router.post('/users', requireAuth, requirePermission('users:manage'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const fullNameFa = typeof req.body?.fullNameFa === 'string' ? req.body.fullNameFa.trim() : '';
    const fullNameEn = typeof req.body?.fullNameEn === 'string' ? req.body.fullNameEn.trim() : '';
    const rawUsername = typeof req.body?.username === 'string' ? normalizeUsername(req.body.username) : '';
    const rawPhone = typeof req.body?.phone === 'string' ? normalizePhone(req.body.phone) : '';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = req.body?.role;
    const departmentFa = typeof req.body?.departmentFa === 'string' ? req.body.departmentFa.trim() : '';
    const departmentEn = typeof req.body?.departmentEn === 'string' ? req.body.departmentEn.trim() : '';
    const rawCustomPerms = req.body?.customPermissions;
    const customPermsJson = Array.isArray(rawCustomPerms)
      ? JSON.stringify(
          rawCustomPerms.filter(
            (p): p is Permission =>
              isValidPermission(p) &&
              (role === 'super_admin' || (p !== 'users:view' && p !== 'users:manage' && p !== 'roles:assign'))
          )
        )
      : null;

    if (!isValidRole(role) || (!fullNameFa && !fullNameEn) || password.length < 6) {
      res.status(400).json({
        errorFa: 'نام، نقش معتبر و رمز عبور حداقل ۶ کاراکتری الزامی است.',
        errorEn: 'Name, valid role, and password (min 6 chars) are required.',
      });
      return;
    }

    if (rawUsername.length < 3) {
      res.status(400).json({
        errorFa: 'نام کاربری باید حداقل ۳ کاراکتر انگلیسی/عددی باشد.',
        errorEn: 'Username must be at least 3 alphanumeric characters.',
      });
      return;
    }

    if (rawPhone && !isValidPhoneNumber(rawPhone)) {
      res.status(400).json({
        errorFa: 'فرمت شماره موبایل معتبر نیست (مثال: 09123456789).',
        errorEn: 'Invalid phone number format (e.g. 09123456789 or +989123456789).',
      });
      return;
    }

    const email = rawEmail && isValidEmail(rawEmail) ? rawEmail : `${rawUsername}@oxide-tech.local`;

    const existingConflict = db
      .prepare(
        `SELECT id FROM users
         WHERE lower(username) = ? OR lower(email) = ? OR (? != '' AND phone = ?)`
      )
      .get(rawUsername, email, rawPhone, rawPhone);
    if (existingConflict) {
      res.status(409).json({
        errorFa: 'نام کاربری، شماره موبایل یا ایمیل تکراری است.',
        errorEn: 'Username, phone number, or email already exists.',
      });
      return;
    }

    const rawPayType = typeof req.body?.payType === 'string' ? req.body.payType.toUpperCase() : 'PIECE_RATE';
    const payType = ['PIECE_RATE', 'MONTHLY_SALARY', 'HYBRID'].includes(rawPayType)
      ? rawPayType
      : role === 'worker'
      ? 'PIECE_RATE'
      : 'MONTHLY_SALARY';
    const monthlySalaryIrr = Math.max(0, Math.round(Number(req.body?.monthlySalaryIrr) || 0));
    const assignedWorkstations = Array.isArray(req.body?.assignedWorkstations)
      ? (req.body.assignedWorkstations as unknown[])
          .map((w) => String(w).trim())
          .filter(Boolean)
          .slice(0, 8)
          .join(',')
      : typeof req.body?.assignedWorkstations === 'string'
      ? req.body.assignedWorkstations.trim().slice(0, 200)
      : '';

    const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    const id = `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO users (
        id, username, full_name_fa, full_name_en, email, password_hash, role,
        department_fa, department_en, employee_code, phone, phone_verified, custom_permissions_json,
        pay_type, monthly_salary_irr, assigned_workstations, status, created_at, last_login_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'active', ?, NULL)`
    ).run(
      id,
      rawUsername,
      fullNameFa || fullNameEn,
      fullNameEn || fullNameFa,
      email,
      hashPassword(password),
      role,
      departmentFa || role,
      departmentEn || role,
      `OX-${countRow.count + 110}`,
      rawPhone || null,
      customPermsJson,
      payType,
      monthlySalaryIrr,
      assignedWorkstations,
      now
    );

    if (role === 'worker') {
      db.prepare(
        `INSERT OR IGNORE INTO worker_metrics (worker_id, piecework_units, piecework_earned_toman, open_advance_toman, strikes, penalties_toman, last_qa_note)
         VALUES (?, 0, 0, 0, 0, 0, '')`
      ).run(id);
    }

    insertAuditLog({
      actorName: auth.user.fullNameEn,
      actorRole: auth.effectiveRole,
      actionFa: `ایجاد کاربر جدید ${rawUsername} با نقش ${role} (${payType})`,
      actionEn: `Admin created user ${rawUsername} (${role}, ${payType})`,
      target: `users/${rawUsername}`,
      severity: 'warning',
      ipAddress: req.ip,
    });

    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
    res.status(201).json({ user: mapUserRow(row) });
  });

  // Admin: Update User Compensation, Workstations & Optional Phone Profile
  router.patch('/users/:id/profile', requireAuth, requirePermission('users:manage'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const targetId = String(req.params.id);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as unknown as UserRow | undefined;
    if (!existing) {
      res.status(404).json({ errorFa: 'کاربر یافت نشد.', errorEn: 'User not found.' });
      return;
    }

    const rawPayType = typeof req.body?.payType === 'string' ? req.body.payType.toUpperCase() : existing.pay_type || 'PIECE_RATE';
    const nextPayType = ['PIECE_RATE', 'MONTHLY_SALARY', 'HYBRID'].includes(rawPayType)
      ? rawPayType
      : 'PIECE_RATE';
    const nextSalary =
      req.body?.monthlySalaryIrr !== undefined
        ? Math.max(0, Math.round(Number(req.body.monthlySalaryIrr) || 0))
        : Number(existing.monthly_salary_irr ?? 0);
    const nextStations = Array.isArray(req.body?.assignedWorkstations)
      ? (req.body.assignedWorkstations as unknown[])
          .map((s) => String(s).trim())
          .filter(Boolean)
          .join(',')
      : typeof req.body?.assignedWorkstations === 'string'
      ? req.body.assignedWorkstations.trim()
      : existing.assigned_workstations || '';

    db.prepare(
      `UPDATE users SET pay_type = ?, monthly_salary_irr = ?, assigned_workstations = ? WHERE id = ?`
    ).run(nextPayType, nextSalary, nextStations, targetId);

    insertAuditLog({
      actorName: auth.user.fullNameEn,
      actorRole: auth.effectiveRole,
      actionFa: `به‌روزرسانی پروفایل حقوق و ایستگاه کاربر ${existing.username || targetId}`,
      actionEn: `Admin updated compensation/workstations for ${existing.username || targetId}`,
      target: `users/${targetId}`,
      severity: 'info',
      ipAddress: req.ip,
    });

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as unknown as UserRow;
    res.json({ user: mapUserRow(updated) });
  });

  router.patch('/users/:id/role', requireAuth, requirePermission('roles:assign'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const targetId = String(req.params.id);
    const newRole = req.body?.role;
    if (!isValidRole(newRole) || targetId === auth.user.id) {
      res.status(400).json({ errorFa: 'تغییر نقش مجاز نیست.', errorEn: 'Invalid role assignment.' });
      return;
    }
    db.prepare('UPDATE users SET role = ?, custom_permissions_json = NULL WHERE id = ?').run(newRole, targetId);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);

    insertAuditLog({
      actorName: auth.user.fullNameEn,
      actorRole: auth.effectiveRole,
      actionFa: `تغییر نقش کاربر ${targetId} به ${newRole}`,
      actionEn: `Admin changed role of ${targetId} to ${newRole}`,
      target: `users/${targetId}`,
      severity: 'warning',
      ipAddress: req.ip,
    });

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as unknown as UserRow | undefined;
    res.json({ user: updated ? mapUserRow(updated) : null });
  });

  // Admin-only Granular Access Control Override (custom permissions per user)
  router.patch('/users/:id/access', requireAuth, requirePermission('roles:assign'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const targetId = String(req.params.id);
    if (targetId === auth.user.id) {
      res.status(400).json({ errorFa: 'دسترسی مدیر کل همواره کامل است.', errorEn: 'Admin always retains full access.' });
      return;
    }

    const rawPerms = req.body?.customPermissions;
    let serialized: string | null = null;
    if (rawPerms === null) {
      serialized = null; // Reset to role defaults
    } else if (Array.isArray(rawPerms)) {
      // Never allow granting users:view / users:manage / roles:assign to non-admin accounts
      const sanitized = rawPerms.filter(
        (p): p is Permission =>
          isValidPermission(p) && p !== 'users:view' && p !== 'users:manage' && p !== 'roles:assign'
      );
      serialized = JSON.stringify(sanitized);
    } else {
      res.status(400).json({ errorFa: 'فرمت مجوزها نامعتبر است.', errorEn: 'Invalid permissions payload.' });
      return;
    }

    db.prepare('UPDATE users SET custom_permissions_json = ? WHERE id = ?').run(serialized, targetId);
    insertAuditLog({
      actorName: auth.user.fullNameEn,
      actorRole: auth.effectiveRole,
      actionFa: `بروزرسانی دسترسی اختصاصی کاربر ${targetId}`,
      actionEn: `Admin updated granular access controls for ${targetId}`,
      target: `users/${targetId}`,
      severity: 'warning',
      ipAddress: req.ip,
      diffJson: serialized,
    });

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as unknown as UserRow | undefined;
    res.json({ user: updated ? mapUserRow(updated) : null });
  });

  router.patch('/users/:id/status', requireAuth, requirePermission('users:manage'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const targetId = String(req.params.id);
    const status = req.body?.status;
    if ((status !== 'active' && status !== 'pending' && status !== 'suspended') || targetId === auth.user.id) {
      res.status(400).json({ errorFa: 'عملیات نامعتبر است.', errorEn: 'Invalid status update.' });
      return;
    }
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, targetId);
    if (status === 'suspended') {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    }
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as unknown as UserRow | undefined;
    res.json({ user: updated ? mapUserRow(updated) : null });
  });

  router.patch('/users/:id/password', requireAuth, requirePermission('users:manage'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const targetId = String(req.params.id);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 256) {
      res.status(400).json({ errorFa: 'حداقل ۶ کاراکتر.', errorEn: 'Password must be 6-256 characters.' });
      return;
    }
    const existing = db.prepare('SELECT id, username FROM users WHERE id = ?').get(targetId) as
      | { id: string; username: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ errorFa: 'کاربر یافت نشد.', errorEn: 'User not found.' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), targetId);
    // Revoke all active sessions for the user whose password was reset
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);

    insertAuditLog({
      actorName: auth.user.fullNameEn,
      actorRole: auth.effectiveRole,
      actionFa: `بازنشانی رمز عبور و ابطال نشست‌های فعال کاربر ${existing.username}`,
      actionEn: `Admin reset password and revoked active sessions for ${existing.username}`,
      target: `users/${targetId}`,
      severity: 'warning',
      ipAddress: req.ip,
    });

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as unknown as UserRow | undefined;
    res.json({ user: updated ? mapUserRow(updated) : null });
  });

  router.delete('/users/:id', requireAuth, requirePermission('users:manage'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const targetId = String(req.params.id);
    if (targetId === auth.user.id) {
      res.status(400).json({ errorFa: 'امکان حذف حساب فعلی وجود ندارد.', errorEn: 'Cannot delete self.' });
      return;
    }
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    db.prepare('DELETE FROM webauthn_credentials WHERE user_id = ?').run(targetId);
    db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
    insertAuditLog({
      actorName: auth.user.fullNameEn,
      actorRole: auth.effectiveRole,
      actionFa: `حذف حساب کاربری و ابطال تمام نشست‌های ${targetId}`,
      actionEn: `Admin deleted user ${targetId} and revoked sessions`,
      target: `users/${targetId}`,
      severity: 'warning',
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  });

  router.patch('/invoices/:id/pay', requireAuth, requirePermission('finance:manage'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    db.prepare("UPDATE invoices SET status = 'paid' WHERE id = ?").run(id);
    res.json({ ok: true });
  });

  router.patch('/profile', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const hasNameFa = typeof req.body?.fullNameFa === 'string';
    const hasNameEn = typeof req.body?.fullNameEn === 'string';
    const fullNameFa = hasNameFa ? req.body.fullNameFa.trim() : auth.user.fullNameFa;
    const fullNameEn = hasNameEn ? req.body.fullNameEn.trim() : auth.user.fullNameEn;

    if (fullNameFa.length < 2 || fullNameFa.length > 100 || fullNameEn.length < 2 || fullNameEn.length > 100) {
      res.status(400).json({
        errorFa: 'نام و نام خانوادگی باید بین ۲ تا ۱۰۰ کاراکتر باشد.',
        errorEn: 'Full name must be between 2 and 100 characters.',
      });
      return;
    }

    const departmentFa =
      typeof req.body?.departmentFa === 'string'
        ? req.body.departmentFa.trim().slice(0, 100)
        : auth.user.departmentFa;
    const departmentEn =
      typeof req.body?.departmentEn === 'string'
        ? req.body.departmentEn.trim().slice(0, 100)
        : auth.user.departmentEn;

    const currentPhone = auth.user.phone || null;
    let nextPhone: string | null = currentPhone;
    let phoneChanged = false;

    if (typeof req.body?.phone === 'string') {
      const trimmedPhone = req.body.phone.trim();
      if (!trimmedPhone) {
        nextPhone = null;
        phoneChanged = currentPhone !== null;
      } else {
        const normalized = normalizePhone(trimmedPhone);
        if (!isValidPhoneNumber(normalized)) {
          res.status(400).json({
            errorFa: 'فرمت شماره موبایل معتبر نیست (مثال: 09123456789).',
            errorEn: 'Invalid phone number format (e.g. 09123456789 or +989123456789).',
          });
          return;
        }
        const conflict = db
          .prepare('SELECT id FROM users WHERE phone = ? AND id != ?')
          .get(normalized, auth.user.id);
        if (conflict) {
          res.status(409).json({
            errorFa: 'این شماره موبایل برای حساب دیگری ثبت شده است.',
            errorEn: 'This phone number is already associated with another account.',
          });
          return;
        }
        nextPhone = normalized;
        phoneChanged = normalized !== currentPhone;
      }
    }

    if (phoneChanged) {
      db.prepare(
        `UPDATE users SET full_name_fa = ?, full_name_en = ?, department_fa = ?, department_en = ?, phone = ?, phone_verified = 0 WHERE id = ?`
      ).run(fullNameFa, fullNameEn, departmentFa, departmentEn, nextPhone, auth.user.id);
    } else {
      db.prepare(
        `UPDATE users SET full_name_fa = ?, full_name_en = ?, department_fa = ?, department_en = ? WHERE id = ?`
      ).run(fullNameFa, fullNameEn, departmentFa, departmentEn, auth.user.id);
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(auth.user.id) as unknown as UserRow;
    res.json({ user: mapUserRow(updated) });
  });

  // Mount Phase 1-10 Oxide-OS ERP Pillars
  mountErpRoutes(router, requireAuth, requirePermission);

  // Mount Phase 7, 8, 9 & 11 Modular Domain Routers
  mountPricingRoutes(router, requireAuth, requirePermission);
  mountCmsRoutes(router, requireAuth, requirePermission);
  mountCartRoutes(router, requireAuth, requirePermission, scheduleHybridProductionOrder);

  return router;
}
