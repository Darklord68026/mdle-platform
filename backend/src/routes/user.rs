use axum::{
    extract::State,
    http::HeaderMap,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{error::AppError, state::AppState};

#[derive(Debug, Serialize)]
pub struct StudentSummary {
    pub id: Uuid,
    pub email: String,
    pub first_name: String,
    pub last_name: String,
    pub class_name: String,
    pub role: String,
    pub is_adherent: bool,
}

#[derive(Debug, Deserialize)]
pub struct ToggleAdherentRequest {
    pub user_id: Uuid,
    pub is_adherent: bool,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_students))
        .route("/adherent", post(toggle_adherent))
}

async fn list_students(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<StudentSummary>>, AppError> {
    let _staff = state.require_staff(&headers)?;

    let students = sqlx::query_as!(
        StudentSummary,
        r#"
        SELECT id, email, first_name, last_name, class_name, role, is_adherent
        FROM profiles
        ORDER BY last_name ASC, first_name ASC
        "#
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(students))
}

async fn toggle_adherent(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<ToggleAdherentRequest>,
) -> Result<Json<StudentSummary>, AppError> {
    let _staff = state.require_staff(&headers)?;

    let updated = sqlx::query_as!(
        StudentSummary,
        r#"
        UPDATE profiles
        SET is_adherent = $1
        WHERE id = $2
        RETURNING id, email, first_name, last_name, class_name, role, is_adherent
        "#,
        payload.is_adherent,
        payload.user_id
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(updated))
}