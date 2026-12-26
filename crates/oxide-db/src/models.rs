use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;

#[derive(Debug, Clone, Default, Serialize, Deserialize, SurrealValue)]
pub struct CountRow {
    pub c: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, SurrealValue)]
pub struct AuditLogRow {
    pub id: String,
    pub timestamp: String,
    pub actor_name: String,
    pub actor_role: String,
    pub action_fa: String,
    pub action_en: String,
    pub target: String,
    pub severity: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, SurrealValue)]
pub struct KitRow {
    pub code: String,
    pub name_fa: String,
    pub name_en: String,
    pub category: String,
    pub sale_price_irr: i64,
    pub stock_qty: i64,
    pub spec_summary: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, SurrealValue)]
pub struct PartRow {
    pub part_code: String,
    pub name_fa: String,
    pub category: String,
    pub stock_qty: i64,
    pub reserved_qty: i64,
    pub bin_location: String,
    pub supplier: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, SurrealValue)]
pub struct WorkorderRow {
    pub id: String,
    pub kit_code: String,
    pub worker_name: String,
    pub stage: String,
    pub qty_done: i64,
    pub qty_target: i64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct SystemSettingRecord {
    pub key: String,
    pub value: String,
    pub value_type: String,
    pub category: String,
    pub label_fa: String,
    pub label_en: String,
    pub updated_by: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct UserRecord {
    pub id: String,
    pub username: String,
    pub full_name_fa: String,
    pub full_name_en: String,
    pub email: String,
    pub role: String,
    pub department_fa: String,
    pub department_en: String,
    pub employee_code: String,
    pub phone: Option<String>,
    pub phone_verified: bool,
    pub phone_verified_by: Option<String>,
    pub custom_permissions: Option<Vec<String>>,
    pub password_hash: Option<String>,
    pub status: String,
    pub created_at: String,
    pub last_login_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct SessionRecord {
    pub token_hash: String,
    pub user_id: String,
    pub expires_at: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct RealtimeEvent {
    pub topic: String,
    pub entity_id: String,
    pub actor: String,
    pub summary: String,
    pub timestamp: String,
}
