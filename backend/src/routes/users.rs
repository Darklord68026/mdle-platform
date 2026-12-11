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

#[derive(Debug, Deserialize)]
pub struct UpdateRoleRequest {
    pub user_id: Uuid,
    pub role: String,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/users", get(list_students))
        .route("/api/users/adherent", post(toggle_adherent))
        .route("/api/users/role", post(update_role))
}

async fn list_students(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<StudentSummary>>, AppError> {
    let _staff = state.require_staff(&headers).await?;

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
    let _staff = state.require_staff(&headers).await?;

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

async fn update_role(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<UpdateRoleRequest>,
) -> Result<Json<StudentSummary>, AppError> {
    let staff = state.require_staff(&headers).await?;

    if payload.role != "student" && payload.role != "staff" {
        return Err(AppError::BadRequest(
            "Rôle invalide (attendu : 'student' ou 'staff')".into(),
        ));
    }

    if payload.user_id == staff.sub && payload.role != "staff" {
        return Err(AppError::BadRequest(
            "Vous ne pouvez pas retirer votre propre rôle Staff".into(),
        ));
    }

    let updated = sqlx::query_as!(
        StudentSummary,
        r#"
        UPDATE profiles
        SET role = $1,
            is_adherent = CASE WHEN $1 = 'staff' THEN TRUE ELSE is_adherent END
        WHERE id = $2
        RETURNING id, email, first_name, last_name, class_name, role, is_adherent
        "#,
        payload.role,
        payload.user_id
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(updated))
}