-- Migration 003: Phase 3 Accounting v2 & Dynamic Price Management Engine
DEFINE INDEX IF NOT EXISTS idx_fiscal_lock_period ON fiscal_period_locks FIELDS period_key UNIQUE;

DEFINE TABLE IF NOT EXISTS payroll_runs SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_payroll_id ON payroll_runs FIELDS id UNIQUE;

DEFINE TABLE IF NOT EXISTS part_reference_prices SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_part_ref_code ON part_reference_prices FIELDS part_code UNIQUE;

DEFINE TABLE IF NOT EXISTS bom_kit_links SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_bom_kit_link ON bom_kit_links FIELDS part_code, kit_code UNIQUE;

DEFINE INDEX IF NOT EXISTS idx_je_entry_id ON journal_entries FIELDS entry_id UNIQUE;
