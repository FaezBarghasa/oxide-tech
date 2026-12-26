-- Migration 002: Phase 2 WMS (7 Warehouses), Transfers, Cycle Counts, Substitutes & ECO BOMs
DEFINE TABLE IF NOT EXISTS warehouse_stock SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_wh_stock_key ON warehouse_stock FIELDS warehouse, item_code UNIQUE;

DEFINE TABLE IF NOT EXISTS stock_transfers SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_stock_trf_id ON stock_transfers FIELDS id UNIQUE;

DEFINE TABLE IF NOT EXISTS cycle_counts SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_cycle_count_id ON cycle_counts FIELDS id UNIQUE;

DEFINE TABLE IF NOT EXISTS part_substitutes SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_part_sub_pair ON part_substitutes FIELDS primary_part_code, substitute_part_code UNIQUE;

DEFINE INDEX IF NOT EXISTS idx_bom_rev_id ON bom_revisions FIELDS bom_id UNIQUE;
DEFINE INDEX IF NOT EXISTS idx_rfq_id ON vendor_rfqs FIELDS rfq_id UNIQUE;
