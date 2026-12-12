use argon2::password_hash::rand_core::{OsRng, RngCore};
use axum::{
    extract::State,
    http::HeaderMap,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    auth::{hash_password, verify_password},
    error::AppError,
    state::AppState,
};

#[derive(Debug, Serialize)]
pub struct ManagedUserItem {
    pub id: Uuid,
    pub email: String,
    pub first_name: String,
    pub last_name: String,
    pub class_name: String,
    pub role: String,
    pub is_adherent: bool,
    pub adherent_validated_at: Option<i64>,
    pub adherent_validated_by: Option<String>,
    pub created_at: i64,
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

#[derive(Debug, Deserialize)]
pub struct UpdateClassRequest {
    pub user_id: Uuid,
    pub class_name: String,
}

#[derive(Debug, Deserialize)]
pub struct UserIdRequest {
    pub user_id: Uuid,
}

#[derive(Debug, Serialize)]
pub struct TemporaryPasswordResponse {
    pub temporary_password: String,
}

#[derive(Debug, Deserialize)]
pub struct QuickCreateStudentRequest {
    pub first_name: String,
    pub last_name: String,
    pub class_name: String,
    pub email: String,
    pub is_adherent: bool,
}

#[derive(Debug, Serialize)]
pub struct QuickCreateStudentResponse {
    pub user: ManagedUserItem,
    pub temporary_password: String,
}

#[derive(Debug, Deserialize)]
pub struct ChangeOwnPasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

#[derive(Debug, Serialize)]
pub struct ActionOkResponse {
    pub ok: bool,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/users", get(list_users))
        .route("/api/users/adherent", post(toggle_adherent))
        .route("/api/users/role", post(update_role))
        .route("/api/users/class", post(update_class))
        .route("/api/users/reset-password", post(reset_user_password))
        .route("/api/users/quick-create", post(quick_create_student))
        .route("/api/users/delete", post(delete_user))
        .route("/api/users/me/password", post(change_own_password))
}

fn generate_temp_code() -> String {
    let num = 100_000 + (OsRng.next_u32() % 900_000);
    format!("MDLE-{}", num)
}

async fn list_users(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<ManagedUserItem>>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    let users = sqlx::query_as!(
        ManagedUserItem,
        r#"
        SELECT
            id,
            email,
            first_name,
            last_name,
            class_name,
            role,
            is_adherent,
            EXTRACT(EPOCH FROM adherent_validated_at)::BIGINT AS adherent_validated_at,
            adherent_validated_by,
            EXTRACT(EPOCH FROM created_at)::BIGINT AS "created_at!"
        FROM profiles
        ORDER BY last_name ASC, first_name ASC
        "#
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(users))
}

async fn toggle_adherent(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<ToggleAdherentRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let staff = state.require_staff(&headers).await?;

    let validator = sqlx::query!(
        "SELECT first_name, last_name FROM profiles WHERE id = $1",
        staff.sub
    )
    .fetch_one(&state.db)
    .await?;
    let validator_name = format!("{} {}", validator.first_name, validator.last_name);

    if payload.is_adherent {
        sqlx::query!(
            r#"
            UPDATE profiles
            SET is_adherent = TRUE,
                adherent_validated_at = NOW(),
                adherent_validated_by = $2
            WHERE id = $1
            "#,
            payload.user_id,
            validator_name
        )
        .execute(&state.db)
        .await?;
    } else {
        sqlx::query!(
            r#"
            UPDATE profiles
            SET is_adherent = FALSE,
                adherent_validated_at = NULL,
                adherent_validated_by = NULL
            WHERE id = $1
            "#,
            payload.user_id
        )
        .execute(&state.db)
        .await?;
    }

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn update_role(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<UpdateRoleRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let actor = state.require_staff(&headers).await?;

    if actor.sub == payload.user_id {
        return Err(AppError::BadRequest(
            "Vous ne pouvez pas modifier votre propre rôle".into(),
        ));
    }

    if !matches!(payload.role.as_str(), "student" | "staff" | "admin") {
        return Err(AppError::BadRequest("Rôle invalide".into()));
    }

    let actor_role = sqlx::query_scalar!("SELECT role FROM profiles WHERE id = $1", actor.sub)
        .fetch_one(&state.db)
        .await?;

    let target_role =
        sqlx::query_scalar!("SELECT role FROM profiles WHERE id = $1", payload.user_id)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(|| AppError::NotFound("Utilisateur introuvable".into()))?;

    if (payload.role == "admin" || target_role == "admin") && actor_role != "admin" {
        return Err(AppError::Forbidden(
            "Seul un administrateur peut nommer ou rétrograder un administrateur".into(),
        ));
    }

    sqlx::query!(
        "UPDATE profiles SET role = $1 WHERE id = $2",
        payload.role,
        payload.user_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn update_class(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<UpdateClassRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    let class_name = payload.class_name.trim();
    if class_name.is_empty() {
        return Err(AppError::BadRequest("La classe ne peut pas être vide".into()));
    }

    sqlx::query!(
        "UPDATE profiles SET class_name = $1 WHERE id = $2",
        class_name,
        payload.user_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn reset_user_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<UserIdRequest>,
) -> Result<Json<TemporaryPasswordResponse>, AppError> {
    let actor = state.require_staff(&headers).await?;

    let actor_role = sqlx::query_scalar!("SELECT role FROM profiles WHERE id = $1", actor.sub)
        .fetch_one(&state.db)
        .await?;

    let target_role =
        sqlx::query_scalar!("SELECT role FROM profiles WHERE id = $1", payload.user_id)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(|| AppError::NotFound("Utilisateur introuvable".into()))?;

    if target_role == "admin" && actor_role != "admin" {
        return Err(AppError::Forbidden(
            "Impossible de réinitialiser le mot de passe d'un administrateur".into(),
        ));
    }

    let temp_pwd = generate_temp_code();
    let hashed = hash_password(&temp_pwd)?;

    sqlx::query!(
        "UPDATE profiles SET password_hash = $1 WHERE id = $2",
        hashed,
        payload.user_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(TemporaryPasswordResponse {
        temporary_password: temp_pwd,
    }))
}

async fn quick_create_student(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<QuickCreateStudentRequest>,
) -> Result<Json<QuickCreateStudentResponse>, AppError> {
    let staff = state.require_staff(&headers).await?;

    let first_name = payload.first_name.trim();
    let last_name = payload.last_name.trim();
    let class_name = payload.class_name.trim();
    let email = payload.email.trim().to_lowercase();

    if first_name.is_empty() || last_name.is_empty() || class_name.is_empty() || !email.contains('@')
    {
        return Err(AppError::BadRequest(
            "Veuillez remplir le prénom, le nom, la classe et un e-mail valide".into(),
        ));
    }

    let existing = sqlx::query_scalar!(
        r#"SELECT COUNT(*) AS "count!" FROM profiles WHERE LOWER(email) = $1"#,
        email
    )
    .fetch_one(&state.db)
    .await?;

    if existing > 0 {
        return Err(AppError::BadRequest(
            "Un compte existe déjà avec cette adresse e-mail".into(),
        ));
    }

    let validator = sqlx::query!(
        "SELECT first_name, last_name FROM profiles WHERE id = $1",
        staff.sub
    )
    .fetch_one(&state.db)
    .await?;
    let validator_name = format!("{} {}", validator.first_name, validator.last_name);

    let temp_pwd = generate_temp_code();
    let hashed = hash_password(&temp_pwd)?;
    let pass_secret = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());

    let user = sqlx::query_as!(
        ManagedUserItem,
        r#"
        INSERT INTO profiles (
            email, password_hash, first_name, last_name, class_name,
            role, is_adherent, adherent_validated_at, adherent_validated_by, pass_secret
        )
        VALUES (
            $1, $2, $3, $4, $5,
            'student', $6,
            CASE WHEN $6 THEN NOW() ELSE NULL END,
            CASE WHEN $6 THEN $7 ELSE NULL END,
            $8
        )
        RETURNING
            id,
            email,
            first_name,
            last_name,
            class_name,
            role,
            is_adherent,
            EXTRACT(EPOCH FROM adherent_validated_at)::BIGINT AS adherent_validated_at,
            adherent_validated_by,
            EXTRACT(EPOCH FROM created_at)::BIGINT AS "created_at!"
        "#,
        email,
        hashed,
        first_name,
        last_name,
        class_name,
        payload.is_adherent,
        validator_name,
        pass_secret
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(QuickCreateStudentResponse {
        user,
        temporary_password: temp_pwd,
    }))
}

async fn delete_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<UserIdRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let admin = state.require_admin(&headers).await?;

    if admin.sub == payload.user_id {
        return Err(AppError::BadRequest(
            "Vous ne pouvez pas supprimer votre propre compte".into(),
        ));
    }

    sqlx::query!("DELETE FROM profiles WHERE id = $1", payload.user_id)
        .execute(&state.db)
        .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn change_own_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<ChangeOwnPasswordRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let claims = state.verify_user(&headers)?;

    if payload.new_password.trim().len() < 6 {
        return Err(AppError::BadRequest(
            "Le nouveau mot de passe doit contenir au moins 6 caractères".into(),
        ));
    }

    let current_hash = sqlx::query_scalar!(
        "SELECT password_hash FROM profiles WHERE id = $1",
        claims.sub
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::Unauthorized("Compte introuvable".into()))?;

    if !verify_password(&payload.current_password, &current_hash)? {
        return Err(AppError::BadRequest(
            "Le mot de passe actuel est incorrect".into(),
        ));
    }

    let new_hash = hash_password(payload.new_password.trim())?;
    sqlx::query!(
        "UPDATE profiles SET password_hash = $1 WHERE id = $2",
        new_hash,
        claims.sub
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}