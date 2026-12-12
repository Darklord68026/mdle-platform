use std::time::{SystemTime, UNIX_EPOCH};

use axum::{
    extract::{Query, State},
    http::HeaderMap,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{error::AppError, state::AppState};

const SLOT_DURATION_SEC: i64 = 20 * 60; // 20 minutes
const NO_SHOW_GRACE_SEC: i64 = 5 * 60;  // 5 minutes de retard max
const ANTI_SQUAT_SEC: i64 = 48 * 3600;  // 48 heures entre deux parties

#[derive(Debug, Serialize)]
pub struct ConsoleItem {
    pub id: Uuid,
    pub name: String,
    pub games_info: String,
    pub is_active: bool,
    pub price_per_player_cents: i32,
    pub terms_text: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateConsoleRequest {
    pub console_id: Uuid,
    pub name: String,
    pub games_info: String,
    pub price_per_player_cents: i32,
    pub terms_text: String,
}

#[derive(Debug, Deserialize)]
pub struct ToggleConsoleRequest {
    pub console_id: Uuid,
    pub is_active: bool,
}

#[derive(Debug, Serialize)]
pub struct OpeningWindowItem {
    pub id: Uuid,
    pub day_of_week: i32,
    pub start_minute: i32,
    pub end_minute: i32,
    pub label: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateOpeningWindowRequest {
    pub day_of_week: i32,
    pub start_minute: i32,
    pub end_minute: i32,
    pub label: String,
}

#[derive(Debug, Deserialize)]
pub struct DeleteOpeningWindowRequest {
    pub window_id: Uuid,
}

#[derive(Debug, Serialize)]
pub struct PlayerOption {
    pub id: Uuid,
    pub first_name: String,
    pub last_name: String,
    pub class_name: String,
    pub is_adherent: bool,
}

#[derive(Debug, Deserialize)]
pub struct BookingsQuery {
    pub from: i64,
    pub to: i64,
}

#[derive(Debug, Serialize)]
pub struct BookingItem {
    pub id: Uuid,
    pub console_id: Uuid,
    pub console_name: String,
    pub user_id: Uuid,
    pub user_first_name: String,
    pub user_last_name: String,
    pub user_class: String,
    pub player_count: i32,
    pub co_player_ids: Vec<Uuid>,
    pub co_players: String,
    pub price_cents: i32,
    pub is_paid: bool,
    pub start_at: i64,
    pub end_at: i64,
    pub checked_in: bool,
}

#[derive(Debug, Deserialize)]
pub struct CreateBookingRequest {
    pub console_id: Uuid,
    pub start_at: i64,
    pub end_at: i64,
    pub co_player_ids: Vec<Uuid>,
    pub guest_names: String,
    pub accepted_terms: bool,
}

#[derive(Debug, Deserialize)]
pub struct BookingActionRequest {
    pub booking_id: Uuid,
}

#[derive(Debug, Serialize)]
pub struct CashboxSummary {
    pub today_paid_cents: i64,
    pub today_pending_cents: i64,
    pub today_paid_sessions: i64,
    pub month_paid_cents: i64,
}

#[derive(Debug, Serialize)]
pub struct ActionOkResponse {
    pub ok: bool,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/consoles", get(list_consoles))
        .route("/api/consoles/update", post(update_console))
        .route("/api/consoles/toggle", post(toggle_console))
        .route("/api/consoles/windows", get(list_windows).post(create_window))
        .route("/api/consoles/windows/delete", post(delete_window))
        .route("/api/consoles/players", get(list_players))
        .route("/api/consoles/cashbox", get(get_cashbox))
        .route("/api/consoles/bookings", get(list_bookings).post(create_booking))
        .route("/api/consoles/bookings/cancel", post(cancel_booking))
        .route("/api/consoles/bookings/checkin", post(toggle_checkin))
        .route("/api/consoles/bookings/pay", post(toggle_paid))
}

async fn release_expired_no_shows(db: &sqlx::PgPool) -> Result<(), AppError> {
    sqlx::query!(
        r#"
        DELETE FROM console_bookings
        WHERE checked_in = FALSE
          AND is_paid = FALSE
          AND start_at + INTERVAL '5 minutes' < NOW()
        "#
    )
    .execute(db)
    .await?;
    Ok(())
}

async fn check_player_eligibility(
    db: &sqlx::PgPool,
    player_id: Uuid,
    player_label: &str,
    target_start_at: i64,
) -> Result<(), AppError> {
    let active_count = sqlx::query_scalar!(
        r#"
        SELECT COUNT(*) AS "count!"
        FROM console_bookings
        WHERE (user_id = $1 OR $1 = ANY(co_player_ids))
          AND end_at > NOW()
        "#,
        player_id
    )
    .fetch_one(db)
    .await?;

    if active_count >= 1 {
        return Err(AppError::BadRequest(format!(
            "{} a déjà une réservation console à venir",
            player_label
        )));
    }

    let recent_booking = sqlx::query!(
        r#"
        SELECT EXTRACT(EPOCH FROM end_at)::BIGINT AS "end_at!"
        FROM console_bookings
        WHERE (user_id = $1 OR $1 = ANY(co_player_ids))
          AND ABS(EXTRACT(EPOCH FROM start_at)::BIGINT - $2) < $3
        ORDER BY start_at DESC
        LIMIT 1
        "#,
        player_id,
        target_start_at,
        ANTI_SQUAT_SEC
    )
    .fetch_optional(db)
    .await?;

    if let Some(prev) = recent_booking {
        let unlock_sec = prev.end_at + ANTI_SQUAT_SEC;
        let remaining_hours = ((unlock_sec - target_start_at).max(3600) + 3599) / 3600;
        return Err(AppError::BadRequest(format!(
            "Délai anti-squat (48h) : {} doit attendre encore environ {}h avant de rejouer",
            player_label, remaining_hours
        )));
    }

    Ok(())
}

async fn list_consoles(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<ConsoleItem>>, AppError> {
    let _claims = state.verify_user(&headers)?;

    let consoles = sqlx::query_as!(
        ConsoleItem,
        r#"
        SELECT id, name, games_info, is_active, price_per_player_cents, terms_text
        FROM consoles
        ORDER BY created_at ASC, name ASC
        "#
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(consoles))
}

async fn update_console(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<UpdateConsoleRequest>,
) -> Result<Json<ConsoleItem>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("Le nom de la console est requis".into()));
    }
    if payload.price_per_player_cents < 0 {
        return Err(AppError::BadRequest("Le tarif ne peut pas être négatif".into()));
    }

    let updated = sqlx::query_as!(
        ConsoleItem,
        r#"
        UPDATE consoles
        SET name = $1,
            games_info = $2,
            price_per_player_cents = $3,
            terms_text = $4
        WHERE id = $5
        RETURNING id, name, games_info, is_active, price_per_player_cents, terms_text
        "#,
        name,
        payload.games_info.trim(),
        payload.price_per_player_cents,
        payload.terms_text.trim(),
        payload.console_id
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(updated))
}

async fn toggle_console(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<ToggleConsoleRequest>,
) -> Result<Json<ConsoleItem>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    let updated = sqlx::query_as!(
        ConsoleItem,
        r#"
        UPDATE consoles
        SET is_active = $1
        WHERE id = $2
        RETURNING id, name, games_info, is_active, price_per_player_cents, terms_text
        "#,
        payload.is_active,
        payload.console_id
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(updated))
}

async fn list_windows(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<OpeningWindowItem>>, AppError> {
    let _claims = state.verify_user(&headers)?;

    let windows = sqlx::query_as!(
        OpeningWindowItem,
        r#"
        SELECT id, day_of_week, start_minute, end_minute, label
        FROM console_opening_windows
        ORDER BY day_of_week ASC, start_minute ASC
        "#
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(windows))
}

async fn create_window(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<CreateOpeningWindowRequest>,
) -> Result<Json<OpeningWindowItem>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    if !(0..=6).contains(&payload.day_of_week) {
        return Err(AppError::BadRequest("Jour de la semaine invalide".into()));
    }
    if payload.end_minute - payload.start_minute < 20 {
        return Err(AppError::BadRequest(
            "La plage doit durer au moins 20 minutes".into(),
        ));
    }

    let overlap = sqlx::query_scalar!(
        r#"
        SELECT COUNT(*) AS "count!"
        FROM console_opening_windows
        WHERE day_of_week = $1
          AND start_minute < $2
          AND end_minute > $3
        "#,
        payload.day_of_week,
        payload.end_minute,
        payload.start_minute
    )
    .fetch_one(&state.db)
    .await?;

    if overlap > 0 {
        return Err(AppError::BadRequest(
            "Cette plage chevauche un créneau d'ouverture déjà existant ce jour-là".into(),
        ));
    }

    let created = sqlx::query_as!(
        OpeningWindowItem,
        r#"
        INSERT INTO console_opening_windows (day_of_week, start_minute, end_minute, label)
        VALUES ($1, $2, $3, $4)
        RETURNING id, day_of_week, start_minute, end_minute, label
        "#,
        payload.day_of_week,
        payload.start_minute,
        payload.end_minute,
        payload.label.trim()
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(created))
}

async fn delete_window(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<DeleteOpeningWindowRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    sqlx::query!(
        "DELETE FROM console_opening_windows WHERE id = $1",
        payload.window_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn list_players(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<PlayerOption>>, AppError> {
    let claims = state.verify_user(&headers)?;

    let players = sqlx::query_as!(
        PlayerOption,
        r#"
        SELECT id, first_name, last_name, class_name, is_adherent
        FROM profiles
        WHERE id <> $1
        ORDER BY last_name ASC, first_name ASC
        "#,
        claims.sub
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(players))
}

async fn get_cashbox(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<CashboxSummary>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    release_expired_no_shows(&state.db).await?;

    let today_paid_cents = sqlx::query_scalar!(
        r#"
        SELECT COALESCE(SUM(price_cents), 0)::BIGINT AS "total!"
        FROM console_bookings
        WHERE is_paid = TRUE
          AND (start_at AT TIME ZONE 'Europe/Paris')::DATE = (NOW() AT TIME ZONE 'Europe/Paris')::DATE
        "#
    )
    .fetch_one(&state.db)
    .await?;

    let today_pending_cents = sqlx::query_scalar!(
        r#"
        SELECT COALESCE(SUM(price_cents), 0)::BIGINT AS "total!"
        FROM console_bookings
        WHERE is_paid = FALSE
          AND (start_at AT TIME ZONE 'Europe/Paris')::DATE = (NOW() AT TIME ZONE 'Europe/Paris')::DATE
        "#
    )
    .fetch_one(&state.db)
    .await?;

    let today_paid_sessions = sqlx::query_scalar!(
        r#"
        SELECT COUNT(*) AS "count!"
        FROM console_bookings
        WHERE is_paid = TRUE
          AND (start_at AT TIME ZONE 'Europe/Paris')::DATE = (NOW() AT TIME ZONE 'Europe/Paris')::DATE
        "#
    )
    .fetch_one(&state.db)
    .await?;

    let month_paid_cents = sqlx::query_scalar!(
        r#"
        SELECT COALESCE(SUM(price_cents), 0)::BIGINT AS "total!"
        FROM console_bookings
        WHERE is_paid = TRUE
          AND DATE_TRUNC('month', start_at AT TIME ZONE 'Europe/Paris')
            = DATE_TRUNC('month', NOW() AT TIME ZONE 'Europe/Paris')
        "#
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(CashboxSummary {
        today_paid_cents,
        today_pending_cents,
        today_paid_sessions,
        month_paid_cents,
    }))
}

async fn list_bookings(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<BookingsQuery>,
) -> Result<Json<Vec<BookingItem>>, AppError> {
    let _claims = state.verify_user(&headers)?;

    release_expired_no_shows(&state.db).await?;

    let bookings = sqlx::query_as!(
        BookingItem,
        r#"
        SELECT
            b.id,
            b.console_id,
            c.name AS console_name,
            b.user_id,
            p.first_name AS user_first_name,
            p.last_name AS user_last_name,
            p.class_name AS user_class,
            b.player_count,
            b.co_player_ids,
            b.co_players,
            b.price_cents,
            b.is_paid,
            EXTRACT(EPOCH FROM b.start_at)::BIGINT AS "start_at!",
            EXTRACT(EPOCH FROM b.end_at)::BIGINT AS "end_at!",
            b.checked_in
        FROM console_bookings b
        JOIN consoles c ON c.id = b.console_id
        JOIN profiles p ON p.id = b.user_id
        WHERE b.end_at > to_timestamp($1::double precision)
          AND b.start_at < to_timestamp($2::double precision)
        ORDER BY b.start_at ASC
        "#,
        query.from as f64,
        query.to as f64
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(bookings))
}

async fn create_booking(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<CreateBookingRequest>,
) -> Result<Json<BookingItem>, AppError> {
    let claims = state.verify_user(&headers)?;

    release_expired_no_shows(&state.db).await?;

    if !payload.accepted_terms {
        return Err(AppError::BadRequest(
            "Vous devez accepter les conditions d'utilisation pour réserver".into(),
        ));
    }

    let profile = sqlx::query!(
        "SELECT first_name, last_name, class_name, role, is_adherent FROM profiles WHERE id = $1",
        claims.sub
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::Unauthorized("Compte introuvable".into()))?;

    if !profile.is_adherent && profile.role != "staff" {
        return Err(AppError::Forbidden(
            "Cotisation MDLE requise pour réserver un créneau de console".into(),
        ));
    }

    if payload.end_at - payload.start_at != SLOT_DURATION_SEC {
        return Err(AppError::BadRequest(
            "Les créneaux durent exactement 20 minutes".into(),
        ));
    }

    let now_sec = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    if now_sec > payload.start_at + NO_SHOW_GRACE_SEC {
        return Err(AppError::BadRequest(
            "Ce créneau est déjà passé ou les 5 minutes de retard sont dépassées".into(),
        ));
    }

    let in_opening_window = sqlx::query_scalar!(
        r#"
        SELECT COUNT(*) AS "count!"
        FROM console_opening_windows
        WHERE day_of_week = EXTRACT(DOW FROM (to_timestamp($1::double precision) AT TIME ZONE 'Europe/Paris'))::INT
          AND start_minute <= (
              EXTRACT(HOUR FROM (to_timestamp($1::double precision) AT TIME ZONE 'Europe/Paris'))::INT * 60 +
              EXTRACT(MINUTE FROM (to_timestamp($1::double precision) AT TIME ZONE 'Europe/Paris'))::INT
          )
          AND end_minute >= (
              EXTRACT(HOUR FROM (to_timestamp($2::double precision) AT TIME ZONE 'Europe/Paris'))::INT * 60 +
              EXTRACT(MINUTE FROM (to_timestamp($2::double precision) AT TIME ZONE 'Europe/Paris'))::INT
          )
        "#,
        payload.start_at as f64,
        payload.end_at as f64
    )
    .fetch_one(&state.db)
    .await?;

    if in_opening_window == 0 {
        return Err(AppError::BadRequest(
            "Le foyer n'ouvre pas la console sur ce créneau horaire".into(),
        ));
    }

    // Dédupliquer et valider les co-joueurs inscrits
    let mut unique_co_ids: Vec<Uuid> = Vec::new();
    for id in payload.co_player_ids {
        if id != claims.sub && !unique_co_ids.contains(&id) {
            unique_co_ids.push(id);
        }
    }

    let guest_items: Vec<String> = payload
        .guest_names
        .split(',')
        .map(|s| s.trim().chars().take(40).collect::<String>())
        .filter(|s| !s.is_empty())
        .collect();

    let total_players = 1 + (unique_co_ids.len() as i32) + (guest_items.len() as i32);
    if total_players > 4 {
        return Err(AppError::BadRequest(
            "Maximum 4 joueurs par partie (vous + 3 camarades)".into(),
        ));
    }

    // Vérifier l'éligibilité anti-squat (48h) du réservant
    if profile.role != "staff" {
        check_player_eligibility(&state.db, claims.sub, "Vous", payload.start_at).await?;
    }

    // Vérifier chaque co-joueur inscrit (existence + règle anti-squat 48h)
    let mut co_labels: Vec<String> = Vec::new();
    for co_id in &unique_co_ids {
        let co_profile = sqlx::query!(
            "SELECT first_name, last_name, class_name, role FROM profiles WHERE id = $1",
            co_id
        )
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::BadRequest("Un des co-joueurs sélectionnés est introuvable".into()))?;

        let label = format!("{} {} ({})", co_profile.first_name, co_profile.last_name, co_profile.class_name);
        if co_profile.role != "staff" {
            check_player_eligibility(&state.db, *co_id, &label, payload.start_at).await?;
        }
        co_labels.push(label);
    }

    co_labels.extend(guest_items);
    let co_players_text: String = co_labels.join(", ").chars().take(200).collect();

    let mut tx = state.db.begin().await?;

    let console = sqlx::query!(
        "SELECT name, is_active, price_per_player_cents FROM consoles WHERE id = $1 FOR UPDATE",
        payload.console_id
    )
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound("Console introuvable".into()))?;

    if !console.is_active {
        return Err(AppError::BadRequest(
            "La console est actuellement hors service".into(),
        ));
    }

    let conflict_count = sqlx::query_scalar!(
        r#"
        SELECT COUNT(*) AS "count!"
        FROM console_bookings
        WHERE console_id = $1
          AND start_at < to_timestamp($2::double precision)
          AND end_at > to_timestamp($3::double precision)
        "#,
        payload.console_id,
        payload.end_at as f64,
        payload.start_at as f64
    )
    .fetch_one(&mut *tx)
    .await?;

    if conflict_count > 0 {
        return Err(AppError::BadRequest(
            "Ce créneau vient déjà d'être réservé".into(),
        ));
    }

    let total_price_cents = console.price_per_player_cents * total_players;

    let booking_id = sqlx::query_scalar!(
        r#"
        INSERT INTO console_bookings (
            console_id, user_id, player_count, co_player_ids, co_players, price_cents, accepted_terms, start_at, end_at
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7,
            to_timestamp($8::double precision),
            to_timestamp($9::double precision)
        )
        RETURNING id
        "#,
        payload.console_id,
        claims.sub,
        total_players,
        &unique_co_ids,
        co_players_text,
        total_price_cents,
        payload.accepted_terms,
        payload.start_at as f64,
        payload.end_at as f64
    )
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(BookingItem {
        id: booking_id,
        console_id: payload.console_id,
        console_name: console.name,
        user_id: claims.sub,
        user_first_name: profile.first_name,
        user_last_name: profile.last_name,
        user_class: profile.class_name,
        player_count: total_players,
        co_player_ids: unique_co_ids,
        co_players: co_players_text,
        price_cents: total_price_cents,
        is_paid: false,
        start_at: payload.start_at,
        end_at: payload.end_at,
        checked_in: false,
    }))
}

async fn cancel_booking(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<BookingActionRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let claims = state.verify_user(&headers)?;

    let booking = sqlx::query!(
        "SELECT user_id FROM console_bookings WHERE id = $1",
        payload.booking_id
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound("Réservation introuvable".into()))?;

    if booking.user_id != claims.sub {
        let _staff = state.require_staff(&headers).await?;
    }

    sqlx::query!(
        "DELETE FROM console_bookings WHERE id = $1",
        payload.booking_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn toggle_checkin(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<BookingActionRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    sqlx::query!(
        "UPDATE console_bookings SET checked_in = NOT checked_in WHERE id = $1",
        payload.booking_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn toggle_paid(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<BookingActionRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    sqlx::query!(
        r#"
        UPDATE console_bookings
        SET is_paid = NOT is_paid,
            checked_in = CASE WHEN NOT is_paid THEN TRUE ELSE checked_in END
        WHERE id = $1
        "#,
        payload.booking_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}