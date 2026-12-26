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

mod en;
mod fa;

pub const fn t(lang: Lang, key: UiKey) -> &'static str {
    match lang {
        Lang::Fa => fa::t_fa(key),
        Lang::En => en::t_en(key),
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
