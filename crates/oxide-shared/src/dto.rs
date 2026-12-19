use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    Fa,
    En,
}

impl Lang {
    pub fn is_rtl(self) -> bool {
        matches!(self, Lang::Fa)
    }

    pub fn code(self) -> &'static str {
        match self {
            Lang::Fa => "fa",
            Lang::En => "en",
        }
    }

    pub fn dir(self) -> &'static str {
        match self {
            Lang::Fa => "rtl",
            Lang::En => "ltr",
        }
    }

    pub fn pick<'a>(self, fa: &'a str, en: &'a str) -> &'a str {
        match self {
            Lang::Fa => fa,
            Lang::En => en,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub error_fa: String,
    pub error_en: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RealtimeEvent {
    pub topic: String,
    pub entity_id: String,
    pub actor: String,
    pub summary: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserProfile {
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
    pub phone_verified: Option<bool>,
    pub custom_permissions: Option<Vec<String>>,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredSession {
    pub token: String,
    pub expires_at: Option<String>,
    pub user: UserProfile,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapStatus {
    pub admin_claim_required: bool,
    pub passcode_configured: bool,
    pub require_sms_verification: bool,
    pub allow_web_authn_biometrics: Option<bool>,
    pub sms_gateway_configured: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminSettingItem {
    pub key: String,
    pub value: String,
    pub value_type: String,
    pub category: String,
    pub label_fa: String,
    pub label_en: String,
    #[serde(default)]
    pub optional: bool,
    #[serde(default)]
    pub is_secret: bool,
    #[serde(default)]
    pub has_value: bool,
    pub masked_preview: Option<String>,
    pub source: Option<String>,
    pub env_key: Option<String>,
    pub updated_by: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelReadiness {
    #[serde(rename = "SMS", default)]
    pub sms: bool,
    #[serde(rename = "BALE", default)]
    pub bale: bool,
    #[serde(rename = "TELEGRAM", default)]
    pub telegram: bool,
    #[serde(rename = "WHATSAPP", default)]
    pub whatsapp: bool,
    #[serde(rename = "BACKUP_ENCRYPTED", default)]
    pub backup_encrypted: bool,
    #[serde(rename = "BACKUP_REMOTE", default)]
    pub backup_remote: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminSettingsResponse {
    pub sms_gateway_configured: bool,
    #[serde(default)]
    pub channels: ChannelReadiness,
    #[serde(default)]
    pub settings: Vec<AdminSettingItem>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WmsForecastRow {
    pub part_code: String,
    pub comment: String,
    pub stock_qty: f64,
    pub in_transit_qty: f64,
    pub daily_burn: f64,
    pub runway_days: Option<f64>,
    pub lead_time_days: i64,
    pub status: String,
    pub suggested_order_qty: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseEvaluateResponse {
    pub ok: bool,
    pub rule_triggered: String,
    pub margin_captured_irr: i64,
    pub new_reference_price_irr: i64,
    pub should_cascade_up: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScaleReadiness {
    pub runtime: Option<String>,
    pub engine: Option<String>,
    pub table_count: Option<u64>,
    pub event_stream_count: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct HardwareCatalogItem {
    pub code: &'static str,
    pub name_fa: &'static str,
    pub name_en: &'static str,
    pub category_fa: &'static str,
    pub category_en: &'static str,
    pub mcu: &'static str,
    pub specs_fa: &'static str,
    pub specs_en: &'static str,
    pub layers: u8,
    pub image_webp: &'static str,
}

/// Real Oxide Tech industrial controller portfolio (WebP photography + specs for fast WASM v1).
pub const HARDWARE_CATALOG: &[HardwareCatalogItem] = &[
    HardwareCatalogItem {
        code: "OX-ENV-C400",
        name_fa: "کنترلر اتاقک تست محیطی و شوک حرارتی",
        name_en: "Environmental & Thermal Chamber Controller",
        category_fa: "تجهیزات آزمایشگاهی",
        category_en: "Laboratory Instrumentation",
        mcu: "STM32H7 · Rust no_std",
        specs_fa: "کنترل PID چندحلقه دما و رطوبت · سنسور Pt100 سه‌سیمه · ایزولاسیون گالوانیک RS-485/CAN",
        specs_en: "Multi-loop PID thermal/humidity control · 3-wire Pt100 · Galvanic RS-485 & CAN-FD",
        layers: 6,
        image_webp: "/assets/studio-pcb-hero.webp",
    },
    HardwareCatalogItem {
        code: "OX-PWR-S120",
        name_fa: "ماژول کنترل توان سوئیچینگ و مانیتورینگ حرارتی",
        name_en: "Industrial Power Stage & Thermal Monitor",
        category_fa: "الکترونیک قدرت",
        category_en: "Power Electronics",
        mcu: "STM32G4 · HRTIM",
        specs_fa: "تغذیه صنعتی ۲۴ ولت · حفاظت اضافه‌جریان سخت‌افزاری · تله‌متری لحظه‌ای هیت‌سینک",
        specs_en: "24V industrial rail · Hardware over-current trip · Real-time heatsink thermal telemetry",
        layers: 4,
        image_webp: "/assets/studio-silicon-macro.webp",
    },
    HardwareCatalogItem {
        code: "OX-IO-M32",
        name_fa: "برد توسعه‌دهنده ورودی/خروجی ایزوله PLC",
        name_en: "Isolated Industrial I/O & Fieldbus Module",
        category_fa: "اتوماسیون کارخانه",
        category_en: "Factory Automation",
        mcu: "RP2350 / STM32F4",
        specs_fa: "۳۲ کانال دیجیتال اپتوایزیوله · رله‌های صنعتی · پورت Modbus RTU و Ethernet",
        specs_en: "32 opto-isolated digital channels · Industrial relays · Modbus RTU & Ethernet",
        layers: 4,
        image_webp: "/assets/studio-din-enclosure.webp",
    },
    HardwareCatalogItem {
        code: "OX-HMI-E7",
        name_fa: "پنل اپراتوری صنعتی و درگاه لبه (Edge Gateway)",
        name_en: "Industrial Operator HMI & Edge Gateway",
        category_fa: "رابط کاربری و لبه",
        category_en: "HMI & Edge Systems",
        mcu: "ARM Cortex-A / Rust",
        specs_fa: "طراحی ضدنویز صنعتی · ثبت لاگ آفلاین · همگام‌سازی مستقیم با SurrealDB",
        specs_en: "EMC-hardened enclosure · Offline ring-buffer logging · Direct SurrealDB telemetry sync",
        layers: 6,
        image_webp: "/assets/studio-lab-bench.webp",
    },
];

pub type SettingsPatchMap = HashMap<String, serde_json::Value>;
