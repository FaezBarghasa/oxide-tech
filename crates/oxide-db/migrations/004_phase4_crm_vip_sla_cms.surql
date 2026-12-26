-- Migration 004: Phase 4 VIP E-Shop, Two-Step SLA, CRM v2 & Headless CMS
DEFINE TABLE IF NOT EXISTS oem_leads SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_oem_lead_id ON oem_leads FIELDS lead_id UNIQUE;

DEFINE TABLE IF NOT EXISTS vip_carts SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_vip_cart_key ON vip_carts FIELDS user_id, kit_code, variant_label UNIQUE;

DEFINE TABLE IF NOT EXISTS engineering_samples SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_eng_sample_id ON engineering_samples FIELDS sample_id UNIQUE;

DEFINE INDEX IF NOT EXISTS idx_cms_slug ON cms_entries FIELDS slug UNIQUE;
DEFINE INDEX IF NOT EXISTS idx_orders_order_id ON orders FIELDS order_id UNIQUE;
