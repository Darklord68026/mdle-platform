use std::time::{SystemTime, UNIX_EPOCH};

use argon2::{
    password_hash::{
        rand_core::{OsRng, RngCore},
        PasswordHash, PasswordHasher, PasswordVerifier, SaltString,
    },
    Argon2,
};
use axum::http::{header::AUTHORIZATION, HeaderMap};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{error::AppError, state::AppState};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Claims {
    pub sub: Uuid,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub role: String,
    pub exp: usize,
}

pub fn generate_pass_secret() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

pub fn hash_password(password: &str) -> Result<String, AppError> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|_| AppError::Internal("Erreur lors du chiffrement du mot de passe".into()))
}

pub fn verify_password(password: &str, password_hash: &str) -> Result<bool, AppError> {
    let parsed_hash = PasswordHash::new(password_hash)
        .map_err(|_| AppError::Internal("Empreinte de mot de passe invalide".into()))?;
    Ok(Argon2::default()
        .verify_password(password.as_bytes(), &parsed_hash)
        .is_ok())
}

impl AppState {
    pub fn create_jwt(&self, user_id: Uuid, email: &str, role: &str) -> Result<String, AppError> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as usize)
            .unwrap_or(0);

        let claims = Claims {
            sub: user_id,
            email: email.to_string(),
            role: role.to_string(),
            exp: now + 60 * 60 * 24 * 30,
        };

        encode(
            &Header::default(),
            &claims,
            &EncodingKey::from_secret(self.jwt_secret.as_bytes()),
        )
        .map_err(|_| AppError::Internal("Impossible de générer le jeton de session".into()))
    }

    pub fn verify_user(&self, headers: &HeaderMap) -> Result<Claims, AppError> {
        let auth_header = headers
            .get(AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| AppError::Unauthorized("Authentification requise".into()))?;

        let token = auth_header
            .strip_prefix("Bearer ")
            .ok_or_else(|| AppError::Unauthorized("Format de jeton invalide".into()))?;

        decode::<Claims>(
            token,
            &DecodingKey::from_secret(self.jwt_secret.as_bytes()),
            &Validation::default(),
        )
        .map(|data| data.claims)
        .map_err(|_| AppError::Unauthorized("Session expirée ou invalide".into()))
    }

    pub async fn require_staff(&self, headers: &HeaderMap) -> Result<Claims, AppError> {
        let claims = self.verify_user(headers)?;
        let role = sqlx::query_scalar!("SELECT role FROM profiles WHERE id = $1", claims.sub)
            .fetch_optional(&self.db)
            .await?
            .ok_or_else(|| AppError::Unauthorized("Compte introuvable".into()))?;

        if role != "staff" && role != "admin" {
            return Err(AppError::Forbidden(
                "Accès réservé aux membres du bureau MDLE".into(),
            ));
        }

        Ok(claims)
    }

    pub async fn require_admin(&self, headers: &HeaderMap) -> Result<Claims, AppError> {
        let claims = self.verify_user(headers)?;
        let role = sqlx::query_scalar!("SELECT role FROM profiles WHERE id = $1", claims.sub)
            .fetch_optional(&self.db)
            .await?
            .ok_or_else(|| AppError::Unauthorized("Compte introuvable".into()))?;

        if role != "admin" {
            return Err(AppError::Forbidden(
                "Action réservée aux administrateurs du bureau".into(),
            ));
        }

        Ok(claims)
    }
}