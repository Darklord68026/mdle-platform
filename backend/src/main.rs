mod state;
mod error;
mod models;
mod routes;

use std::{env, net::SocketAddr, time::Duration};
use axum::{routing::get, Json, Router};
use serde_json::json;
use sqlx::postgres::PgPoolOptions;
use tokio::net::TcpListener;
use tower_http::{
    cors::{Any, CorsLayer}, trace::TraceLayer,
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::state::AppState;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // 1. Chargement des variables
    dotenvy::dotenv().ok();
    tracing_subscriber::registry()
        .with(tracing_subscriber::EnvFilter::from_default_env())
        .with(tracing_subscriber::fmt::layer())
        .init();

    // 2. Connexion au pool PostgreSQL
    let database_url = env::var("DATABASE_URL").expect("DATABASE_URL doit être défini dans .env");
    let pool = PgPoolOptions::new()
        .max_connections(15)
        .acquire_timeout(Duration::from_secs(5))
        .connect(&database_url)
        .await?;

    // 3. Exécution automatique des migrations SQL au démarrage
    sqlx::migrate!("./migrations").run(&pool).await?;
    tracing::info!("Migrations PostgreSQL appliquées avec succès");

    let state = AppState { db: pool };

    // 4. Configuration CORS (pour autoriserle frontend Vite React en dev)
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    // 5. Assemblage du routeur principal
    let app = Router::new()
        .route("/api/health", get(|| async { Json(json!({ "status":  "ok"})) }))
        .nest("/api/foyer", routes::foyer::router())
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state);

    // 6. Démarrage du serveur HTTP
    let port: u16 = env::var("PORT")
        .unwrap_or_else(|_| "3000".to_string())
        .parse()?;
    let addr = SocketAddr::from(([0, 0, 0, 0], port));

    tracing::info!("Serveur Axum démarré sur http://{}", addr);
    let listener = TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
