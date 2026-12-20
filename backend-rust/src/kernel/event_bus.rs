use crate::db::surreal::{AppState, RealtimeEvent};
use chrono::Utc;

/// Domain event topics emitted across Oxide-OS with strict RBAC visibility boundaries.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DomainTopic {
    InventoryLowStock,
    PricingRefHike,
    PricingBomCascade,
    FinanceBouncedCheck,
    SlaOrderEvent,
    MesStrikePending,
    MesStrikeApproved,
    TelemetryReading,
    TelemetryLoadStep,
    SystemAnnouncement,
}

impl DomainTopic {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::InventoryLowStock => "inventory.low_stock",
            Self::PricingRefHike => "pricing.ref_hike",
            Self::PricingBomCascade => "pricing.bom_cascade",
            Self::FinanceBouncedCheck => "finance.bounced_check",
            Self::SlaOrderEvent => "sla.order_event",
            Self::MesStrikePending => "mes.strike_pending",
            Self::MesStrikeApproved => "mes.strike_approved",
            Self::TelemetryReading => "telemetry.reading",
            Self::TelemetryLoadStep => "telemetry.load_step",
            Self::SystemAnnouncement => "system.announcement",
        }
    }
}

/// Emits a typed domain event onto the shared Tokio broadcast bus.
/// Delivery to SSE clients is strictly filtered by caller permissions in `crate::realtime`.
pub fn publish_domain_event(
    state: &AppState,
    topic: DomainTopic,
    entity_id: impl Into<String>,
    actor: impl Into<String>,
    summary: impl Into<String>,
) {
    let _ = state.events_tx.send(RealtimeEvent {
        topic: topic.as_str().to_string(),
        entity_id: entity_id.into(),
        actor: actor.into(),
        summary: summary.into(),
        timestamp: Utc::now().to_rfc3339(),
    });
}
