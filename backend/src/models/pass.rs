use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct VerifyPassRequest {
    pub token: String,
}

#[derive(Debug, Serialize)]
pub struct VerifiedStudent {
    pub id: Uuid,
    pub first_name: String,
    pub last_name: String,
    pub class_name: String,
    pub role: String,
    pub is_adherent: bool,
}

#[derive(Debug, Serialize)]
pub struct VerifyPassResponse {
    pub valid: bool,
    pub reason: Option<String>,
    pub student: Option<VerifiedStudent>,
}