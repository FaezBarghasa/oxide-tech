use serde::{Deserialize, Serialize};

/// Supported UI languages for Oxide-OS (Persian RTL primary, English LTR secondary).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    #[default]
    Fa,
    En,
}

pub const fn is_rtl(lang: Lang) -> bool {
    matches!(lang, Lang::Fa)
}

pub const fn html_dir(lang: Lang) -> &'static str {
    match lang {
        Lang::Fa => "rtl",
        Lang::En => "ltr",
    }
}

pub const fn locale_code(lang: Lang) -> &'static str {
    match lang {
        Lang::Fa => "fa-IR",
        Lang::En => "en-US",
    }
}

/// Typed bilingual UI dictionary keys shared across Dioxus WASM and Rust API responses.
/// Complete parity with the frozen TypeScript `src/lib/i18n.ts` dictionary + factory ERP labels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum UiKey {
    // Brand & Public Navigation
    BrandName,
    BrandTagline,
    NavShowcase,
    NavManifesto,
    NavArchitecture,
    NavProducts,
    NavLeadership,
    NavContact,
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

    // Public Hero & 6 Engineering Pillars
    HeroStatus,
    HeroTitle,
    HeroSubtitle,
    HeroCtaPrimary,
    HeroCtaSecondary,
    PillarVerticalOwnership,
    PillarRticDeterminism,
    PillarFixedPointMath,
    PillarZeroHeapPurity,
    PillarSovereignHmi,
    PillarEmiEmcSafety,

    // 9 Industrial Hardware Modules (Parity with TS Catalog)
    Mod01LaminarName,
    Mod01LaminarSpecs,
    Mod02MixerName,
    Mod02MixerSpecs,
    Mod03ThermalMpcName,
    Mod03ThermalMpcSpecs,
    Mod04IncubatorOvenName,
    Mod04IncubatorOvenSpecs,
    Mod05RefrigeratedIncubatorName,
    Mod05RefrigeratedIncubatorSpecs,
    Mod06AutoclaveName,
    Mod06AutoclaveSpecs,
    Mod07EdgeVisionName,
    Mod07EdgeVisionSpecs,
    Mod08TelemetryMeshName,
    Mod08TelemetryMeshSpecs,
    Mod09DiagnosticSlmName,
    Mod09DiagnosticSlmSpecs,

    // Auth, Passkeys & Public OEM Funnel
    AuthSignIn,
    AuthSignOut,
    AuthPasskey,
    AuthRegisterPasskey,
    AuthUsername,
    AuthPassword,
    AuthRequestOemQuote,
    AuthSmsDisabledDefault,
    AuthSessionExpired,
    AuthRateLimited,

    // MES Workbench, Stations & 3-Strike Approval
    MesStartTimer,
    MesStopTimer,
    MesLogFault,
    MesFaultPhotoNote,
    MesPendingStrikeApprovals,
    MesApproveStrike,
    MesRejectStrike,
    MesStationPickPlace,
    MesStationSensorPrep,
    MesStationSolderPot,
    MesStationFinalTest,
    MesPieceworkEarned,
    MesLotQrDormant,
    MesVisualSop,

    // WMS, Altium CSV, Purchasing Freight & Paid RMA
    WmsLowStockAlert,
    WmsReorderThreshold,
    WmsApprovedSubstitutes,
    WmsAltiumImport,
    WmsFirmwareNotesTextOnly,
    WmsEcoArchivedReadOnly,
    WmsFreightLandedCost,
    WmsCompletePaidRma,
    WmsBuffer100Boards,
    WmsPackRange100To500,

    // CRM, VIP 7-OEM & Two-Step SLA
    CrmVipPortalTitle,
    CrmQuickReorder,
    CrmSampleEvaluation,
    CrmReorderGapRadar,
    SlaRunCheck,
    SlaPausedForSlip,
    SlaUploadBankSlip,
    SlaVerifyBankSlip,
    SlaJalaliHolidaySkipped,
    SlaVipStoreCredit,

    // Dynamic Pricing & Accounting v2
    PriceIndexGold,
    PriceIndexUsd,
    PriceIndexIrr,
    PriceIndexCustom,
    PriceCheaperBuyMargin,
    PriceOverRefCascade,
    PriceReferenceHikeAlert,
    AccBalancedJournal,
    AccUnbalancedError,
    AccCrcRealMargin,
    AccHistoricalProfit,
    AccInflationErosion,
    AccBouncedSayadiCheck,
    AccCashAdvanceRollover,
    AccPeriodLocked,
    AccPrintStatementTitle,

    // Units, Telemetry, Copilot & Offline PWA
    UnitRial,
    UnitToman,
    UnitPiece,
    UnitBoard,
    UnitHour,
    UnitDay,
    TelemetryLiveStream,
    TelemetryLoadStep,
    CopilotReadOnlyPlaceholder,
    CopilotReadOnlyBadge,
    OfflineBanner,
    OfflineQueuePending,
    OfflineSyncNow,
    PwaInstallApp,

    // Common Actions & Errors
    CommonSave,
    CommonCancel,
    CommonApprove,
    CommonReject,
    CommonDelete,
    CommonRefresh,
    CommonPrint,
    CommonLoading,
    CommonSuccess,
    CommonNetworkError,
    CommonUnauthorized,
    CommonNotFound,
}

pub const ALL_UI_KEYS: &[UiKey] = &[
    UiKey::BrandName,
    UiKey::BrandTagline,
    UiKey::NavShowcase,
    UiKey::NavManifesto,
    UiKey::NavArchitecture,
    UiKey::NavProducts,
    UiKey::NavLeadership,
    UiKey::NavContact,
    UiKey::NavExecutive,
    UiKey::NavWorkbench,
    UiKey::NavOpsWms,
    UiKey::NavPricing,
    UiKey::NavAccounting,
    UiKey::NavCrmVip,
    UiKey::NavLogistics,
    UiKey::NavHr,
    UiKey::NavCms,
    UiKey::NavSettings,
    UiKey::HeroStatus,
    UiKey::HeroTitle,
    UiKey::HeroSubtitle,
    UiKey::HeroCtaPrimary,
    UiKey::HeroCtaSecondary,
    UiKey::PillarVerticalOwnership,
    UiKey::PillarRticDeterminism,
    UiKey::PillarFixedPointMath,
    UiKey::PillarZeroHeapPurity,
    UiKey::PillarSovereignHmi,
    UiKey::PillarEmiEmcSafety,
    UiKey::Mod01LaminarName,
    UiKey::Mod01LaminarSpecs,
    UiKey::Mod02MixerName,
    UiKey::Mod02MixerSpecs,
    UiKey::Mod03ThermalMpcName,
    UiKey::Mod03ThermalMpcSpecs,
    UiKey::Mod04IncubatorOvenName,
    UiKey::Mod04IncubatorOvenSpecs,
    UiKey::Mod05RefrigeratedIncubatorName,
    UiKey::Mod05RefrigeratedIncubatorSpecs,
    UiKey::Mod06AutoclaveName,
    UiKey::Mod06AutoclaveSpecs,
    UiKey::Mod07EdgeVisionName,
    UiKey::Mod07EdgeVisionSpecs,
    UiKey::Mod08TelemetryMeshName,
    UiKey::Mod08TelemetryMeshSpecs,
    UiKey::Mod09DiagnosticSlmName,
    UiKey::Mod09DiagnosticSlmSpecs,
    UiKey::AuthSignIn,
    UiKey::AuthSignOut,
    UiKey::AuthPasskey,
    UiKey::AuthRegisterPasskey,
    UiKey::AuthUsername,
    UiKey::AuthPassword,
    UiKey::AuthRequestOemQuote,
    UiKey::AuthSmsDisabledDefault,
    UiKey::AuthSessionExpired,
    UiKey::AuthRateLimited,
    UiKey::MesStartTimer,
    UiKey::MesStopTimer,
    UiKey::MesLogFault,
    UiKey::MesFaultPhotoNote,
    UiKey::MesPendingStrikeApprovals,
    UiKey::MesApproveStrike,
    UiKey::MesRejectStrike,
    UiKey::MesStationPickPlace,
    UiKey::MesStationSensorPrep,
    UiKey::MesStationSolderPot,
    UiKey::MesStationFinalTest,
    UiKey::MesPieceworkEarned,
    UiKey::MesLotQrDormant,
    UiKey::MesVisualSop,
    UiKey::WmsLowStockAlert,
    UiKey::WmsReorderThreshold,
    UiKey::WmsApprovedSubstitutes,
    UiKey::WmsAltiumImport,
    UiKey::WmsFirmwareNotesTextOnly,
    UiKey::WmsEcoArchivedReadOnly,
    UiKey::WmsFreightLandedCost,
    UiKey::WmsCompletePaidRma,
    UiKey::WmsBuffer100Boards,
    UiKey::WmsPackRange100To500,
    UiKey::CrmVipPortalTitle,
    UiKey::CrmQuickReorder,
    UiKey::CrmSampleEvaluation,
    UiKey::CrmReorderGapRadar,
    UiKey::SlaRunCheck,
    UiKey::SlaPausedForSlip,
    UiKey::SlaUploadBankSlip,
    UiKey::SlaVerifyBankSlip,
    UiKey::SlaJalaliHolidaySkipped,
    UiKey::SlaVipStoreCredit,
    UiKey::PriceIndexGold,
    UiKey::PriceIndexUsd,
    UiKey::PriceIndexIrr,
    UiKey::PriceIndexCustom,
    UiKey::PriceCheaperBuyMargin,
    UiKey::PriceOverRefCascade,
    UiKey::PriceReferenceHikeAlert,
    UiKey::AccBalancedJournal,
    UiKey::AccUnbalancedError,
    UiKey::AccCrcRealMargin,
    UiKey::AccHistoricalProfit,
    UiKey::AccInflationErosion,
    UiKey::AccBouncedSayadiCheck,
    UiKey::AccCashAdvanceRollover,
    UiKey::AccPeriodLocked,
    UiKey::AccPrintStatementTitle,
    UiKey::UnitRial,
    UiKey::UnitToman,
    UiKey::UnitPiece,
    UiKey::UnitBoard,
    UiKey::UnitHour,
    UiKey::UnitDay,
    UiKey::TelemetryLiveStream,
    UiKey::TelemetryLoadStep,
    UiKey::CopilotReadOnlyPlaceholder,
    UiKey::CopilotReadOnlyBadge,
    UiKey::OfflineBanner,
    UiKey::OfflineQueuePending,
    UiKey::OfflineSyncNow,
    UiKey::PwaInstallApp,
    UiKey::CommonSave,
    UiKey::CommonCancel,
    UiKey::CommonApprove,
    UiKey::CommonReject,
    UiKey::CommonDelete,
    UiKey::CommonRefresh,
    UiKey::CommonPrint,
    UiKey::CommonLoading,
    UiKey::CommonSuccess,
    UiKey::CommonNetworkError,
    UiKey::CommonUnauthorized,
    UiKey::CommonNotFound,
];

pub const fn t(lang: Lang, key: UiKey) -> &'static str {
    match (lang, key) {
        (Lang::Fa, UiKey::BrandName) => "اکساید تک | Oxide-OS",
        (Lang::En, UiKey::BrandName) => "OXIDE-TECH | Oxide-OS",
        (Lang::Fa, UiKey::BrandTagline) => "سیستم‌های نهفته صنعتی و کارخانه هوشمند مبتنی بر Rust",
        (Lang::En, UiKey::BrandTagline) => "Sovereign Embedded Systems & Pure Rust Factory OS",
        (Lang::Fa, UiKey::NavShowcase) => "معرفی و کاتالوگ",
        (Lang::En, UiKey::NavShowcase) => "Hardware Showcase",
        (Lang::Fa, UiKey::NavManifesto) => "فلسفه مهندسی",
        (Lang::En, UiKey::NavManifesto) => "Philosophy",
        (Lang::Fa, UiKey::NavArchitecture) => "معماری سیستم",
        (Lang::En, UiKey::NavArchitecture) => "Architecture",
        (Lang::Fa, UiKey::NavProducts) => "ماژول‌های سخت‌افزاری",
        (Lang::En, UiKey::NavProducts) => "Hardware Modules",
        (Lang::Fa, UiKey::NavLeadership) => "معماران سیستم",
        (Lang::En, UiKey::NavLeadership) => "Leadership",
        (Lang::Fa, UiKey::NavContact) => "تماس مهندسی",
        (Lang::En, UiKey::NavContact) => "Direct Contact",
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

        (Lang::Fa, UiKey::HeroStatus) => "Rust no_std · RTIC v2 · سیستم‌های نهفته صنعتی",
        (Lang::En, UiKey::HeroStatus) => "Rust no_std · RTIC v2 · Embedded Systems",
        (Lang::Fa, UiKey::HeroTitle) => "نسل جدید سیستم‌های نهفته و کنترلرهای آزمایشگاهی",
        (Lang::En, UiKey::HeroTitle) => "Next-Generation Embedded & Industrial Systems",
        (Lang::Fa, UiKey::HeroSubtitle) => {
            "ترکیب ۲۳ سال تجربه طراحی سخت‌افزار با ایمنی حافظه Rust برای کارکرد پایدار ۲۴/۷ در تجهیزات صنعتی و آزمایشگاهی."
        }
        (Lang::En, UiKey::HeroSubtitle) => {
            "Combining 23+ years of hardware co-design with Rust's memory safety for 24/7 mission-critical industrial operation."
        }
        (Lang::Fa, UiKey::HeroCtaPrimary) => "مشاهده ماژول‌های صنعتی",
        (Lang::En, UiKey::HeroCtaPrimary) => "Explore Solutions",
        (Lang::Fa, UiKey::HeroCtaSecondary) => "درخواست استعلام OEM",
        (Lang::En, UiKey::HeroCtaSecondary) => "Request OEM Quote",
        (Lang::Fa, UiKey::PillarVerticalOwnership) => "مالکیت عمودی کامل از Altium تا HMI",
        (Lang::En, UiKey::PillarVerticalOwnership) => "Complete Vertical Ownership",
        (Lang::Fa, UiKey::PillarRticDeterminism) => "قطعی‌گرایی زمان کامپایل با RTIC v2",
        (Lang::En, UiKey::PillarRticDeterminism) => "Compile-Time Determinism & RTIC v2",
        (Lang::Fa, UiKey::PillarFixedPointMath) => "ریاضیات ممیز ثابت و کنترلر MPC کالمن",
        (Lang::En, UiKey::PillarFixedPointMath) => "Fixed-Point Math & Kalman MPC",
        (Lang::Fa, UiKey::PillarZeroHeapPurity) => "خلوص بدون تخصیص پویا (Zero-Heap)",
        (Lang::En, UiKey::PillarZeroHeapPurity) => "Zero Dynamic Allocation Purity",
        (Lang::Fa, UiKey::PillarSovereignHmi) => "میکروکرنل مستقل و رابط گرافیکی Slint",
        (Lang::En, UiKey::PillarSovereignHmi) => "Sovereign Microkernel & Slint HMI",
        (Lang::Fa, UiKey::PillarEmiEmcSafety) => "انطباق صنعتی EMI/EMC و ایمنی عملکردی",
        (Lang::En, UiKey::PillarEmiEmcSafety) => "EMI/EMC Compliance & Functional Safety",

        (Lang::Fa, UiKey::Mod01LaminarName) => "واحد کنترل جریان هوای لمینار (هود)",
        (Lang::En, UiKey::Mod01LaminarName) => "Laminar Airflow Control Unit",
        (Lang::Fa, UiKey::Mod01LaminarSpecs) => {
            "تاخیر کمتر از ۵۰۰ میکروثانیه | STM32F407 | رله‌های اینترلاک ایمنی"
        }
        (Lang::En, UiKey::Mod01LaminarSpecs) => {
            "Latency: < 500us | STM32F407 | Interlocked Safety Relays"
        }
        (Lang::Fa, UiKey::Mod02MixerName) => "کنترلر روتاتور و میکسر دقیق آزمایشگاهی",
        (Lang::En, UiKey::Mod02MixerName) => "Precision Lab Mixer Rotator",
        (Lang::Fa, UiKey::Mod02MixerSpecs) => {
            "دقت سرعت ±۰.۱ دور | درایور FOC براشلس | نمایشگر ۶۰ فریم"
        }
        (Lang::En, UiKey::Mod02MixerSpecs) => {
            "Speed Accuracy: ±0.1 RPM | Brushless FOC | 60 FPS HMI"
        }
        (Lang::Fa, UiKey::Mod03ThermalMpcName) => "کنترلر حرارتی فضای‌حالت MPC با فیلتر کالمن",
        (Lang::En, UiKey::Mod03ThermalMpcName) => "State-Space MPC Thermal Controller",
        (Lang::Fa, UiKey::Mod03ThermalMpcSpecs) => {
            "پایداری دما ±۰.۰۱ درجه | همگام‌سازی چند MCU زیر ۱ میکروثانیه"
        }
        (Lang::En, UiKey::Mod03ThermalMpcSpecs) => {
            "Temp Stability: ±0.01°C | Multi-MCU Sync < 1us | Dual PT1000"
        }
        (Lang::Fa, UiKey::Mod04IncubatorOvenName) => "کنترلر آون و انکوباتور یکنواختی بالا",
        (Lang::En, UiKey::Mod04IncubatorOvenName) => "High-Uniformity Incubator Oven Controller",
        (Lang::Fa, UiKey::Mod04IncubatorOvenSpecs) => {
            "بازه +۵ تا ۲۵۰ درجه | یکنواختی ±۰.۳ درجه | دو محدودکننده ایمنی"
        }
        (Lang::En, UiKey::Mod04IncubatorOvenSpecs) => {
            "Range: +5°C to 250°C | Uniformity ±0.3°C | Dual Limiters"
        }
        (Lang::Fa, UiKey::Mod05RefrigeratedIncubatorName) => "کنترلر انکوباتور یخچال‌دار بیولوژیکی",
        (Lang::En, UiKey::Mod05RefrigeratedIncubatorName) => "Refrigerated Biological Incubator",
        (Lang::Fa, UiKey::Mod05RefrigeratedIncubatorSpecs) => {
            "بازه -۱۰ تا +۶۰ درجه | کنترل کمپرسور اینورتر | قفل ضدیخ"
        }
        (Lang::En, UiKey::Mod05RefrigeratedIncubatorSpecs) => {
            "Range: -10°C to +60°C | Inverter Compressor | Anti-Freeze Lock"
        }
        (Lang::Fa, UiKey::Mod06AutoclaveName) => "کنترلر ایمنی‌بحرانی اتوکلاو آزمایشگاهی",
        (Lang::En, UiKey::Mod06AutoclaveName) => "Safety-Critical Autoclave Controller",
        (Lang::Fa, UiKey::Mod06AutoclaveSpecs) => {
            "فشار ۴.۵ بار | دو ترنسدیوسر مستقل | ثبت چرخه رمزنگاری‌شده"
        }
        (Lang::En, UiKey::Mod06AutoclaveSpecs) => {
            "Pressure: 4.5 Bar | Dual Transducers | Audited Cycle Logs"
        }
        (Lang::Fa, UiKey::Mod07EdgeVisionName) => "نود بینایی ماشین صنعتی (Edge Vision)",
        (Lang::En, UiKey::Mod07EdgeVisionName) => "Smart Edge AI Vision Node",
        (Lang::Fa, UiKey::Mod07EdgeVisionSpecs) => {
            "پردازش ۶ تاپس NPU | بازرسی بصری بلادرنگ بدون نیاز به ابر"
        }
        (Lang::En, UiKey::Mod07EdgeVisionSpecs) => {
            "6 TOPS NPU | Real-Time Visual QA | Zero Cloud Dependency"
        }
        (Lang::Fa, UiKey::Mod08TelemetryMeshName) => "شبکه مش تله‌متری بی‌سیم صنعتی",
        (Lang::En, UiKey::Mod08TelemetryMeshName) => "Wireless Industrial Telemetry Mesh",
        (Lang::Fa, UiKey::Mod08TelemetryMeshSpecs) => {
            "تاخیر زیر ۲۰ میلی‌ثانیه | MQTT بدون هیپ | رمزنگاری TLS 1.3"
        }
        (Lang::En, UiKey::Mod08TelemetryMeshSpecs) => "Latency < 20ms | Heap-Free MQTT | TLS 1.3",
        (Lang::Fa, UiKey::Mod09DiagnosticSlmName) => "هسته تشخیص خطای محلی (On-Device Core)",
        (Lang::En, UiKey::Mod09DiagnosticSlmName) => "On-Device Diagnostic Core",
        (Lang::Fa, UiKey::Mod09DiagnosticSlmSpecs) => {
            "استقرار ۱۰۰٪ محلی روی لینوکس صنعتی بدون خروج داده"
        }
        (Lang::En, UiKey::Mod09DiagnosticSlmSpecs) => {
            "100% On-Premise Diagnostics | Zero Data Leakage"
        }

        (Lang::Fa, UiKey::AuthSignIn) => "ورود به سیستم",
        (Lang::En, UiKey::AuthSignIn) => "Sign In",
        (Lang::Fa, UiKey::AuthSignOut) => "خروج از حساب",
        (Lang::En, UiKey::AuthSignOut) => "Sign Out",
        (Lang::Fa, UiKey::AuthPasskey) => "ورود بیومتریک با Passkey",
        (Lang::En, UiKey::AuthPasskey) => "Sign In with Passkey",
        (Lang::Fa, UiKey::AuthRegisterPasskey) => "ثبت کلید امنیتی جدید (اثرانگشت / FaceID)",
        (Lang::En, UiKey::AuthRegisterPasskey) => "Register New Hardware Passkey",
        (Lang::Fa, UiKey::AuthUsername) => "نام کاربری یا ایمیل",
        (Lang::En, UiKey::AuthUsername) => "Username or Email",
        (Lang::Fa, UiKey::AuthPassword) => "گذرواژه",
        (Lang::En, UiKey::AuthPassword) => "Password",
        (Lang::Fa, UiKey::AuthRequestOemQuote) => "درخواست پروفایل OEM / استعلام برد سفارشی",
        (Lang::En, UiKey::AuthRequestOemQuote) => "Request OEM Profile / Custom Board Quote",
        (Lang::Fa, UiKey::AuthSmsDisabledDefault) => "تایید پیامکی به صورت پیش‌فرض غیرفعال است",
        (Lang::En, UiKey::AuthSmsDisabledDefault) => "SMS verification is disabled by default",
        (Lang::Fa, UiKey::AuthSessionExpired) => "نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.",
        (Lang::En, UiKey::AuthSessionExpired) => "Session expired; please sign in again.",
        (Lang::Fa, UiKey::AuthRateLimited) => "تعداد تلاش بیش از حد مجاز است؛ لطفاً کمی صبر کنید.",
        (Lang::En, UiKey::AuthRateLimited) => "Too many attempts; please wait before retrying.",

        (Lang::Fa, UiKey::MesStartTimer) => "شروع زمان‌سنج کار",
        (Lang::En, UiKey::MesStartTimer) => "Start Task Timer",
        (Lang::Fa, UiKey::MesStopTimer) => "توقف و ثبت کارکرد",
        (Lang::En, UiKey::MesStopTimer) => "Stop & Log Output",
        (Lang::Fa, UiKey::MesLogFault) => "ثبت خطای کنترل کیفیت (نیازمند تایید عملیات)",
        (Lang::En, UiKey::MesLogFault) => "Log QA Fault (Requires Ops Approval)",
        (Lang::Fa, UiKey::MesFaultPhotoNote) => "شرح خطا و لینک/کد عکس برد معیوب",
        (Lang::En, UiKey::MesFaultPhotoNote) => "Fault Description & Defect Photo Reference",
        (Lang::Fa, UiKey::MesPendingStrikeApprovals) => {
            "خطاهای در انتظار تایید فائز / منیب (۳-Strike)"
        }
        (Lang::En, UiKey::MesPendingStrikeApprovals) => {
            "Pending Ops Strike Approvals (Faez / Monib)"
        }
        (Lang::Fa, UiKey::MesApproveStrike) => "تایید خطا و اعمال استرایک",
        (Lang::En, UiKey::MesApproveStrike) => "Approve Fault & Record Strike",
        (Lang::Fa, UiKey::MesRejectStrike) => "رد گزارش خطا",
        (Lang::En, UiKey::MesRejectStrike) => "Reject Fault Report",
        (Lang::Fa, UiKey::MesStationPickPlace) => "ایستگاه مونتاژ دستی SMD (فاطمه / مرجان)",
        (Lang::En, UiKey::MesStationPickPlace) => "Hand SMD Pick-and-Place (Fatemeh / Marjan)",
        (Lang::Fa, UiKey::MesStationSensorPrep) => "ایستگاه آماده‌سازی سنسور (فاطمه / مرجان)",
        (Lang::En, UiKey::MesStationSensorPrep) => "Sensor Probe Prep (Fatemeh / Marjan)",
        (Lang::Fa, UiKey::MesStationSolderPot) => "وان قلع فلت و بک‌پیکینگ (کارن)",
        (Lang::En, UiKey::MesStationSolderPot) => "Flat-Rate Solder Pot & Back-Pick (Karen)",
        (Lang::Fa, UiKey::MesStationFinalTest) => "تست نهایی Hipot و تریاژ (کارن)",
        (Lang::En, UiKey::MesStationFinalTest) => "Final Hipot Test & Triage (Karen)",
        (Lang::Fa, UiKey::MesPieceworkEarned) => "دستمزد کارمزدی ثبت‌شده",
        (Lang::En, UiKey::MesPieceworkEarned) => "Logged Piecework Wages",
        (Lang::Fa, UiKey::MesLotQrDormant) => "برچسب QR لات غیرفعال است (بدون الزام سریال)",
        (Lang::En, UiKey::MesLotQrDormant) => "Lot QR Stickers Dormant (No Mandatory Serials)",
        (Lang::Fa, UiKey::MesVisualSop) => "دستورالعمل تصویری مونتاژ (Visual SOP)",
        (Lang::En, UiKey::MesVisualSop) => "Visual Assembly SOP",

        (Lang::Fa, UiKey::WmsLowStockAlert) => "هشدار کمبود پیش‌ازصفر و قطعات جایگزین",
        (Lang::En, UiKey::WmsLowStockAlert) => "Pre-Zero Low-Stock Alert & Substitutes",
        (Lang::Fa, UiKey::WmsReorderThreshold) => "نقطه سفارش ایمنی",
        (Lang::En, UiKey::WmsReorderThreshold) => "Safety Reorder Point",
        (Lang::Fa, UiKey::WmsApprovedSubstitutes) => "قطعات جایگزین تاییدشده",
        (Lang::En, UiKey::WmsApprovedSubstitutes) => "Approved Substitutes",
        (Lang::Fa, UiKey::WmsAltiumImport) => "ورود BOM آلتیوم (CSV) و بایگانی نسخه قبل",
        (Lang::En, UiKey::WmsAltiumImport) => "Import Altium CSV & Archive Prior ECO",
        (Lang::Fa, UiKey::WmsFirmwareNotesTextOnly) => {
            "یادداشت متنی فریمور (آپلود فایل .hex مجاز نیست)"
        }
        (Lang::En, UiKey::WmsFirmwareNotesTextOnly) => {
            "Text-Only Firmware Notes (.hex Binary Blocked)"
        }
        (Lang::Fa, UiKey::WmsEcoArchivedReadOnly) => "نسخه‌های قبلی PCB فقط-خواندنی بایگانی شدند",
        (Lang::En, UiKey::WmsEcoArchivedReadOnly) => "Prior PCB Revisions Archived Read-Only",
        (Lang::Fa, UiKey::WmsFreightLandedCost) => "هزینه باربری خرید (سرشکن در بهای تمام‌شده)",
        (Lang::En, UiKey::WmsFreightLandedCost) => {
            "Inbound Freight IRR (Capitalized into Landed Cost)"
        }
        (Lang::Fa, UiKey::WmsCompletePaidRma) => "تکمیل تعمیر غیرگارانتی (RMA) و صدور فاکتور اتمیک",
        (Lang::En, UiKey::WmsCompletePaidRma) => "Complete Paid RMA & Post Atomic GL",
        (Lang::Fa, UiKey::WmsBuffer100Boards) => "بافر تولید ماهانه ۱۰۰ برد (Sub-Assembly - OX)",
        (Lang::En, UiKey::WmsBuffer100Boards) => "100 Boards/Mo MTS Buffer (Sub-Assembly - OX)",
        (Lang::Fa, UiKey::WmsPackRange100To500) => "بسته‌بندی خرید ۱۰۰ تا ۵۰۰ عددی",
        (Lang::En, UiKey::WmsPackRange100To500) => "100–500 Pack Purchasing Draft",

        (Lang::Fa, UiKey::CrmVipPortalTitle) => "پورتال اختصاصی ۷ مشتری کلیدی OEM",
        (Lang::En, UiKey::CrmVipPortalTitle) => "Dedicated 7 VIP OEM Reorder Portal",
        (Lang::Fa, UiKey::CrmQuickReorder) => "سفارش مجدد سریع برد",
        (Lang::En, UiKey::CrmQuickReorder) => "Quick Board Reorder",
        (Lang::Fa, UiKey::CrmSampleEvaluation) => "ارزیابی نمونه مهندسی",
        (Lang::En, UiKey::CrmSampleEvaluation) => "Engineering Sample Evaluation",
        (Lang::Fa, UiKey::CrmReorderGapRadar) => "رادار فاصله سفارش مجدد مشتریان",
        (Lang::En, UiKey::CrmReorderGapRadar) => "Client Reorder Gap Radar",
        (Lang::Fa, UiKey::SlaRunCheck) => "اجرای بررسی SLA دو مرحله‌ای",
        (Lang::En, UiKey::SlaRunCheck) => "Run Two-Step SLA Sweep",
        (Lang::Fa, UiKey::SlaPausedForSlip) => "توقف تایمر SLA (فیش واریزی در انتظار تایید)",
        (Lang::En, UiKey::SlaPausedForSlip) => "SLA Clock Paused (Slip Pending Verification)",
        (Lang::Fa, UiKey::SlaUploadBankSlip) => "ثبت فیش واریزی بانکی",
        (Lang::En, UiKey::SlaUploadBankSlip) => "Upload Bank Transfer Slip",
        (Lang::Fa, UiKey::SlaVerifyBankSlip) => "تایید فیش واریزی و آزادسازی سفارش",
        (Lang::En, UiKey::SlaVerifyBankSlip) => "Verify Slip & Confirm Payment",
        (Lang::Fa, UiKey::SlaJalaliHolidaySkipped) => "تعطیلات رسمی/نوروز از شمارش SLA کسر می‌شود",
        (Lang::En, UiKey::SlaJalaliHolidaySkipped) => {
            "Jalali/Nowruz Holidays Excluded from SLA Clock"
        }
        (Lang::Fa, UiKey::SlaVipStoreCredit) => "اعتبار فروشگاهی OEM (حساب ۲۰۱۰)",
        (Lang::En, UiKey::SlaVipStoreCredit) => "VIP Store Credit (GL 2010)",

        (Lang::Fa, UiKey::PriceIndexGold) => "شاخص طلای ۱۸ عیار",
        (Lang::En, UiKey::PriceIndexGold) => "18K Gold Index",
        (Lang::Fa, UiKey::PriceIndexUsd) => "شاخص دلار آزاد (IRR)",
        (Lang::En, UiKey::PriceIndexUsd) => "USD/IRR Exchange Index",
        (Lang::Fa, UiKey::PriceIndexIrr) => "شاخص ریالی داخلی",
        (Lang::En, UiKey::PriceIndexIrr) => "Domestic IRR Index",
        (Lang::Fa, UiKey::PriceIndexCustom) => "شاخص سفارشی مدیریت",
        (Lang::En, UiKey::PriceIndexCustom) => "Custom Executive Index",
        (Lang::Fa, UiKey::PriceCheaperBuyMargin) => "سود خرید زیر مرجع (حساب ۴۳۰۰ — قیمت برد ثابت)",
        (Lang::En, UiKey::PriceCheaperBuyMargin) => {
            "Cheaper-Buy Procurement Margin (GL 4300 — Board Price Protected)"
        }
        (Lang::Fa, UiKey::PriceOverRefCascade) => "رشد بالای مرجع — بروزرسانی زنجیره‌ای BOM",
        (Lang::En, UiKey::PriceOverRefCascade) => {
            "Over-Reference Cost Hike — Atomic BOM Upward Cascade"
        }
        (Lang::Fa, UiKey::PriceReferenceHikeAlert) => "هشدار تغییر قیمت مرجع و ثبت کار برای فاتح",
        (Lang::En, UiKey::PriceReferenceHikeAlert) => "Reference Price Hike Alert & Fateh To-Do",
        (Lang::Fa, UiKey::AccBalancedJournal) => "سند حسابداری دوطرفه (عدد صحیح ریال)",
        (Lang::En, UiKey::AccBalancedJournal) => "Balanced Double-Entry Journal (Integer IRR)",
        (Lang::Fa, UiKey::AccUnbalancedError) => {
            "تراز سند برقرار نیست: جمع بدهکار باید دقیقاً برابر بستانکار باشد."
        }
        (Lang::En, UiKey::AccUnbalancedError) => {
            "Unbalanced journal: total debits must exactly equal total credits."
        }
        (Lang::Fa, UiKey::AccCrcRealMargin) => "حاشیه سود واقعی جایگزینی (CRC)",
        (Lang::En, UiKey::AccCrcRealMargin) => "CRC Real Replacement Margin",
        (Lang::Fa, UiKey::AccHistoricalProfit) => "سود دفتری تاریخی",
        (Lang::En, UiKey::AccHistoricalProfit) => "Historical Book Profit",
        (Lang::Fa, UiKey::AccInflationErosion) => "فرسایش تورمی سود دفتری",
        (Lang::En, UiKey::AccInflationErosion) => "Inflation Erosion of Book Profit",
        (Lang::Fa, UiKey::AccBouncedSayadiCheck) => "ثبت برگشت چک صیادی و سند معکوس",
        (Lang::En, UiKey::AccBouncedSayadiCheck) => "Mark Check Bounced & Post GL Reversal",
        (Lang::Fa, UiKey::AccCashAdvanceRollover) => "انتقال مانده مساعده پرسنلی به ماه بعد",
        (Lang::En, UiKey::AccCashAdvanceRollover) => "Cash-Advance Debt Rollover",
        (Lang::Fa, UiKey::AccPeriodLocked) => "دوره مالی قفل شده است",
        (Lang::En, UiKey::AccPeriodLocked) => "Fiscal Period Locked",
        (Lang::Fa, UiKey::AccPrintStatementTitle) => "صورت‌حساب رسمی طرف‌حساب اکساید تک",
        (Lang::En, UiKey::AccPrintStatementTitle) => "Oxide-Tech Official Party Account Statement",

        (Lang::Fa, UiKey::UnitRial) => "ریال",
        (Lang::En, UiKey::UnitRial) => "IRR",
        (Lang::Fa, UiKey::UnitToman) => "تومان",
        (Lang::En, UiKey::UnitToman) => "Toman",
        (Lang::Fa, UiKey::UnitPiece) => "عدد",
        (Lang::En, UiKey::UnitPiece) => "pcs",
        (Lang::Fa, UiKey::UnitBoard) => "برد",
        (Lang::En, UiKey::UnitBoard) => "boards",
        (Lang::Fa, UiKey::UnitHour) => "ساعت",
        (Lang::En, UiKey::UnitHour) => "hr",
        (Lang::Fa, UiKey::UnitDay) => "روز",
        (Lang::En, UiKey::UnitDay) => "days",
        (Lang::Fa, UiKey::TelemetryLiveStream) => "تله‌متری زنده سخت‌افزار (SSE)",
        (Lang::En, UiKey::TelemetryLiveStream) => "Live Hardware Telemetry (SSE)",
        (Lang::Fa, UiKey::TelemetryLoadStep) => "فرمان پله بار (Load Step)",
        (Lang::En, UiKey::TelemetryLoadStep) => "Dispatch Load Step",
        (Lang::Fa, UiKey::CopilotReadOnlyPlaceholder) => {
            "پرسش خواندنی از وضعیت انبار، تولید، چک‌ها یا حاشیه سود CRC..."
        }
        (Lang::En, UiKey::CopilotReadOnlyPlaceholder) => {
            "Ask read-only query on stock, MES, checks, or CRC margin..."
        }
        (Lang::Fa, UiKey::CopilotReadOnlyBadge) => "فقط-خواندنی · ایزوله بر اساس نقش",
        (Lang::En, UiKey::CopilotReadOnlyBadge) => "Read-Only · RBAC Isolated",
        (Lang::Fa, UiKey::OfflineBanner) => {
            "حالت آفلاین فعال است — رویدادهای کارگاه در صف امن ذخیره می‌شوند"
        }
        (Lang::En, UiKey::OfflineBanner) => "Offline Mode Active — Workshop Events Queued Safely",
        (Lang::Fa, UiKey::OfflineQueuePending) => "رویداد آفلاین در صف همگام‌سازی",
        (Lang::En, UiKey::OfflineQueuePending) => "Offline Events Queued for Sync",
        (Lang::Fa, UiKey::OfflineSyncNow) => "همگام‌سازی صف آفلاین",
        (Lang::En, UiKey::OfflineSyncNow) => "Sync Offline Queue",
        (Lang::Fa, UiKey::PwaInstallApp) => "نصب اپلیکیشن Oxide-OS روی گوشی",
        (Lang::En, UiKey::PwaInstallApp) => "Install Oxide-OS App",

        (Lang::Fa, UiKey::CommonSave) => "ذخیره",
        (Lang::En, UiKey::CommonSave) => "Save",
        (Lang::Fa, UiKey::CommonCancel) => "انصراف",
        (Lang::En, UiKey::CommonCancel) => "Cancel",
        (Lang::Fa, UiKey::CommonApprove) => "تایید",
        (Lang::En, UiKey::CommonApprove) => "Approve",
        (Lang::Fa, UiKey::CommonReject) => "رد",
        (Lang::En, UiKey::CommonReject) => "Reject",
        (Lang::Fa, UiKey::CommonDelete) => "حذف",
        (Lang::En, UiKey::CommonDelete) => "Delete",
        (Lang::Fa, UiKey::CommonRefresh) => "بروزرسانی",
        (Lang::En, UiKey::CommonRefresh) => "Refresh",
        (Lang::Fa, UiKey::CommonPrint) => "چاپ",
        (Lang::En, UiKey::CommonPrint) => "Print",
        (Lang::Fa, UiKey::CommonLoading) => "در حال بارگذاری...",
        (Lang::En, UiKey::CommonLoading) => "Loading...",
        (Lang::Fa, UiKey::CommonSuccess) => "عملیات با موفقیت انجام شد.",
        (Lang::En, UiKey::CommonSuccess) => "Operation completed successfully.",
        (Lang::Fa, UiKey::CommonNetworkError) => {
            "خطا در ارتباط با سرور — در صورت آفلاین بودن در صف ذخیره می‌شود."
        }
        (Lang::En, UiKey::CommonNetworkError) => "Network error — queued locally if offline.",
        (Lang::Fa, UiKey::CommonUnauthorized) => "سطح دسترسی شما برای این بخش کافی نیست.",
        (Lang::En, UiKey::CommonUnauthorized) => "Insufficient permissions for this action.",
        (Lang::Fa, UiKey::CommonNotFound) => "مورد درخواستی یافت نشد.",
        (Lang::En, UiKey::CommonNotFound) => "Requested record not found.",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_all_ui_keys_have_bilingual_parity() {
        assert!(is_rtl(Lang::Fa));
        assert!(!is_rtl(Lang::En));
        assert_eq!(html_dir(Lang::Fa), "rtl");
        assert_eq!(locale_code(Lang::Fa), "fa-IR");
        for &key in ALL_UI_KEYS {
            assert!(
                !t(Lang::Fa, key).trim().is_empty(),
                "Missing FA translation for {:?}",
                key
            );
            assert!(
                !t(Lang::En, key).trim().is_empty(),
                "Missing EN translation for {:?}",
                key
            );
        }
    }
}
