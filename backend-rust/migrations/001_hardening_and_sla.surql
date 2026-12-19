-- Migration 001: Schema migrations ledger & hardened WebAuthn challenge storage
DEFINE TABLE IF NOT EXISTS schema_migrations SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_mig_version ON schema_migrations FIELDS version UNIQUE;

DEFINE TABLE IF NOT EXISTS webauthn_challenges SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_wa_challenge ON webauthn_challenges FIELDS challenge UNIQUE;

DEFINE TABLE IF NOT EXISTS quality_strike_proposals SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_qsp_id ON quality_strike_proposals FIELDS id UNIQUE;

DEFINE TABLE IF NOT EXISTS vip_store_credits SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_vsc_client ON vip_store_credits FIELDS client_name;

DEFINE TABLE IF NOT EXISTS hardware_telemetry SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_hw_node ON hardware_telemetry FIELDS node_id UNIQUE;
