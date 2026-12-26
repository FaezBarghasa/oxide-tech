-- Migration 006: Forward-only schema additions extracted from 005 + Stage 2/3 & WebAuthn tables
-- Safe on both blank DBs (after 000..005) and existing DBs upgraded from 005.

-- Reference fixture tables (previously appended to 005 in working tree)
DEFINE TABLE IF NOT EXISTS warehouses SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_wh_code ON warehouses FIELDS code UNIQUE;
DEFINE TABLE IF NOT EXISTS workstations SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_ws_code ON workstations FIELDS code UNIQUE;
DEFINE TABLE IF NOT EXISTS operations SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_op_code ON operations FIELDS code UNIQUE;
DEFINE TABLE IF NOT EXISTS suppliers SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_sup_code ON suppliers FIELDS code UNIQUE;
DEFINE TABLE IF NOT EXISTS quality_checklists SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_qc_code ON quality_checklists FIELDS code UNIQUE;

-- WebAuthn / Passkey credential store with monotonic sign_count anti-replay
DEFINE TABLE IF NOT EXISTS webauthn_credentials SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_wcred_id ON webauthn_credentials FIELDS credential_id UNIQUE;
DEFINE INDEX IF NOT EXISTS idx_wcred_user ON webauthn_credentials FIELDS user_id;

-- Phase 17: Omnichannel Comms (@mention threads) & Domestic Logistics (waybills)
DEFINE TABLE IF NOT EXISTS comms_threads SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_comms_entity ON comms_threads FIELDS entity_type, entity_id;
DEFINE TABLE IF NOT EXISTS shipments SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_ship_order ON shipments FIELDS order_id;
DEFINE INDEX IF NOT EXISTS idx_ship_waybill ON shipments FIELDS waybill_no;

-- Phase 18: Equipment Calibration & Shift Attendance
DEFINE TABLE IF NOT EXISTS equipment_calibrations SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_ecal_code ON equipment_calibrations FIELDS equipment_code UNIQUE;
DEFINE TABLE IF NOT EXISTS attendance_logs SCHEMALESS;
DEFINE INDEX IF NOT EXISTS idx_att_user ON attendance_logs FIELDS user_id;
