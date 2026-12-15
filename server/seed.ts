import { db, seedMasterEnterpriseData } from './db.ts';

// 1-Click Master Data Seeder CLI (npx tsx server/seed.ts)
// Idempotently ensures all Oxide-OS master fixtures exist:
// strict 6-person internal factory team, 7+ VIP OEM partners, 7-warehouse stores, BOMs,
// 1400-1405 board costs, macro pricing indices, GL Chart of Accounts (incl. 4300),
// CRM leads, CMS entries, Visual SOPs, Shipments, Supplier RFQs, Equipment Calibrations,
// Test-Jig Bridge logs, and Smart Controller IoT Telemetry.
seedMasterEnterpriseData();

const count = (table: string) =>
  (db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;

const summary = {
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
  crmAccounts: count('crm_accounts'),
  crmSamples: count('crm_samples'),
  crmQuotes: count('crm_quotes'),
  productionLots: count('production_lots'),
  routingSteps: count('production_routing_steps'),
};

console.log('[Oxide-OS Seed] Master fixtures verified:', JSON.stringify(summary));
