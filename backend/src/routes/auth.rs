use axum::{
    extract::State,
    http::HeaderMap,
    routing::{get, post},
    Json, Router,
};
use uuid::Uuid;

use crate::{
    auth::{generate_pass_secret, hash_password, verify_password},
    error::AppError,
    models::users::{AuthResponse, LoginRequest, RegisterRequest, UserProfile},
    state::AppState,
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/register", post(register))
        .route("/login", post(login))
        .route("/me", get(me))
}

async fn register(
    State(state): State<AppState>,
    Json(payload): Json<RegisterRequest>,
) -> Result<Json<AuthResponse>, AppError> {
    let email = payload.email.trim().to_lowercase();
    if email.is_empty() || !email.contains('@') {
        return Err(AppError::BadRequest("Adresse email invalide".into()));
    }
    if payload.password.len() < 8 {
        return Err(AppError::BadRequest(
            "Le mot de passe doit contenir au moins 8 caractères".into(),
        ));
    }
    if payload.first_name.trim().is_empty()
        || payload.last_name.trim().is_empty()
        || payload.class_name.trim().is_empty()
    {
        return Err(AppError::BadRequest(
            "Prénom, nom et classe sont obligatoires".into(),
        ));
    }

    let password_hash = hash_password(&payload.password)?;
    let pass_secret = generate_pass_secret();

    let user = sqlx::query_as!(
        UserProfile,
        r#"
        INSERT INTO profiles (email, first_name, last_name, class_name, password_hash, pass_secret)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, email, first_name, last_name, class_name, role, is_adherent, pass_secret
        "#,
        email,
        payload.first_name.trim(),
        payload.last_name.trim(),
        payload.class_name.trim(),
        password_hash,
        pass_secret
    )
    .fetch_one(&state.db)
    .await?;

    let token = state.create_jwt(user.id, &user.email, &user.role)?;

    Ok(Json(AuthResponse { token, user }))
}

struct LoginRow {
    id: Uuid,
    email: String,
    first_name: String,
    last_name: String,
    class_name: String,
    role: String,
    is_adherent: bool,
    pass_secret: String,
    password_hash: String,
}

async fn login(
    State(state): State<AppState>,
    Json(payload): Json<LoginRequest>,
) -> Result<Json<AuthResponse>, AppError> {
    let email = payload.email.trim().to_lowercase();

    let row = sqlx::query_as!(
        LoginRow,
        r#"
        SELECT id, email, first_name, last_name, class_name, role, is_adherent, pass_secret, password_hash
        FROM profiles
        WHERE email = $1
        "#,
        email
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::Unauthorized("Email ou mot de passe incorrect".into()))?;

    if !verify_password(&payload.password, &row.password_hash)? {
        return Err(AppError::Unauthorized(
            "Email ou mot de passe incorrect".into(),
        ));
    }

    let user = UserProfile {
        id: row.id,
        email: row.email,
        first_name: row.first_name,
        last_name: row.last_name,
        class_name: row.class_name,
        role: row.role,
        is_adherent: row.is_adherent,
        pass_secret: row.pass_secret,
    };

    let token = state.create_jwt(user.id, &user.email, &user.role)?;

    Ok(Json(AuthResponse { token, user }))
}

async fn me(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<UserProfile>, AppError> {
    let claims = state.verify_user(&headers)?;

    let user = sqlx::query_as!(
        UserProfile,
        r#"
        SELECT id, email, first_name, last_name, class_name, role, is_adherent, pass_secret
        FROM profiles
        WHERE id = $1
        "#,
        claims.sub
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(user))
}