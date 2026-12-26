use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    SuperAdmin,
    Operations,
    Accountant,
    Worker,
    VipClient,
    Visitor,
}

impl Role {
    pub fn as_str(self) -> &'static str {
        match self {
            Role::SuperAdmin => "super_admin",
            Role::Operations => "operations",
            Role::Accountant => "accountant",
            Role::Worker => "worker",
            Role::VipClient => "vip_client",
            Role::Visitor => "visitor",
        }
    }

    pub fn from_str_id(raw: &str) -> Option<Self> {
        match raw.trim() {
            "super_admin" => Some(Role::SuperAdmin),
            "operations" => Some(Role::Operations),
            "accountant" => Some(Role::Accountant),
            "worker" => Some(Role::Worker),
            "vip_client" => Some(Role::VipClient),
            "visitor" => Some(Role::Visitor),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Permission {
    #[serde(rename = "users:manage")]
    UsersManage,
    #[serde(rename = "users:view")]
    UsersView,
    #[serde(rename = "roles:assign")]
    RolesAssign,
    #[serde(rename = "audit:view")]
    AuditView,
    #[serde(rename = "pricing:master")]
    PricingMaster,
    #[serde(rename = "analytics:executive")]
    AnalyticsExecutive,
    #[serde(rename = "ops:inventory")]
    OpsInventory,
    #[serde(rename = "ops:bom")]
    OpsBom,
    #[serde(rename = "ops:rma")]
    OpsRma,
    #[serde(rename = "workorders:execute")]
    WorkordersExecute,
    #[serde(rename = "finance:manage")]
    FinanceManage,
    #[serde(rename = "finance:view")]
    FinanceView,
    #[serde(rename = "vip:catalog")]
    VipCatalog,
    #[serde(rename = "vip:orders")]
    VipOrders,
    #[serde(rename = "quotes:request")]
    QuotesRequest,
}

impl Permission {
    pub fn as_str(self) -> &'static str {
        match self {
            Permission::UsersManage => "users:manage",
            Permission::UsersView => "users:view",
            Permission::RolesAssign => "roles:assign",
            Permission::AuditView => "audit:view",
            Permission::PricingMaster => "pricing:master",
            Permission::AnalyticsExecutive => "analytics:executive",
            Permission::OpsInventory => "ops:inventory",
            Permission::OpsBom => "ops:bom",
            Permission::OpsRma => "ops:rma",
            Permission::WorkordersExecute => "workorders:execute",
            Permission::FinanceManage => "finance:manage",
            Permission::FinanceView => "finance:view",
            Permission::VipCatalog => "vip:catalog",
            Permission::VipOrders => "vip:orders",
            Permission::QuotesRequest => "quotes:request",
        }
    }

    pub fn is_admin_only(self) -> bool {
        matches!(
            self,
            Permission::UsersManage | Permission::UsersView | Permission::RolesAssign
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AppRoute {
    Index,
    Login,
    Executive,
    Ops,
    Accounting,
    Pricing,
    Crm,
    Admin,
    Workbench,
    VipPortal,
}

pub const ALL_VALID_PERMISSIONS: &[&str] = &[
    "users:manage",
    "users:view",
    "roles:assign",
    "audit:view",
    "pricing:master",
    "analytics:executive",
    "ops:inventory",
    "ops:bom",
    "ops:rma",
    "workorders:execute",
    "finance:manage",
    "finance:view",
    "vip:catalog",
    "vip:orders",
    "quotes:request",
];

pub fn role_has_permission(role: &str, permission: &str) -> bool {
    match Role::from_str_id(role) {
        Some(Role::SuperAdmin) => true,
        Some(Role::Operations) => matches!(
            permission,
            "audit:view"
                | "ops:inventory"
                | "ops:bom"
                | "ops:rma"
                | "workorders:execute"
                | "finance:view"
        ),
        Some(Role::Accountant) => matches!(permission, "finance:manage" | "finance:view"),
        Some(Role::Worker) => permission == "workorders:execute",
        Some(Role::VipClient) => {
            matches!(permission, "vip:catalog" | "vip:orders" | "quotes:request")
        }
        Some(Role::Visitor) => matches!(permission, "vip:catalog" | "quotes:request"),
        None => false,
    }
}

/// Authoritative RBAC check shared between `backend-rust` and `frontend-dioxus`.
/// Guarantees non-`super_admin` users can NEVER escalate into `users:manage`, `users:view`,
/// or `roles:assign`, even if custom permission overrides exist.
pub fn user_has_permission(
    role: &str,
    custom_permissions: Option<&[String]>,
    permission: &str,
) -> bool {
    if role == "super_admin" {
        return true;
    }
    if matches!(permission, "users:manage" | "users:view" | "roles:assign") {
        return false;
    }
    if let Some(perms) = custom_permissions {
        return perms.iter().any(|p| p == permission);
    }
    role_has_permission(role, permission)
}

pub fn default_route_for_role(role: Role) -> AppRoute {
    match role {
        Role::SuperAdmin => AppRoute::Executive,
        Role::Operations | Role::Accountant => AppRoute::Ops,
        Role::Worker => AppRoute::Workbench,
        Role::VipClient | Role::Visitor => AppRoute::VipPortal,
    }
}

pub fn can_access_route(
    role: &str,
    route: AppRoute,
    custom_permissions: Option<&[String]>,
) -> bool {
    if matches!(route, AppRoute::Index | AppRoute::Login) {
        return true;
    }
    if role == "super_admin" {
        return true;
    }
    match route {
        AppRoute::Executive => {
            user_has_permission(role, custom_permissions, "analytics:executive")
                || user_has_permission(role, custom_permissions, "pricing:master")
        }
        AppRoute::Ops => {
            role == "operations"
                || role == "accountant"
                || user_has_permission(role, custom_permissions, "ops:inventory")
                || user_has_permission(role, custom_permissions, "finance:view")
        }
        AppRoute::Accounting => {
            role == "accountant" || user_has_permission(role, custom_permissions, "finance:view")
        }
        AppRoute::Pricing => user_has_permission(role, custom_permissions, "pricing:master"),
        AppRoute::Crm => {
            role == "operations" || user_has_permission(role, custom_permissions, "crm:manage")
        }
        AppRoute::Admin => role == "super_admin",
        AppRoute::Workbench => {
            role == "worker"
                || role == "operations"
                || user_has_permission(role, custom_permissions, "workorders:execute")
        }
        AppRoute::VipPortal => {
            role == "vip_client"
                || role == "visitor"
                || user_has_permission(role, custom_permissions, "vip:catalog")
        }
        AppRoute::Index | AppRoute::Login => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_admin_permissions_cannot_be_escalated() {
        let forged = vec!["users:manage".to_string(), "roles:assign".to_string()];
        assert!(!user_has_permission(
            "operations",
            Some(&forged),
            "users:manage"
        ));
        assert!(!user_has_permission(
            "worker",
            Some(&forged),
            "roles:assign"
        ));
        assert!(user_has_permission("super_admin", None, "users:manage"));
    }

    #[test]
    fn test_worker_isolation() {
        assert!(user_has_permission("worker", None, "workorders:execute"));
        assert!(!user_has_permission("worker", None, "pricing:master"));
        assert!(!user_has_permission("worker", None, "finance:view"));
        assert!(!can_access_route("worker", AppRoute::Executive, None));
        assert!(can_access_route("worker", AppRoute::Workbench, None));
    }
}
