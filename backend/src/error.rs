use axum::{
    Json, http::StatusCode, response::{IntoResponse, Response},
};
use serde_json::json;
use thiserror::Error;

#[derive(Error, Debug)]
pub enum AppError {
    #[error("Erreur de base de données : {0}")]
    Database(#[from] sqlx::Error),

    #[error("Ressource introuvable")]
    NotFound,

    #[error("Accès non autorisé")]
    Unauthorized,
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, message) = match &self {
            AppError::Database(err) => {
                tracing::error!("Erreur SQLx : {:?}", err);
                (StatusCode::INTERNAL_SERVER_ERROR, "Erreur interne du serveur")
            }
            AppError::NotFound => (StatusCode::NOT_FOUND, "Ressource introuvable"),
            AppError::Unauthorized => (StatusCode::UNAUTHORIZED, "Accès non autorisé")
        };

        (status, Json(json!({ "error": message}))).into_response()
    }
}