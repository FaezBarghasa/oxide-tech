use super::UiKey;

pub(super) const fn t_en(key: UiKey) -> &'static str {
    match key {
        UiKey::BrandName => "OXIDE-TECH | Oxide-OS",
        UiKey::BrandTagline => "Sovereign Embedded Systems & Pure Rust Factory OS",
        UiKey::NavShowcase => "Hardware Showcase",
        UiKey::NavManifesto => "Philosophy",
        UiKey::NavArchitecture => "Architecture",
        UiKey::NavProducts => "Hardware Modules",
        UiKey::NavLeadership => "Leadership",
        UiKey::NavContact => "Direct Contact",
        UiKey::NavExecutive => "Executive BI",
        UiKey::NavWorkbench => "MES Workbench",
        UiKey::NavOpsWms => "Ops & WMS",
        UiKey::NavPricing => "Dynamic Pricing",
        UiKey::NavAccounting => "Accounting v2 & Sayadi",
        UiKey::NavCrmVip => "VIP OEM & CRM",
        UiKey::NavLogistics => "Logistics & RFQ",
        UiKey::NavHr => "Time Tracker, HR & Calibration",
        UiKey::NavCms => "CMS & Public Catalog",
        UiKey::NavSettings => "System Settings",
        UiKey::HeroStatus => "Rust no_std · RTIC v2 · Embedded Systems",
        UiKey::HeroTitle => "Next-Generation Embedded & Industrial Systems",
        UiKey::HeroSubtitle => {
            "Combining 23+ years of hardware co-design with Rust's memory safety for 24/7 mission-critical industrial operation."
        },
        UiKey::HeroCtaPrimary => "Explore Solutions",
        UiKey::HeroCtaSecondary => "Request OEM Quote",
        UiKey::PillarVerticalOwnership => "Complete Vertical Ownership",
        UiKey::PillarRticDeterminism => "Compile-Time Determinism & RTIC v2",
        UiKey::PillarFixedPointMath => "Fixed-Point Math & Kalman MPC",
        UiKey::PillarZeroHeapPurity => "Zero Dynamic Allocation Purity",
        UiKey::PillarSovereignHmi => "Sovereign Microkernel & Slint HMI",
        UiKey::PillarEmiEmcSafety => "EMI/EMC Compliance & Functional Safety",
        UiKey::Mod01LaminarName => "Laminar Airflow Control Unit",
        UiKey::Mod01LaminarSpecs => {
            "Latency: < 500us | STM32F407 | Interlocked Safety Relays"
        },
        UiKey::Mod02MixerName => "Precision Lab Mixer Rotator",
        UiKey::Mod02MixerSpecs => {
            "Speed Accuracy: ±0.1 RPM | Brushless FOC | 60 FPS HMI"
        },
        UiKey::Mod03ThermalMpcName => "State-Space MPC Thermal Controller",
        UiKey::Mod03ThermalMpcSpecs => {
            "Temp Stability: ±0.01°C | Multi-MCU Sync < 1us | Dual PT1000"
        },
        UiKey::Mod04IncubatorOvenName => "High-Uniformity Incubator Oven Controller",
        UiKey::Mod04IncubatorOvenSpecs => {
            "Range: +5°C to 250°C | Uniformity ±0.3°C | Dual Limiters"
        },
        UiKey::Mod05RefrigeratedIncubatorName => "Refrigerated Biological Incubator",
        UiKey::Mod05RefrigeratedIncubatorSpecs => {
            "Range: -10°C to +60°C | Inverter Compressor | Anti-Freeze Lock"
        },
        UiKey::Mod06AutoclaveName => "Safety-Critical Autoclave Controller",
        UiKey::Mod06AutoclaveSpecs => {
            "Pressure: 4.5 Bar | Dual Transducers | Audited Cycle Logs"
        },
        UiKey::Mod07EdgeVisionName => "Smart Edge AI Vision Node",
        UiKey::Mod07EdgeVisionSpecs => {
            "6 TOPS NPU | Real-Time Visual QA | Zero Cloud Dependency"
        },
        UiKey::Mod08TelemetryMeshName => "Wireless Industrial Telemetry Mesh",
        UiKey::Mod08TelemetryMeshSpecs => "Latency < 20ms | Heap-Free MQTT | TLS 1.3",
        UiKey::Mod09DiagnosticSlmName => "On-Device Diagnostic Core",
        UiKey::Mod09DiagnosticSlmSpecs => {
            "100% On-Premise Diagnostics | Zero Data Leakage"
        },
        UiKey::AuthSignIn => "Sign In",
        UiKey::AuthSignOut => "Sign Out",
        UiKey::AuthPasskey => "Sign In with Passkey",
        UiKey::AuthRegisterPasskey => "Register New Hardware Passkey",
        UiKey::AuthUsername => "Username or Email",
        UiKey::AuthPassword => "Password",
        UiKey::AuthRequestOemQuote => "Request OEM Profile / Custom Board Quote",
        UiKey::AuthSmsDisabledDefault => "SMS verification is disabled by default",
        UiKey::AuthSessionExpired => "Session expired; please sign in again.",
        UiKey::AuthRateLimited => "Too many attempts; please wait before retrying.",
        UiKey::MesStartTimer => "Start Task Timer",
        UiKey::MesStopTimer => "Stop & Log Output",
        UiKey::MesLogFault => "Log QA Fault (Requires Ops Approval)",
        UiKey::MesFaultPhotoNote => "Fault Description & Defect Photo Reference",
        UiKey::MesPendingStrikeApprovals => {
            "Pending Ops Strike Approvals (Faez / Monib)"
        },
        UiKey::MesApproveStrike => "Approve Fault & Record Strike",
        UiKey::MesRejectStrike => "Reject Fault Report",
        UiKey::MesStationPickPlace => "Hand SMD Pick-and-Place (Fatemeh / Marjan)",
        UiKey::MesStationSensorPrep => "Sensor Probe Prep (Fatemeh / Marjan)",
        UiKey::MesStationSolderPot => "Flat-Rate Solder Pot & Back-Pick (Karen)",
        UiKey::MesStationFinalTest => "Final Hipot Test & Triage (Karen)",
        UiKey::MesPieceworkEarned => "Logged Piecework Wages",
        UiKey::MesLotQrDormant => "Lot QR Stickers Dormant (No Mandatory Serials)",
        UiKey::MesVisualSop => "Visual Assembly SOP",
        UiKey::WmsLowStockAlert => "Pre-Zero Low-Stock Alert & Substitutes",
        UiKey::WmsReorderThreshold => "Safety Reorder Point",
        UiKey::WmsApprovedSubstitutes => "Approved Substitutes",
        UiKey::WmsAltiumImport => "Import Altium CSV & Archive Prior ECO",
        UiKey::WmsFirmwareNotesTextOnly => {
            "Text-Only Firmware Notes (.hex Binary Blocked)"
        },
        UiKey::WmsEcoArchivedReadOnly => "Prior PCB Revisions Archived Read-Only",
        UiKey::WmsFreightLandedCost => {
            "Inbound Freight IRR (Capitalized into Landed Cost)"
        },
        UiKey::WmsCompletePaidRma => "Complete Paid RMA & Post Atomic GL",
        UiKey::WmsBuffer100Boards => "100 Boards/Mo MTS Buffer (Sub-Assembly - OX)",
        UiKey::WmsPackRange100To500 => "100–500 Pack Purchasing Draft",
        UiKey::CrmVipPortalTitle => "Dedicated 7 VIP OEM Reorder Portal",
        UiKey::CrmQuickReorder => "Quick Board Reorder",
        UiKey::CrmSampleEvaluation => "Engineering Sample Evaluation",
        UiKey::CrmReorderGapRadar => "Client Reorder Gap Radar",
        UiKey::SlaRunCheck => "Run Two-Step SLA Sweep",
        UiKey::SlaPausedForSlip => "SLA Clock Paused (Slip Pending Verification)",
        UiKey::SlaUploadBankSlip => "Upload Bank Transfer Slip",
        UiKey::SlaVerifyBankSlip => "Verify Slip & Confirm Payment",
        UiKey::SlaJalaliHolidaySkipped => {
            "Jalali/Nowruz Holidays Excluded from SLA Clock"
        },
        UiKey::SlaVipStoreCredit => "VIP Store Credit (GL 2010)",
        UiKey::PriceIndexGold => "18K Gold Index",
        UiKey::PriceIndexUsd => "USD/IRR Exchange Index",
        UiKey::PriceIndexIrr => "Domestic IRR Index",
        UiKey::PriceIndexCustom => "Custom Executive Index",
        UiKey::PriceCheaperBuyMargin => {
            "Cheaper-Buy Procurement Margin (GL 4300 — Board Price Protected)"
        },
        UiKey::PriceOverRefCascade => {
            "Over-Reference Cost Hike — Atomic BOM Upward Cascade"
        },
        UiKey::PriceReferenceHikeAlert => "Reference Price Hike Alert & Fateh To-Do",
        UiKey::AccBalancedJournal => "Balanced Double-Entry Journal (Integer IRR)",
        UiKey::AccUnbalancedError => {
            "Unbalanced journal: total debits must exactly equal total credits."
        },
        UiKey::AccCrcRealMargin => "CRC Real Replacement Margin",
        UiKey::AccHistoricalProfit => "Historical Book Profit",
        UiKey::AccInflationErosion => "Inflation Erosion of Book Profit",
        UiKey::AccBouncedSayadiCheck => "Mark Check Bounced & Post GL Reversal",
        UiKey::AccCashAdvanceRollover => "Cash-Advance Debt Rollover",
        UiKey::AccPeriodLocked => "Fiscal Period Locked",
        UiKey::AccPrintStatementTitle => "Oxide-Tech Official Party Account Statement",
        UiKey::UnitRial => "IRR",
        UiKey::UnitToman => "Toman",
        UiKey::UnitPiece => "pcs",
        UiKey::UnitBoard => "boards",
        UiKey::UnitHour => "hr",
        UiKey::UnitDay => "days",
        UiKey::TelemetryLiveStream => "Live Hardware Telemetry (SSE)",
        UiKey::TelemetryLoadStep => "Dispatch Load Step",
        UiKey::CopilotReadOnlyPlaceholder => {
            "Ask read-only query on stock, MES, checks, or CRC margin..."
        },
        UiKey::CopilotReadOnlyBadge => "Read-Only · RBAC Isolated",
        UiKey::OfflineBanner => "Offline Mode Active — Workshop Events Queued Safely",
        UiKey::OfflineQueuePending => "Offline Events Queued for Sync",
        UiKey::OfflineSyncNow => "Sync Offline Queue",
        UiKey::PwaInstallApp => "Install Oxide-OS App",
        UiKey::CommonSave => "Save",
        UiKey::CommonCancel => "Cancel",
        UiKey::CommonApprove => "Approve",
        UiKey::CommonReject => "Reject",
        UiKey::CommonDelete => "Delete",
        UiKey::CommonRefresh => "Refresh",
        UiKey::CommonPrint => "Print",
        UiKey::CommonLoading => "Loading...",
        UiKey::CommonSuccess => "Operation completed successfully.",
        UiKey::CommonNetworkError => "Network error — queued locally if offline.",
        UiKey::CommonUnauthorized => "Insufficient permissions for this action.",
        UiKey::CommonNotFound => "Requested record not found.",
    }
}
