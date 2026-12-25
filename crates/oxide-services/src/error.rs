use serde::{Deserialize, Serialize};
use std::fmt;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum ServiceError {
    Unauthorized(String),
    Forbidden(String),
    NotFound(String),
    Conflict(String),
    BadRequest(String),
    RateLimited(u64),
    Internal(String),
}

impl fmt::Display for ServiceError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ServiceError::Unauthorized(m) => write!(f, "Unauthorized: {}", m),
            ServiceError::Forbidden(m) => write!(f, "Forbidden: {}", m),
            ServiceError::NotFound(m) => write!(f, "Not found: {}", m),
            ServiceError::Conflict(m) => write!(f, "Conflict: {}", m),
            ServiceError::BadRequest(m) => write!(f, "Bad request: {}", m),
            ServiceError::RateLimited(s) => write!(f, "Rate limited; retry after {}s", s),
            ServiceError::Internal(m) => write!(f, "Internal error: {}", m),
        }
    }
}

impl std::error::Error for ServiceError {}

impl ServiceError {
    pub fn status_code(&self) -> u16 {
        match self {
            ServiceError::BadRequest(_) => 400,
            ServiceError::Unauthorized(_) => 401,
            ServiceError::Forbidden(_) => 403,
            ServiceError::NotFound(_) => 404,
            ServiceError::Conflict(_) => 409,
            ServiceError::RateLimited(_) => 429,
            ServiceError::Internal(_) => 500,
        }
    }
}

pub type ServiceResult<T> = Result<T, ServiceError>;
