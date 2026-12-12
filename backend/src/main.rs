mod auth;
mod error;
mod models;
mod routes;
mod state;

use std::env;

use axum::{
    http::{
        header::{AUTHORIZATION, CONTENT_TYPE},
        Method,
    },
    Router,
};
use dotenvy::dotenv;
use sqlx::postgres::PgPoolOptions;
use tower_http::cors::{Any, CorsLayer};

use crate::state::AppState;

#[tokio::main]
async fn main() {
    dotenv().ok();
    tracing_subscriber::fmt::init();

    let database_url = env::var("DATABASE_URL").expect("DATABASE_URL manquant dans .env");
    let jwt_secret = env::var("JWT_SECRET").expect("JWT_SECRET manquant dans .env");
    let port = env::var("PORT").unwrap_or_else(|_| "3000".to_string());

    let db = PgPoolOptions::new()
        .max_connections(10)
        .connect(&database_url)
        .await
        .expect("Impossible de se connecter à PostgreSQL");

    let state = AppState { db, jwt_secret };

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::DELETE, Method::OPTIONS])
        .allow_headers([AUTHORIZATION, CONTENT_TYPE]);

    let app = Router::new()
        .nest("/api/auth", routes::auth::router())
        .nest("/api/foyer", routes::foyer::router())
        .nest("/api/pass", routes::pass::router())
        .merge(routes::users::router())
        .merge(routes::consoles::router())
        .merge(routes::community::router())
        .layer(cors)
        .with_state(state);

    let addr = format!("0.0.0.0:{}", port);
    let listener = tokio::net::TcpListener::bind(&addr).await.unwrap();
    tracing::info!("Serveur Axum démarré sur http://{}", addr);
    axum::serve(listener, app).await.unwrap();
}