use std::time::{SystemTime, UNIX_EPOCH};

use axum::{extract::State, http::HeaderMap, routing::get, Json, Router};
use serde::Serialize;

use crate::{
    error::AppError,
    models::foyer::{FoyerStatus, UpdateFoyerRequest},
    state::AppState,
};

#[derive(Serialize)]
struct FoyerStatusResponse {
    #[serde(flatten)]
    status: FoyerStatus,
    server_time: u64,
}

fn current_unix_sec() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn router() -> Router<AppState> {
    Router::new().route("/status", get(get_foyer_status).patch(update_foyer_status))
}

async fn get_foyer_status(
    State(state): State<AppState>,
) -> Result<Json<FoyerStatusResponse>, AppError> {
    let status = sqlx::query_as!(
        FoyerStatus,
        r#"
        SELECT is_open, staff_note, updated_at
        FROM foyer_status
        WHERE id = 1
        "#
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(FoyerStatusResponse {
        status,
        server_time: current_unix_sec(),
    }))
}

async fn update_foyer_status(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<UpdateFoyerRequest>,
) -> Result<Json<FoyerStatusResponse>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    let updated = sqlx::query_as!(
        FoyerStatus,
        r#"
        UPDATE foyer_status
        SET is_open = $1, staff_note = $2, updated_at = NOW()
        WHERE id = 1
        RETURNING is_open, staff_note, updated_at
        "#,
        payload.is_open,
        payload.staff_note
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(FoyerStatusResponse {
        status: updated,
        server_time: current_unix_sec(),
    }))
}