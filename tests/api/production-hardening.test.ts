import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';

// Run production-hardening integration suite against an isolated in-memory SurrealDB instance
process.env.SURREALDB_URL = 'mem://';

const {
  db,
  flushSurrealSync,
  getSystemSettingBool,
  initSurrealPersistence,
  postBalancedJournalEntry,
  runInTransaction,
  shutdownDatabase,
  surrealCacheDelete,
  surrealCacheGet,
  surrealCacheSet,
  surrealQuery,
  surrealRateLimitHit,
  syncAllTablesToSurreal,
} = await import('../../server/db.ts');
const { runMasterFixtureSeed } = await import('../../server/seed.ts');
const { runHourlyMaintenanceCycle } = await import('../../server/jobs/slaWorker.ts');
const { createApiRouter } = await import('../../server/routes.ts');
const { oxideEventBus } = await import('../../server/kernel/eventBus.ts');
const {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  roleHasPermission,
  userHasPermission,
  verifyPassword,
} = await import('../../server/security.ts');
const { calculateCashAdvanceRollover } = await import('../../packages/shared/oxideMath.ts');

let baseUrl = '';
let server: ReturnType<express.Express['listen']> | null = null;

function createSessionForUser(userId: string): string {
  const userRow = db
    .prepare('SELECT role FROM users WHERE id = ?')
    .get(userId) as { role: string };
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, effective_role, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(tokenHash, userId, userRow.role, now.toISOString(), expires);
  return rawToken;
}

test.before(async () => {
  await initSurrealPersistence();
  runMasterFixtureSeed();
  await syncAllTablesToSurreal();
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.use('/api', createApiRouter());

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server!.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server!.close(() => resolve()));
  }
  await shutdownDatabase();
});

test('Master fixture seeder is strictly idempotent with 7 VIP OEMs, 1400–1405 costs, and zero-hardcode toggles', () => {
  const firstRun = runMasterFixtureSeed();
  const secondRun = runMasterFixtureSeed();

  assert.equal(secondRun.vipClients, firstRun.vipClients, 'VIP client count must remain idempotent');
  assert.ok(secondRun.vipClients >= 7, `Expected >= 7 VIP OEMs, got ${secondRun.vipClients}`);
  assert.equal(secondRun.historicalCosts, firstRun.historicalCosts, 'Historical board costs must remain idempotent');
  assert.ok(secondRun.historicalCosts >= 6, 'Expected full 1400-1405 historical board cost series');

  const oemCodes = (
    db.prepare("SELECT employee_code FROM users WHERE role = 'vip_client'").all() as unknown as Array<{
      employee_code: string;
    }>
  ).map((u) => u.employee_code);

  for (const expectedCode of [
    'VIP-101',
    'VIP-102',
    'VIP-103',
    'VIP-104',
    'VIP-105',
    'VIP-106',
    'VIP-108',
  ]) {
    assert.ok(oemCodes.includes(expectedCode), `Missing VIP OEM fixture code: ${expectedCode}`);
  }

  assert.equal(getSystemSettingBool('require_sms_verification', true), false);
  assert.equal(getSystemSettingBool('enable_lot_qr_stickers', true), false);
});

test('Atomic runInTransaction rolls back completely on failure and nests cleanly inside BEGIN IMMEDIATE', () => {
  const refTag = `ROLLBACK-QA-${Date.now()}`;
  const partBefore = db
    .prepare('SELECT part_code, stock_qty FROM stores_parts LIMIT 1')
    .get() as { part_code: string; stock_qty: number };

  assert.throws(() => {
    runInTransaction(() => {
      postBalancedJournalEntry({
        voucherType: 'ROLLBACK_TEST',
        referenceNo: refTag,
        memo: 'Should be completely rolled back',
        createdBy: 'QA Test',
        lines: [
          { accountCode: '1010', debitIrr: 2500000, creditIrr: 0 },
          { accountCode: '4010', debitIrr: 0, creditIrr: 2500000 },
        ],
      });
      db.prepare('UPDATE stores_parts SET stock_qty = stock_qty + 999 WHERE part_code = ?').run(
        partBefore.part_code
      );
      throw new Error('SIMULATED_CRASH_MID_TRANSACTION');
    });
  }, /SIMULATED_CRASH_MID_TRANSACTION/);

  const leakedJournal = db
    .prepare('SELECT id FROM journal_entries WHERE reference_no = ?')
    .get(refTag);
  assert.equal(leakedJournal, undefined, 'Rolled-back journal entry must not persist');

  const partAfter = db
    .prepare('SELECT stock_qty FROM stores_parts WHERE part_code = ?')
    .get(partBefore.part_code) as { stock_qty: number };
  assert.equal(partAfter.stock_qty, partBefore.stock_qty, 'Rolled-back stock update must not persist');

  // Verify nested SAVEPOINT inside legacy BEGIN IMMEDIATE commits atomically
  const nestedRef = `NESTED-OK-${Date.now()}`;
  db.exec('BEGIN IMMEDIATE');
  try {
    postBalancedJournalEntry({
      voucherType: 'NESTED_TEST',
      referenceNo: nestedRef,
      memo: 'Nested SAVEPOINT journal inside BEGIN IMMEDIATE',
      createdBy: 'QA Test',
      lines: [
        { accountCode: '1010', debitIrr: 500000, creditIrr: 0 },
        { accountCode: '4010', debitIrr: 0, creditIrr: 500000 },
      ],
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const persistedNested = db
    .prepare('SELECT id FROM journal_entries WHERE reference_no = ?')
    .get(nestedRef);
  assert.ok(persistedNested, 'Nested SAVEPOINT journal must commit with outer transaction');

  // Verify Cash-Advance negative balance rollover math
  const rollover = calculateCashAdvanceRollover({
    earnedPieceworkIrr: 12_000_000,
    penaltiesIrr: 1_000_000,
    priorDebtIrr: 5_000_000,
    newAdvanceIrr: 10_000_000,
  });
  assert.equal(rollover.netPayableIrr, 0);
  assert.equal(rollover.nextDebtRolloverIrr, 4_000_000);
});

test('Two-Step Payment SLA Boundaries: Day 4 stays active (+warning) vs Day 6 auto-cancels; Day D+9 holds (+reminder) vs Day D+11 converts to Store Credit', () => {
  const now = Date.now();
  const h = 3600 * 1000;
  const created = new Date(now - 4 * 24 * h).toISOString();
  const kitId = (db.prepare('SELECT id FROM kits LIMIT 1').get() as { id: string }).id;

  const insertOrder = db.prepare(
    `INSERT INTO production_orders (
      id, client_name, kit_id, qty, mode, status, sla_state,
      prepayment_pct, deposit_paid, balance_paid,
      deposit_due_at, hold_expires_at, total_irr, store_credit_irr, created_at
    ) VALUES (?, ?, ?, 5, 'MTO_CASCADE', 'Pending', ?, 50, ?, 0, ?, ?, ?, 0, ?)`
  );

  // Day 4 (18h remaining before Day-5 deposit cutoff) -> MUST stay AWAITING_DEPOSIT & fire Day-4 warning
  insertOrder.run(
    'ORD-SLA-D4',
    'Shakibaei Industrial',
    kitId,
    'AWAITING_DEPOSIT',
    0,
    new Date(now + 18 * h).toISOString(),
    null,
    80_000_000,
    created
  );

  // Day 6 (24h past Day-5 deposit cutoff) -> MUST auto-cancel as CANCELLED_UNPAID
  insertOrder.run(
    'ORD-SLA-D6',
    'Tashakor Industrial',
    kitId,
    'AWAITING_DEPOSIT',
    0,
    new Date(now - 24 * h).toISOString(),
    null,
    80_000_000,
    created
  );

  // Day D+9 (24h remaining before Day D+10 delivery hold expiry) -> MUST stay DELIVERY_HOLD & fire Day-8 reminder
  insertOrder.run(
    'ORD-SLA-H9',
    'Monzavi Industrial',
    kitId,
    'DELIVERY_HOLD',
    1,
    new Date(now - 10 * 24 * h).toISOString(),
    new Date(now + 24 * h).toISOString(),
    100_000_000,
    created
  );

  // Day D+11 (24h past Day D+10 delivery hold expiry) -> MUST convert 50% deposit (50M IRR) to VIP Store Credit
  insertOrder.run(
    'ORD-SLA-H11',
    'Kermani Industrial',
    kitId,
    'DELIVERY_HOLD',
    1,
    new Date(now - 12 * 24 * h).toISOString(),
    new Date(now - 24 * h).toISOString(),
    100_000_000,
    created
  );

  runHourlyMaintenanceCycle('SLA Boundary QA');

  const d4 = db
    .prepare("SELECT sla_state FROM production_orders WHERE id = 'ORD-SLA-D4'")
    .get() as { sla_state: string };
  assert.equal(d4.sla_state, 'AWAITING_DEPOSIT', 'Day-4 order must NOT be cancelled early');

  const d4Warn = db
    .prepare(
      "SELECT id FROM comms_notifications WHERE ref_entity_id = 'ORD-SLA-D4' AND event_type = 'DAY4_DEPOSIT_WARNING'"
    )
    .get();
  assert.ok(d4Warn, 'Day-4 order must queue DAY4_DEPOSIT_WARNING notification');

  const d6 = db
    .prepare("SELECT sla_state FROM production_orders WHERE id = 'ORD-SLA-D6'")
    .get() as { sla_state: string };
  assert.equal(d6.sla_state, 'CANCELLED_UNPAID', 'Day-6 unpaid order must auto-cancel');

  const h9 = db
    .prepare("SELECT sla_state, store_credit_irr FROM production_orders WHERE id = 'ORD-SLA-H9'")
    .get() as { sla_state: string; store_credit_irr: number };
  assert.equal(h9.sla_state, 'DELIVERY_HOLD', 'Day D+9 order must stay in DELIVERY_HOLD');
  assert.equal(h9.store_credit_irr, 0);

  const h9Warn = db
    .prepare(
      "SELECT id FROM comms_notifications WHERE ref_entity_id = 'ORD-SLA-H9' AND event_type = 'DAY8_BALANCE_REMINDER'"
    )
    .get();
  assert.ok(h9Warn, 'Day D+9 order must queue DAY8_BALANCE_REMINDER notification');

  const h11 = db
    .prepare("SELECT sla_state, store_credit_irr FROM production_orders WHERE id = 'ORD-SLA-H11'")
    .get() as { sla_state: string; store_credit_irr: number };
  assert.equal(h11.sla_state, 'CANCELLED_TO_CREDIT', 'Day D+11 order must convert to store credit');
  assert.equal(h11.store_credit_irr, 50_000_000, 'Store credit must equal 50% prepayment deposit');
});

test('Dynamic Pricing Engine HTTP Rules #1 (Cheaper Buy -> GL 4300, Kits Unchanged) & #3 (Over-Ref Buy -> BOM Kit Reprice Cascade)', async () => {
  const adminToken = createSessionForUser('usr-fateh-01');
  const part = db
    .prepare(
      'SELECT part_code, reference_price_irr, unit_price_toman FROM stores_parts WHERE reference_price_irr > 100000 LIMIT 1'
    )
    .get() as { part_code: string; reference_price_irr: number; unit_price_toman: number };

  assert.ok(part, 'Seeded stores part with reference_price_irr > 100,000 IRR required');

  // Snapshot kit prices before Rule #1 cheaper purchase
  const kitsBefore = db
    .prepare('SELECT id, approved_price_toman FROM kits ORDER BY id')
    .all() as unknown as Array<{ id: string; approved_price_toman: number }>;

  const cheaperUnitIrr = Math.round(part.reference_price_irr * 0.8);
  const qty = 50;
  const expectedMarginIrr = (part.reference_price_irr - cheaperUnitIrr) * qty;

  const gl4300Before =
    (
      db
        .prepare("SELECT COALESCE(SUM(credit_irr), 0) AS total FROM journal_lines WHERE account_code = '4300'")
        .get() as { total: number }
    ).total || 0;

  const resRule1 = await fetch(`${baseUrl}/api/pricing/purchase-evaluate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      partCode: part.part_code,
      qty,
      buyUnitIrr: cheaperUnitIrr,
    }),
  });
  assert.equal(resRule1.status, 201, 'Rule #1 purchase-evaluate must return 201 Created');
  const bodyRule1 = (await resRule1.json()) as {
    ok: boolean;
    ruleTriggered: string;
    marginCapturedIrr: number;
  };
  assert.equal(bodyRule1.ok, true);
  assert.equal(bodyRule1.ruleTriggered, 'CHEAPER_BUY_MARGIN_CAPTURED');
  assert.equal(bodyRule1.marginCapturedIrr, expectedMarginIrr);

  const gl4300After =
    (
      db
        .prepare("SELECT COALESCE(SUM(credit_irr), 0) AS total FROM journal_lines WHERE account_code = '4300'")
        .get() as { total: number }
    ).total || 0;
  assert.equal(
    gl4300After - gl4300Before,
    expectedMarginIrr,
    'GL 4300 Procurement Profit Margin must be credited by exact savings'
  );

  // Kits must remain 100% unchanged after cheaper buy
  const kitsAfterRule1 = db
    .prepare('SELECT id, approved_price_toman FROM kits ORDER BY id')
    .all() as unknown as Array<{ id: string; approved_price_toman: number }>;
  assert.deepEqual(kitsAfterRule1, kitsBefore, 'Cheaper buy must NEVER reduce board sale prices');

  // Rule #3: Over-reference purchase with live BOM cascade
  const overRefUnitIrr = Math.round(part.reference_price_irr * 1.35);
  const resRule3 = await fetch(`${baseUrl}/api/pricing/purchase-evaluate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      partCode: part.part_code,
      qty: 20,
      buyUnitIrr: overRefUnitIrr,
      applyCascadeLive: true,
    }),
  });
  assert.equal(resRule3.status, 201, 'Rule #3 purchase-evaluate must return 201 Created');
  const bodyRule3 = (await resRule3.json()) as {
    ok: boolean;
    ruleTriggered: string;
    affectedKitsCount: number;
  };
  assert.equal(bodyRule3.ruleTriggered, 'OVER_REF_BOARD_CASCADE');
  assert.ok(bodyRule3.affectedKitsCount >= 1, 'Rule #3 must cascade to at least one BOM kit');

  const updatedPart = db
    .prepare('SELECT reference_price_irr FROM stores_parts WHERE part_code = ?')
    .get(part.part_code) as { reference_price_irr: number };
  assert.equal(updatedPart.reference_price_irr, overRefUnitIrr, 'Reference price must upgrade to buyUnitIrr');

  const kitsAfterRule3 = db
    .prepare('SELECT id, approved_price_toman FROM kits ORDER BY id')
    .all() as unknown as Array<{ id: string; approved_price_toman: number }>;
  const anyKitPriceIncreased = kitsAfterRule3.some((k, idx) => k.approved_price_toman > kitsBefore[idx].approved_price_toman);
  assert.equal(anyKitPriceIncreased, true, 'Over-reference purchase cascade must reprice affected kit upward');
});

test('Consolidated CRM v2 routes, RBAC HTTP isolation (worker/vip_client 403), and scrypt password verification', async () => {
  // Password hashing & verification
  const hashed = hashPassword('OxideSecure#2026!');
  assert.equal(verifyPassword('OxideSecure#2026!', hashed), true);
  assert.equal(verifyPassword('wrong-password', hashed), false);

  // Role matrix assertions
  assert.equal(roleHasPermission('worker', 'workorders:execute'), true);
  assert.equal(roleHasPermission('worker', 'pricing:master'), false);
  assert.equal(roleHasPermission('worker', 'finance:manage'), false);
  assert.equal(userHasPermission('operations', ['users:manage'], 'users:manage'), false, 'User management must remain super_admin only');
  assert.equal(userHasPermission('super_admin', null, 'users:manage'), true);

  const opsToken = createSessionForUser('usr-faez-01');
  const workerToken = createSessionForUser('usr-karen-01');
  const vipUser = db
    .prepare("SELECT id FROM users WHERE role = 'vip_client' LIMIT 1")
    .get() as { id: string };
  const vipToken = createSessionForUser(vipUser.id);

  // Consolidated CRM leads route works for Operations
  const crmGet = await fetch(`${baseUrl}/api/crm/leads`, {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(crmGet.status, 200, 'Consolidated GET /api/crm/leads must return 200 for operations');
  const crmPayload = (await crmGet.json()) as { leads: unknown[] };
  assert.ok(Array.isArray(crmPayload.leads), 'CRM leads response must contain leads array');

  // Strict RBAC isolation: worker gets 403 on pricing, CRM, and executive analytics
  for (const endpoint of [
    { path: '/api/crm/leads', method: 'GET' },
    { path: '/api/executive/telemetry/history', method: 'GET' },
  ]) {
    const workerRes = await fetch(`${baseUrl}${endpoint.path}`, {
      method: endpoint.method,
      headers: { Authorization: `Bearer ${workerToken}` },
    });
    assert.equal(
      workerRes.status,
      403,
      `Worker must receive 403 Forbidden on ${endpoint.path}, got ${workerRes.status}`
    );
  }

  const workerPriceRes = await fetch(`${baseUrl}/api/pricing/purchase-evaluate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${workerToken}`,
    },
    body: JSON.stringify({ partCode: 'STM32F407VET6', qty: 10, buyUnitIrr: 500000 }),
  });
  assert.equal(workerPriceRes.status, 403, 'Worker must be blocked from pricing engine');

  const vipPriceRes = await fetch(`${baseUrl}/api/pricing/purchase-evaluate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${vipToken}`,
    },
    body: JSON.stringify({ partCode: 'STM32F407VET6', qty: 10, buyUnitIrr: 500000 }),
  });
  assert.equal(vipPriceRes.status, 403, 'VIP client must be blocked from internal pricing engine');

  const vipCrmRes = await fetch(`${baseUrl}/api/crm/leads`, {
    headers: { Authorization: `Bearer ${vipToken}` },
  });
  assert.equal(vipCrmRes.status, 403, 'VIP client must be blocked from internal CRM leads');
});

test('SurrealDB replaces SQLite & Redis: native SurrealQL tables, Live Query EventBus fan-out, TTL KV cache, rate limiter & health endpoints', async () => {
  await flushSurrealSync();

  // 1. Native SurrealQL query directly against synced domain tables
  const [vipRows] = await surrealQuery<Array<{ employee_code: string }>>(
    `SELECT employee_code FROM users WHERE role = 'vip_client';`
  );
  assert.ok(Array.isArray(vipRows) && vipRows.length >= 7, 'SurrealDB users table must hold >= 7 VIP OEM records');

  // 2. Redis Cache Replacement: SurrealDB TTL KV store
  await surrealCacheSet('qa:pricing:usd', { usdIrr: 695000 }, 60);
  const cached = await surrealCacheGet<{ usdIrr: number }>('qa:pricing:usd');
  assert.equal(cached?.usdIrr, 695000);
  await surrealCacheDelete('qa:pricing:usd');
  assert.equal(await surrealCacheGet('qa:pricing:usd'), null);

  // 3. Redis Rate-Limit Replacement: SurrealDB atomic bucket counter
  const r1 = await surrealRateLimitHit('qa-login-bucket', 2, 60);
  const r2 = await surrealRateLimitHit('qa-login-bucket', 2, 60);
  const r3 = await surrealRateLimitHit('qa-login-bucket', 2, 60);
  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, false, '3rd request above limit 2 must be rate-limited by SurrealDB');

  // 4. Redis Pub/Sub Replacement: SurrealDB Live Query EventBus delivery
  const liveDelivered = new Promise<{ summary?: string }>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('SurrealDB Live Query event timed out')), 2000);
    oxideEventBus.on('order:created', (payload) => {
      if (payload.entityId === 'ORD-SURREAL-LIVE-1') {
        clearTimeout(timer);
        resolve(payload);
      }
    });
  });

  oxideEventBus.emit('order:created', {
    entityId: 'ORD-SURREAL-LIVE-1',
    actor: 'SurrealDB QA',
    summary: 'Live Query pub/sub fan-out verified',
  });

  const delivered = await liveDelivered;
  assert.equal(delivered.summary, 'Live Query pub/sub fan-out verified');

  // 5. HTTP /api/health & /api/system/scale-readiness report SurrealDB engine
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = (await healthRes.json()) as { engine: string; connected: boolean };
  assert.equal(health.engine, 'surrealdb');
  assert.equal(health.connected, true);

  const opsToken = createSessionForUser('usr-faez-01');
  const scaleRes = await fetch(`${baseUrl}/api/system/scale-readiness`, {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(scaleRes.status, 200);
  const scale = (await scaleRes.json()) as {
    liveQueryActive: boolean;
    tableCount: number;
    eventStreamCount: number;
  };
  assert.equal(scale.liveQueryActive, true);
  assert.ok(scale.tableCount >= 20);
  assert.ok(scale.eventStreamCount >= 1);
});

test('Optional SMS, Messaging & Backup settings are changeable in Admin Dashboard with secret masking, audit redaction & URL validation', async () => {
  const adminToken = createSessionForUser('usr-fateh-01');
  const opsToken = createSessionForUser('usr-faez-01');

  // 1. Non-admin cannot access or modify system settings
  const opsGet = await fetch(`${baseUrl}/api/settings`, {
    headers: { Authorization: `Bearer ${opsToken}` },
  });
  assert.equal(opsGet.status, 403, 'Non-admin must be blocked from GET /api/settings');

  // 2. All 9 optional settings exist and default unset
  const initRes = await fetch(`${baseUrl}/api/settings`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(initRes.status, 200);
  const initData = (await initRes.json()) as {
    smsGatewayConfigured: boolean;
    channels: Record<string, boolean>;
    settings: Array<{
      key: string;
      value: string;
      isSecret?: boolean;
      hasValue?: boolean;
      optional?: boolean;
      maskedPreview?: string | null;
      source?: string;
    }>;
  };
  const expectedKeys = [
    'sms_provider_url',
    'sms_api_key',
    'sms_sender',
    'bale_webhook_url',
    'telegram_bot_token',
    'telegram_chat_id',
    'whatsapp_webhook_url',
    'backup_encryption_passphrase',
    'backup_remote_target',
  ];
  for (const k of expectedKeys) {
    const row = initData.settings.find((s) => s.key === k);
    assert.ok(row, `Setting ${k} must exist in system_settings`);
    assert.equal(row.optional, true, `${k} must be marked optional`);
  }

  // 3. Reject SSRF / non-HTTPS URLs & unsafe shell characters in backup_remote_target
  const badUrlRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ updates: { whatsapp_webhook_url: 'http://127.0.0.1:8080/hook' } }),
  });
  assert.equal(badUrlRes.status, 400, 'Private/HTTP webhook URL must be rejected');

  const badTargetRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ updates: { backup_remote_target: 's3:bucket; rm -rf /' } }),
  });
  assert.equal(badTargetRes.status, 400, 'Shell metacharacters in backup_remote_target must be rejected');

  // 4. Valid update of all 9 settings succeeds and masks secrets in response & audit log
  const secretSmsKey = 'sms-live-secret-9988';
  const secretTgToken = '123456:AAFakeBotToken7766';
  const secretBackupPass = 'super-strong-backup-pass-5544';

  const patchRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      updates: {
        sms_provider_url: 'https://api.kavenegar.com/v1/send.json',
        sms_api_key: secretSmsKey,
        sms_sender: '10008663',
        bale_webhook_url: 'https://tapi.bale.ai/bot123/sendMessage',
        telegram_bot_token: secretTgToken,
        telegram_chat_id: '-1001999888777',
        whatsapp_webhook_url: 'https://graph.facebook.com/v20.0/12345/messages',
        backup_encryption_passphrase: secretBackupPass,
        backup_remote_target: 's3:oxide-backups/prod',
      },
    }),
  });
  assert.equal(patchRes.status, 200);
  const patchRawText = await patchRes.text();
  assert.equal(patchRawText.includes(secretSmsKey), false, 'SMS_API_KEY must never be returned in plaintext');
  assert.equal(patchRawText.includes(secretTgToken), false, 'TELEGRAM_BOT_TOKEN must never be returned in plaintext');
  assert.equal(patchRawText.includes(secretBackupPass), false, 'BACKUP_ENCRYPTION_PASSPHRASE must never be returned in plaintext');

  const patchData = JSON.parse(patchRawText) as typeof initData & { ok: boolean; changedCount: number };
  assert.equal(patchData.ok, true);
  assert.equal(patchData.changedCount, 9);
  assert.equal(patchData.smsGatewayConfigured, true);
  assert.equal(patchData.channels.SMS, true);
  assert.equal(patchData.channels.BALE, true);
  assert.equal(patchData.channels.TELEGRAM, true);
  assert.equal(patchData.channels.WHATSAPP, true);
  assert.equal(patchData.channels.BACKUP_ENCRYPTED, true);
  assert.equal(patchData.channels.BACKUP_REMOTE, true);

  // Public settings must report smsGatewayConfigured=true without exposing secrets or URLs
  const pubRes = await fetch(`${baseUrl}/api/settings/public`);
  const pubText = await pubRes.text();
  assert.equal(pubText.includes(secretSmsKey), false);
  assert.equal(pubText.includes('kavenegar'), false);
  assert.equal((JSON.parse(pubText) as { smsGatewayConfigured: boolean }).smsGatewayConfigured, true);

  // Audit log must redact all secret values
  const auditRow = db
    .prepare("SELECT diff_json FROM audit_logs WHERE target = 'system_settings' ORDER BY timestamp DESC LIMIT 1")
    .get() as { diff_json: string } | undefined;
  assert.ok(auditRow?.diff_json, 'Audit diff must be recorded for settings update');
  assert.equal(auditRow!.diff_json.includes(secretSmsKey), false, 'Audit log must redact SMS_API_KEY');
  assert.equal(auditRow!.diff_json.includes(secretTgToken), false, 'Audit log must redact TELEGRAM_BOT_TOKEN');
  assert.equal(auditRow!.diff_json.includes(secretBackupPass), false, 'Audit log must redact BACKUP_ENCRYPTION_PASSPHRASE');

  // 5. Clearing all optional settings restores clean unset state
  const clearUpdates: Record<string, string> = {};
  for (const k of expectedKeys) clearUpdates[k] = '';
  const clearRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ updates: clearUpdates }),
  });
  assert.equal(clearRes.status, 200);
  const clearData = (await clearRes.json()) as typeof initData;
  assert.equal(clearData.channels.SMS, false);
  assert.equal(clearData.channels.TELEGRAM, false);
  assert.equal(clearData.channels.BACKUP_ENCRYPTED, false);
  assert.equal(clearData.channels.BACKUP_REMOTE, false);
});

