use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;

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
