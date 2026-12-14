import { db, seedMasterEnterpriseData } from './db.ts';

// 1-Click Master Data Seeder CLI (npx tsx server/seed.ts)
// Idempotently ensures all Oxide-OS master fixtures (users, 7-warehouse stores, BOMs, 1400-1405 board costs,
// macro pricing indices, GL Chart of Accounts incl. 4300 Procurement Margin, CRM leads, and CMS entries) exist.
seedMasterEnterpriseData();

const summary = {
  users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
  kits: (db.prepare('SELECT COUNT(*) AS c FROM kits').get() as { c: number }).c,
  storesParts: (db.prepare('SELECT COUNT(*) AS c FROM stores_parts').get() as { c: number }).c,
  historicalCosts: (db.prepare('SELECT COUNT(*) AS c FROM historical_board_costs').get() as { c: number }).c,
  macroIndices: (db.prepare('SELECT COUNT(*) AS c FROM macro_indices').get() as { c: number }).c,
  glAccounts: (db.prepare('SELECT COUNT(*) AS c FROM accounts').get() as { c: number }).c,
  crmLeads: (db.prepare('SELECT COUNT(*) AS c FROM crm_leads').get() as { c: number }).c,
  cmsEntries: (db.prepare('SELECT COUNT(*) AS c FROM cms_entries').get() as { c: number }).c,
};

console.log('[Oxide-OS Seed] Master fixtures verified:', JSON.stringify(summary));
