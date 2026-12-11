use std::time::{SystemTime, UNIX_EPOCH};

use axum::{
    extract::State,
    http::HeaderMap,
    routing::{get, post},
    Json, Router,
};
use hmac::{Hmac, Mac};
use serde::Serialize;
use sha2::Sha256;
use uuid::Uuid;

use crate::{
    error::AppError,
    models::pass::{VerifiedStudent, VerifyPassRequest, VerifyPassResponse},
    state::AppState,
};

type HmacSha256 = Hmac<Sha256>;

#[derive(Debug, Serialize)]
pub struct AccessLogItem {
    pub id: Uuid,
    pub student_first_name: String,
    pub student_last_name: String,
    pub student_class: String,
    pub scanned_at: i64,
}

#[derive(Debug, Serialize)]
pub struct AccessLogsResponse {
    pub today_count: i64,
    pub logs: Vec<AccessLogItem>,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/verify", post(verify_pass))
        .route("/logs", get(list_access_logs))
}

async fn list_access_logs(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<AccessLogsResponse>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    let today_count = sqlx::query_scalar!(
        r#"
        SELECT COUNT(*) AS "count!"
        FROM access_logs
        WHERE scanned_at >= CURRENT_DATE
        "#
    )
    .fetch_one(&state.db)
    .await?;

    let logs = sqlx::query_as!(
        AccessLogItem,
        r#"
        SELECT
            a.id,
            p.first_name AS student_first_name,
            p.last_name AS student_last_name,
            p.class_name AS student_class,
            EXTRACT(EPOCH FROM a.scanned_at)::BIGINT AS "scanned_at!"
        FROM access_logs a
        JOIN profiles p ON p.id = a.student_id
        ORDER BY a.scanned_at DESC
        LIMIT 20
        "#
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(AccessLogsResponse { today_count, logs }))
}

async fn verify_pass(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<VerifyPassRequest>,
) -> Result<Json<VerifyPassResponse>, AppError> {
    let staff = state.require_staff(&headers).await?;

    let parts: Vec<&str> = payload.token.trim().split('.').collect();
    if parts.len() != 3 {
        return Ok(Json(VerifyPassResponse {
            valid: false,
            reason: Some("Format de QR code invalide".into()),
            student: None,
        }));
    }

    let Ok(user_id) = Uuid::parse_str(parts[0]) else {
        return Ok(Json(VerifyPassResponse {
            valid: false,
            reason: Some("Identifiant élève corrompu".into()),
            student: None,
        }));
    };

    let Ok(window) = parts[1].parse::<u64>() else {
        return Ok(Json(VerifyPassResponse {
            valid: false,
            reason: Some("Horodatage du pass invalide".into()),
            student: None,
        }));
    };

    let Ok(provided_sig) = hex::decode(parts[2]) else {
        return Ok(Json(VerifyPassResponse {
            valid: false,
            reason: Some("Signature hexadécimale invalide".into()),
            student: None,
        }));
    };

    let now_sec = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| AppError::Internal("Horloge système invalide".into()))?
        .as_secs();
    let current_window = now_sec / 30;

    if window.abs_diff(current_window) > 1 {
        return Ok(Json(VerifyPassResponse {
            valid: false,
            reason: Some("QR code expiré (validité de 30s dépassée)".into()),
            student: None,
        }));
    }

    let row = sqlx::query!(
        r#"
        SELECT id, first_name, last_name, class_name, role, is_adherent, pass_secret, last_used_window
        FROM profiles
        WHERE id = $1
        "#,
        user_id
    )
    .fetch_optional(&state.db)
    .await?;

    let Some(record) = row else {
        return Ok(Json(VerifyPassResponse {
            valid: false,
            reason: Some("Compte introuvable".into()),
            student: None,
        }));
    };

    let mut mac = HmacSha256::new_from_slice(record.pass_secret.as_bytes())
        .map_err(|_| AppError::Internal("Secret utilisateur invalide".into()))?;
    mac.update(format!("{}:{}", user_id, window).as_bytes());

    if mac.verify_slice(&provided_sig).is_err() {
        return Ok(Json(VerifyPassResponse {
            valid: false,
            reason: Some("Signature cryptographique invalide".into()),
            student: None,
        }));
    }

    let student = VerifiedStudent {
        id: record.id,
        first_name: record.first_name,
        last_name: record.last_name,
        class_name: record.class_name,
        role: record.role,
        is_adherent: record.is_adherent,
    };

    if !student.is_adherent {
        return Ok(Json(VerifyPassResponse {
            valid: false,
            reason: Some("Cotisation MDLE non validée (non adhérent)".into()),
            student: Some(student),
        }));
    }

    let window_i64 = i64::try_from(window)
        .map_err(|_| AppError::BadRequest("Fenêtre temporelle invalide".into()))?;

    if window_i64 <= record.last_used_window {
        return Ok(Json(VerifyPassResponse {
            valid: false,
            reason: Some("Ce QR code a déjà été scanné (usage unique)".into()),
            student: Some(student),
        }));
    }

    sqlx::query!(
        "UPDATE profiles SET last_used_window = $1 WHERE id = $2",
        window_i64,
        user_id
    )
    .execute(&state.db)
    .await?;

    sqlx::query!(
        "INSERT INTO access_logs (student_id, scanned_by) VALUES ($1, $2)",
        user_id,
        staff.sub
    )
    .execute(&state.db)
    .await?;

    Ok(Json(VerifyPassResponse {
        valid: true,
        reason: None,
        student: Some(student),
    }))
}