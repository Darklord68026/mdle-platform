// src/models/foyer.rs

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, FromRow)]
pub struct FoyerStatus {
    pub is_open: bool,
    pub staff_note: String,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateFoyerRequest {
    pub is_open: bool,
    pub staff_note: String,
}