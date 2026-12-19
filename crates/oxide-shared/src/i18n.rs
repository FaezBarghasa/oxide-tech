use serde::{Deserialize, Serialize};

/// Supported UI languages for Oxide-OS (Persian RTL primary, English LTR secondary).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    Fa,
    En,
}

impl Default for Lang {
    fn default() -> Self {
        Self::Fa
    }
}

pub const fn is_rtl(lang: Lang) -> bool {
    matches!(lang, Lang::Fa)
}

/// Typed bilingual UI dictionary keys shared across the Dioxus WASM client and Rust backend.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum UiKey {
    BrandName,
    BrandTagline,
    NavShowcase,
    NavExecutive,
    NavWorkbench,
    NavOpsWms,
    NavPricing,
    NavAccounting,
    NavCrmVip,
    NavLogistics,
    NavHr,
    NavCms,
    NavSettings,
    AuthSignIn,
    AuthSignOut,
    AuthPasskey,
    AuthUsername,
    AuthPassword,
    AuthRequestOemQuote,
    MesStartTimer,
    MesStopTimer,
    MesLogFault,
    MesPendingStrikeApprovals,
    MesApproveStrike,
    MesRejectStrike,
    WmsLowStockAlert,
    WmsAltiumImport,
    WmsFreightLandedCost,
    WmsCompletePaidRma,
    SlaRunCheck,
    SlaPausedForSlip,
    SlaVipStoreCredit,
    AccBalancedJournal,
    AccCrcRealMargin,
    AccHistoricalProfit,
    AccBouncedSayadiCheck,
    AccCashAdvanceRollover,
    AccPeriodLocked,
    TelemetryLiveStream,
    CopilotReadOnlyPlaceholder,
    OfflineQueuePending,
    OfflineSyncNow,
    CommonSave,
    CommonCancel,
    CommonApprove,
    CommonReject,
    CommonLoading,
    CommonUnauthorized,
}

pub const fn t(lang: Lang, key: UiKey) -> &'static str {
    match (lang, key) {
        (Lang::Fa, UiKey::BrandName) => "اکساید تک | Oxide-OS",
        (Lang::En, UiKey::BrandName) => "OXIDE-TECH | Oxide-OS",

        (Lang::Fa, UiKey::BrandTagline) => "سیستم‌های نهفته صنعتی و کارخانه هوشمند مبتنی بر Rust",
        (Lang::En, UiKey::BrandTagline) => "Sovereign Embedded Systems & Pure Rust Factory OS",

        (Lang::Fa, UiKey::NavShowcase) => "معرفی و کاتالوگ",
        (Lang::En, UiKey::NavShowcase) => "Hardware Showcase",

        (Lang::Fa, UiKey::NavExecutive) => "داشبورد مدیریت و BI",
        (Lang::En, UiKey::NavExecutive) => "Executive BI",

        (Lang::Fa, UiKey::NavWorkbench) => "میز کار تولید (MES)",
        (Lang::En, UiKey::NavWorkbench) => "MES Workbench",

        (Lang::Fa, UiKey::NavOpsWms) => "انبار، BOM و تدارکات",
        (Lang::En, UiKey::NavOpsWms) => "Ops & WMS",

        (Lang::Fa, UiKey::NavPricing) => "موتور قیمت‌گذاری پویا",
        (Lang::En, UiKey::NavPricing) => "Dynamic Pricing",

        (Lang::Fa, UiKey::NavAccounting) => "حسابداری v2 و چک صیادی",
        (Lang::En, UiKey::NavAccounting) => "Accounting v2 & Sayadi",

        (Lang::Fa, UiKey::NavCrmVip) => "پورتال OEM ویژه و CRM",
        (Lang::En, UiKey::NavCrmVip) => "VIP OEM & CRM",

        (Lang::Fa, UiKey::NavLogistics) => "لجستیک و استعلام تامین",
        (Lang::En, UiKey::NavLogistics) => "Logistics & RFQ",

        (Lang::Fa, UiKey::NavHr) => "تایم‌تراکر، حضور و کالیبراسیون",
        (Lang::En, UiKey::NavHr) => "Time Tracker, HR & Calibration",

        (Lang::Fa, UiKey::NavCms) => "مدیریت محتوا (CMS)",
        (Lang::En, UiKey::NavCms) => "CMS & Public Catalog",

        (Lang::Fa, UiKey::NavSettings) => "تنظیمات سیستم",
        (Lang::En, UiKey::NavSettings) => "System Settings",

        (Lang::Fa, UiKey::AuthSignIn) => "ورود به سیستم",
        (Lang::En, UiKey::AuthSignIn) => "Sign In",

        (Lang::Fa, UiKey::AuthSignOut) => "خروج",
        (Lang::En, UiKey::AuthSignOut) => "Sign Out",

        (Lang::Fa, UiKey::AuthPasskey) => "ورود با کلید امنیتی (Passkey)",
        (Lang::En, UiKey::AuthPasskey) => "Sign In with Passkey",

        (Lang::Fa, UiKey::AuthUsername) => "نام کاربری",
        (Lang::En, UiKey::AuthUsername) => "Username",

        (Lang::Fa, UiKey::AuthPassword) => "گذرواژه",
        (Lang::En, UiKey::AuthPassword) => "Password",

        (Lang::Fa, UiKey::AuthRequestOemQuote) => "درخواست پروفایل OEM / استعلام برد سفارشی",
        (Lang::En, UiKey::AuthRequestOemQuote) => "Request OEM Profile / Custom Board Quote",

        (Lang::Fa, UiKey::MesStartTimer) => "شروع زمان‌سنج کار",
        (Lang::En, UiKey::MesStartTimer) => "Start Task Timer",

        (Lang::Fa, UiKey::MesStopTimer) => "توقف و ثبت کارکرد",
        (Lang::En, UiKey::MesStopTimer) => "Stop & Log Output",

        (Lang::Fa, UiKey::MesLogFault) => "ثبت خطای کنترل کیفیت",
        (Lang::En, UiKey::MesLogFault) => "Log QA Fault Report",

        (Lang::Fa, UiKey::MesPendingStrikeApprovals) => "خطاهای در انتظار تایید عملیات (۳-Strike)",
        (Lang::En, UiKey::MesPendingStrikeApprovals) => "Pending Ops Strike Approvals",

        (Lang::Fa, UiKey::MesApproveStrike) => "تایید خطا و اعمال استرایک",
        (Lang::En, UiKey::MesApproveStrike) => "Approve Strike",

        (Lang::Fa, UiKey::MesRejectStrike) => "رد گزارش خطا",
        (Lang::En, UiKey::MesRejectStrike) => "Reject Fault Report",

        (Lang::Fa, UiKey::WmsLowStockAlert) => "هشدار کمبود پیش‌ازصفر و قطعات جایگزین",
        (Lang::En, UiKey::WmsLowStockAlert) => "Pre-Zero Low-Stock Alert & Substitutes",

        (Lang::Fa, UiKey::WmsAltiumImport) => "ورود BOM آلتیوم (CSV) و بایگانی نسخه قبل",
        (Lang::En, UiKey::WmsAltiumImport) => "Import Altium CSV & Archive Prior ECO",

        (Lang::Fa, UiKey::WmsFreightLandedCost) => "هزینه باربری خرید (سرشکن در بهای تمام‌شده)",
        (Lang::En, UiKey::WmsFreightLandedCost) => "Inbound Freight (Capitalized into Landed Cost)",

        (Lang::Fa, UiKey::WmsCompletePaidRma) => "تکمیل تعمیر غیرگارانتی (RMA) و صدور فاکتور",
        (Lang::En, UiKey::WmsCompletePaidRma) => "Complete Paid RMA & Post GL",

        (Lang::Fa, UiKey::SlaRunCheck) => "اجرای بررسی SLA دو مرحله‌ای",
        (Lang::En, UiKey::SlaRunCheck) => "Run Two-Step SLA Sweep",

        (Lang::Fa, UiKey::SlaPausedForSlip) => "توقف تایمر SLA (فیش واریزی در انتظار تایید)",
        (Lang::En, UiKey::SlaPausedForSlip) => "SLA Clock Paused (Slip Pending Verification)",

        (Lang::Fa, UiKey::SlaVipStoreCredit) => "اعتبار فروشگاهی OEM (حساب ۲۰۱۰)",
        (Lang::En, UiKey::SlaVipStoreCredit) => "VIP Store Credit (GL 2010)",

        (Lang::Fa, UiKey::AccBalancedJournal) => "سند حسابداری دوطرفه (عدد صحیح ریال)",
        (Lang::En, UiKey::AccBalancedJournal) => "Balanced Double-Entry Journal (Integer IRR)",

        (Lang::Fa, UiKey::AccCrcRealMargin) => "حاشیه سود واقعی جایگزینی (CRC)",
        (Lang::En, UiKey::AccCrcRealMargin) => "CRC Real Replacement Margin",

        (Lang::Fa, UiKey::AccHistoricalProfit) => "سود دفتری تاریخی",
        (Lang::En, UiKey::AccHistoricalProfit) => "Historical Book Profit",

        (Lang::Fa, UiKey::AccBouncedSayadiCheck) => "ثبت برگشت چک صیادی و سند معکوس",
        (Lang::En, UiKey::AccBouncedSayadiCheck) => "Mark Bounced & Post GL Reversal",

        (Lang::Fa, UiKey::AccCashAdvanceRollover) => "انتقال مانده مساعده پرسنلی",
        (Lang::En, UiKey::AccCashAdvanceRollover) => "Cash-Advance Debt Rollover",

        (Lang::Fa, UiKey::AccPeriodLocked) => "دوره مالی قفل شده است",
        (Lang::En, UiKey::AccPeriodLocked) => "Fiscal Period Locked",

        (Lang::Fa, UiKey::TelemetryLiveStream) => "تله‌متری زنده سخت‌افزار (SSE)",
        (Lang::En, UiKey::TelemetryLiveStream) => "Live Hardware Telemetry (SSE)",

        (Lang::Fa, UiKey::CopilotReadOnlyPlaceholder) => "پرسش خواندنی از وضعیت انبار، تولید یا چک‌ها...",
        (Lang::En, UiKey::CopilotReadOnlyPlaceholder) => "Ask read-only query on stock, MES, or checks...",

        (Lang::Fa, UiKey::OfflineQueuePending) => "رویدادهای آفلاین در صف همگام‌سازی",
        (Lang::En, UiKey::OfflineQueuePending) => "Offline Events Queued for Sync",

        (Lang::Fa, UiKey::OfflineSyncNow) => "همگام‌سازی صف آفلاین",
        (Lang::En, UiKey::OfflineSyncNow) => "Sync Offline Queue",

        (Lang::Fa, UiKey::CommonSave) => "ذخیره",
        (Lang::En, UiKey::CommonSave) => "Save",

        (Lang::Fa, UiKey::CommonCancel) => "انصراف",
        (Lang::En, UiKey::CommonCancel) => "Cancel",

        (Lang::Fa, UiKey::CommonApprove) => "تایید",
        (Lang::En, UiKey::CommonApprove) => "Approve",

        (Lang::Fa, UiKey::CommonReject) => "رد",
        (Lang::En, UiKey::CommonReject) => "Reject",

        (Lang::Fa, UiKey::CommonLoading) => "در حال بارگذاری...",
        (Lang::En, UiKey::CommonLoading) => "Loading...",

        (Lang::Fa, UiKey::CommonUnauthorized) => "سطح دسترسی شما برای این بخش کافی نیست.",
        (Lang::En, UiKey::CommonUnauthorized) => "Insufficient permissions for this action.",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_rtl_and_bilingual_parity() {
        assert!(is_rtl(Lang::Fa));
        assert!(!is_rtl(Lang::En));
        assert!(!t(Lang::Fa, UiKey::AccCrcRealMargin).is_empty());
        assert!(!t(Lang::En, UiKey::AccCrcRealMargin).is_empty());
        assert!(!t(Lang::Fa, UiKey::MesPendingStrikeApprovals).is_empty());
        assert!(!t(Lang::En, UiKey::SlaPausedForSlip).is_empty());
    }
}
