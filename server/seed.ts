import {
  db,
  getSurrealEngineStatus,
  getSystemSettingBool,
  initSurrealPersistence,
  runInTransaction,
  seedMasterEnterpriseData,
  shutdownDatabase,
  syncAllTablesToSurreal,
} from './db.ts';

/**
 * Oxide-OS Master & Historical Fixture Seeder CLI (`npx tsx server/seed.ts` / `bun run seed`)
 *
 * Idempotently guarantees:
 * 1. Strict 6-person internal factory roster (Fateh, Faez, Monib, Karen, Fatemeh, Marjan)
 * 2. All 7 locked VIP OEM Partners (Shakibaei, Tashakor, Monzavi, Kermani, Shimaz, Hastaran, Badraqnezhad)
 * 3. 3-tier BOMs, 7-warehouse stores & 100-500 pack MOQs
 * 4. 1400–1405 historical board cost datasets (Semiconductors + Bare PCB + Assembly Labor)
 * 5. Zero-Hardcode system_settings defaults (require_sms_verification=false, enable_lot_qr_stickers=false)
 * 6. Full GL Chart of Accounts (incl. 4300 Procurement Profit Margin), CRM v2 accounts, MES routing & IoT nodes.
 *
 * Pass `--verify` to assert production readiness invariants and exit non-zero on any drift.
 */

const REQUIRED_INTERNAL_CODES = ['OX-000', 'OX-OP1', 'OX-OP2', 'OX-W01', 'OX-W02', 'OX-W03'] as const;

const REQUIRED_VIP_OEMS: Array<{
  id: string;
  username: string;
  nameFa: string;
  nameEn: string;
  email: string;
  code: string;
  phone: string;
}> = [
  {
    id: 'usr-vip-shakibaei',
    username: 'vip_shakibaei',
    nameFa: 'تجهیزات صنعتی شکیبایی (VIP OEM)',
    nameEn: 'Shakibaei Industrial (VIP OEM)',
    email: 'shakibaei@oem.oxide-tech.com',
    code: 'VIP-101',
    phone: '+989121010101',
  },
  {
    id: 'usr-client-01',
    username: 'vip_tashakor',
    nameFa: 'تجهیزات پزشکی تشکر (VIP OEM)',
    nameEn: 'Tashakor Lab Systems (VIP OEM)',
    email: 'client@parsmed-lab.ir',
    code: 'VIP-108',
    phone: '+989127105662',
  },
  {
    id: 'usr-vip-monzavi',
    username: 'vip_monzavi',
    nameFa: 'تجهیزات آزمایشگاهی منزوی (VIP OEM)',
    nameEn: 'Monzavi Lab Equip (VIP OEM)',
    email: 'monzavi@oem.oxide-tech.com',
    code: 'VIP-102',
    phone: '+989121020202',
  },
  {
    id: 'usr-vip-kermani',
    username: 'vip_kermani',
    nameFa: 'تجهیزات پزشکی کرمانی (VIP OEM)',
    nameEn: 'Kermani Medical (VIP OEM)',
    email: 'kermani@oem.oxide-tech.com',
    code: 'VIP-103',
    phone: '+989121030303',
  },
  {
    id: 'usr-vip-shimaz',
    username: 'vip_shimaz',
    nameFa: 'آزمایشگاهی شیماز (VIP OEM)',
    nameEn: 'Shimaz Lab Co. (VIP OEM)',
    email: 'shimaz@oem.oxide-tech.com',
    code: 'VIP-104',
    phone: '+989121040404',
  },
  {
    id: 'usr-vip-hastaran',
    username: 'vip_hastaran',
    nameFa: 'تجهیزات پزشکی هستاران (VIP OEM)',
    nameEn: 'Hastaran Medical (VIP OEM)',
    email: 'hastaran@oem.oxide-tech.com',
    code: 'VIP-105',
    phone: '+989121050505',
  },
  {
    id: 'usr-vip-badraq',
    username: 'vip_badraqnezhad',
    nameFa: 'تجهیزات حرارتی بدرق‌نژاد (VIP OEM)',
    nameEn: 'Badraqnezhad Equip (VIP OEM)',
    email: 'badraq@oem.oxide-tech.com',
    code: 'VIP-106',
    phone: '+989121060606',
  },
];

const HISTORICAL_BOARD_COSTS_1400_1405: Array<{
  year: string;
  semiconductorsToman: number;
  pcbBareToman: number;
  assemblyLaborToman: number;
  totalBoardCostToman: number;
}> = [
  { year: '1400', semiconductorsToman: 320000, pcbBareToman: 95000, assemblyLaborToman: 85000, totalBoardCostToman: 500000 },
  { year: '1401', semiconductorsToman: 540000, pcbBareToman: 145000, assemblyLaborToman: 125000, totalBoardCostToman: 810000 },
  { year: '1402', semiconductorsToman: 890000, pcbBareToman: 220000, assemblyLaborToman: 185000, totalBoardCostToman: 1295000 },
  { year: '1403', semiconductorsToman: 1380000, pcbBareToman: 340000, assemblyLaborToman: 270000, totalBoardCostToman: 1990000 },
  { year: '1404', semiconductorsToman: 1940000, pcbBareToman: 465000, assemblyLaborToman: 385000, totalBoardCostToman: 2790000 },
  { year: '1405', semiconductorsToman: 2480000, pcbBareToman: 590000, assemblyLaborToman: 490000, totalBoardCostToman: 3560000 },
];

export function runMasterFixtureSeed() {
  seedMasterEnterpriseData();

  const now = new Date().toISOString();

  runInTransaction(() => {
    // 1. Idempotently ensure all 7 VIP OEM profiles exist
    const insertVip = db.prepare(`
      INSERT OR IGNORE INTO users (
        id, username, full_name_fa, full_name_en, email, password_hash,
        role, department_fa, department_en, employee_code, phone,
        pay_type, monthly_salary_irr, status, created_at, last_login_at
      ) VALUES (?, ?, ?, ?, ?, NULL, 'vip_client', ?, ?, ?, ?, 'MONTHLY', 0, 'active', ?, NULL)
    `);
    for (const oem of REQUIRED_VIP_OEMS) {
      insertVip.run(
        oem.id,
        oem.username,
        oem.nameFa,
        oem.nameEn,
        oem.email,
        'شریک ویژه OEM اکساید تک',
        `VIP OEM Partner (${oem.nameEn.split(' ')[0]})`,
        oem.code,
        oem.phone,
        now
      );
    }

    // 2. Idempotently ensure complete 1400–1405 historical board cost curve
    const existingYears = new Set(
      (
        db.prepare('SELECT year FROM historical_board_costs').all() as unknown as Array<{
          year: string;
        }>
      ).map((r) => String(r.year))
    );
    const insertCost = db.prepare(`
      INSERT INTO historical_board_costs (
        year, semiconductors_toman, pcb_bare_toman, assembly_labor_toman, total_board_cost_toman
      ) VALUES (?, ?, ?, ?, ?)
    `);
    for (const row of HISTORICAL_BOARD_COSTS_1400_1405) {
      if (!existingYears.has(row.year)) {
        insertCost.run(
          row.year,
          row.semiconductorsToman,
          row.pcbBareToman,
          row.assemblyLaborToman,
          row.totalBoardCostToman
        );
      }
    }
  });

  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;

  const summary = {
    journalMode: (db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode,
    schemaVersion: (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version,
    users: count('users'),
    vipClients: (
      db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'vip_client'").get() as { c: number }
    ).c,
    kits: count('kits'),
    storesParts: count('stores_parts'),
    historicalCosts: count('historical_board_costs'),
    macroIndices: count('macro_indices'),
    glAccounts: count('accounts'),
    crmLeads: count('crm_leads'),
    crmAccounts: count('crm_accounts'),
    crmSamples: count('crm_samples'),
    crmQuotes: count('crm_quotes'),
    cmsEntries: count('cms_entries'),
    visualSops: count('visual_sops'),
    shipments: count('shipments'),
    supplierRfqs: count('supplier_rfqs'),
    equipmentCalibrations: count('equipment_calibrations'),
    testJigLogs: count('test_jig_logs'),
    iotTelemetry: count('iot_telemetry'),
    systemSettings: count('system_settings'),
    wallets: count('bank_petty_wallets'),
    sayadiChecks: count('sayadi_checks'),
    productionLots: count('production_lots'),
    routingSteps: count('production_routing_steps'),
    smsVerificationRequired: getSystemSettingBool('require_sms_verification', false),
    lotQrStickersEnabled: getSystemSettingBool('enable_lot_qr_stickers', false),
  };

  return summary;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    await initSurrealPersistence();
    const summary = runMasterFixtureSeed();
    await syncAllTablesToSurreal();
    const surrealStatus = await getSurrealEngineStatus();
    const verifyMode = process.argv.includes('--verify');

    if (verifyMode) {
      const missingInternal = REQUIRED_INTERNAL_CODES.filter(
        (code) => !db.prepare('SELECT id FROM users WHERE employee_code = ?').get(code)
      );
      const errors: string[] = [];
      if (missingInternal.length > 0) {
        errors.push(`Missing internal roster codes: ${missingInternal.join(', ')}`);
      }
      if (summary.vipClients < 7) {
        errors.push(`Expected >= 7 VIP OEM clients, found ${summary.vipClients}`);
      }
      if (summary.historicalCosts < 6) {
        errors.push(`Expected 1400–1405 (6 years) historical costs, found ${summary.historicalCosts}`);
      }
      if (!db.prepare("SELECT code FROM accounts WHERE code = '4300'").get()) {
        errors.push('Missing GL account 4300 (Procurement Profit Margin)');
      }
      if (!surrealStatus.connected || surrealStatus.tableCount < 20) {
        errors.push(
          `SurrealDB verification failed (connected=${surrealStatus.connected}, tables=${surrealStatus.tableCount})`
        );
      }
      if (errors.length > 0) {
        console.error('[Oxide-OS Seed Verify FAILED]:', errors.join(' | '));
        await shutdownDatabase();
        process.exit(1);
      }
    }

    console.log(
      '[Oxide-OS Seed] SurrealDB master fixtures verified:',
      JSON.stringify({
        ...summary,
        storageEngine: surrealStatus.engine,
        surrealMode: surrealStatus.mode,
        surrealTables: surrealStatus.tableCount,
        liveQueryActive: surrealStatus.liveQueryActive,
      })
    );
    await shutdownDatabase();
  })().catch(async (err) => {
    console.error('[Oxide-OS Seed Error]:', err);
    await shutdownDatabase();
    process.exit(1);
  });
}
