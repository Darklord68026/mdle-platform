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
pub struct AnnouncementItem {
    pub id: Uuid,
    pub title: String,
    pub body: String,
    pub tag: String,
    pub is_pinned: bool,
    pub author_name: String,
    pub created_at: i64,
}

#[derive(Debug, Deserialize)]
pub struct CreateAnnouncementRequest {
    pub title: String,
    pub body: String,
    pub tag: String,
    pub is_pinned: bool,
}

#[derive(Debug, Deserialize)]
pub struct AnnouncementIdRequest {
    pub announcement_id: Uuid,
}

#[derive(Debug, Serialize)]
pub struct PollOptionItem {
    pub id: Uuid,
    pub label: String,
    pub votes: i64,
}

#[derive(Debug, Serialize)]
pub struct PollItem {
    pub id: Uuid,
    pub question: String,
    pub is_open: bool,
    pub created_by_name: String,
    pub created_at: i64,
    pub total_votes: i64,
    pub my_option_id: Option<Uuid>,
    pub options: Vec<PollOptionItem>,
}

#[derive(Debug, Deserialize)]
pub struct CreatePollRequest {
    pub question: String,
    pub options: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct VotePollRequest {
    pub poll_id: Uuid,
    pub option_id: Uuid,
}

#[derive(Debug, Deserialize)]
pub struct PollIdRequest {
    pub poll_id: Uuid,
}

#[derive(Debug, Serialize)]
pub struct ActionOkResponse {
    pub ok: bool,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/community/announcements",
            get(list_announcements).post(create_announcement),
        )
        .route("/api/community/announcements/pin", post(toggle_pin_announcement))
        .route("/api/community/announcements/delete", post(delete_announcement))
        .route("/api/community/polls", get(list_polls).post(create_poll))
        .route("/api/community/polls/vote", post(vote_poll))
        .route("/api/community/polls/toggle", post(toggle_poll))
        .route("/api/community/polls/delete", post(delete_poll))
}

async fn list_announcements(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<AnnouncementItem>>, AppError> {
    let _claims = state.verify_user(&headers)?;

    let items = sqlx::query_as!(
        AnnouncementItem,
        r#"
        SELECT
            id,
            title,
            body,
            tag,
            is_pinned,
            author_name,
            EXTRACT(EPOCH FROM created_at)::BIGINT AS "created_at!"
        FROM announcements
        ORDER BY is_pinned DESC, created_at DESC
        LIMIT 25
        "#
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(items))
}

async fn create_announcement(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<CreateAnnouncementRequest>,
) -> Result<Json<AnnouncementItem>, AppError> {
    let staff = state.require_staff(&headers).await?;

    let title = payload.title.trim();
    let body = payload.body.trim();
    if title.is_empty() || body.is_empty() {
        return Err(AppError::BadRequest(
            "Le titre et le message sont obligatoires".into(),
        ));
    }

    let author = sqlx::query!(
        "SELECT first_name, last_name FROM profiles WHERE id = $1",
        staff.sub
    )
    .fetch_one(&state.db)
    .await?;
    let author_name = format!("{} {}", author.first_name, author.last_name);
    let tag = if payload.tag.trim().is_empty() {
        "Info"
    } else {
        payload.tag.trim()
    };

    let created = sqlx::query_as!(
        AnnouncementItem,
        r#"
        INSERT INTO announcements (title, body, tag, is_pinned, author_name)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING
            id,
            title,
            body,
            tag,
            is_pinned,
            author_name,
            EXTRACT(EPOCH FROM created_at)::BIGINT AS "created_at!"
        "#,
        title,
        body,
        tag,
        payload.is_pinned,
        author_name
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(created))
}

async fn toggle_pin_announcement(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<AnnouncementIdRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    sqlx::query!(
        "UPDATE announcements SET is_pinned = NOT is_pinned WHERE id = $1",
        payload.announcement_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn delete_announcement(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<AnnouncementIdRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    sqlx::query!(
        "DELETE FROM announcements WHERE id = $1",
        payload.announcement_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn list_polls(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<PollItem>>, AppError> {
    let claims = state.verify_user(&headers)?;

    let polls = sqlx::query!(
        r#"
        SELECT
            id,
            question,
            is_open,
            created_by_name,
            EXTRACT(EPOCH FROM created_at)::BIGINT AS "created_at!"
        FROM polls
        ORDER BY is_open DESC, created_at DESC
        LIMIT 15
        "#
    )
    .fetch_all(&state.db)
    .await?;

    let option_rows = sqlx::query!(
        r#"
        SELECT
            o.id,
            o.poll_id,
            o.label,
            COUNT(v.user_id)::BIGINT AS "votes!"
        FROM poll_options o
        LEFT JOIN poll_votes v ON v.option_id = o.id
        GROUP BY o.id, o.poll_id, o.label, o.position
        ORDER BY o.position ASC
        "#
    )
    .fetch_all(&state.db)
    .await?;

    let my_votes = sqlx::query!(
        "SELECT poll_id, option_id FROM poll_votes WHERE user_id = $1",
        claims.sub
    )
    .fetch_all(&state.db)
    .await?;

    let mut result = Vec::with_capacity(polls.len());
    for poll in polls {
        let mut options = Vec::new();
        let mut total_votes: i64 = 0;
        for opt in &option_rows {
            if opt.poll_id == poll.id {
                total_votes += opt.votes;
                options.push(PollOptionItem {
                    id: opt.id,
                    label: opt.label.clone(),
                    votes: opt.votes,
                });
            }
        }
        let my_option_id = my_votes
            .iter()
            .find(|v| v.poll_id == poll.id)
            .map(|v| v.option_id);

        result.push(PollItem {
            id: poll.id,
            question: poll.question,
            is_open: poll.is_open,
            created_by_name: poll.created_by_name,
            created_at: poll.created_at,
            total_votes,
            my_option_id,
            options,
        });
    }

    Ok(Json(result))
}

async fn create_poll(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<CreatePollRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let staff = state.require_staff(&headers).await?;

    let question = payload.question.trim();
    let clean_options: Vec<String> = payload
        .options
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    if question.is_empty() || clean_options.len() < 2 || clean_options.len() > 6 {
        return Err(AppError::BadRequest(
            "Un sondage doit avoir une question et entre 2 et 6 choix".into(),
        ));
    }

    let author = sqlx::query!(
        "SELECT first_name, last_name FROM profiles WHERE id = $1",
        staff.sub
    )
    .fetch_one(&state.db)
    .await?;
    let author_name = format!("{} {}", author.first_name, author.last_name);

    let mut tx = state.db.begin().await?;

    let poll_id = sqlx::query_scalar!(
        r#"
        INSERT INTO polls (question, created_by_name)
        VALUES ($1, $2)
        RETURNING id
        "#,
        question,
        author_name
    )
    .fetch_one(&mut *tx)
    .await?;

    for (idx, label) in clean_options.iter().enumerate() {
        sqlx::query!(
            "INSERT INTO poll_options (poll_id, label, position) VALUES ($1, $2, $3)",
            poll_id,
            label,
            idx as i32
        )
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn vote_poll(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<VotePollRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let claims = state.verify_user(&headers)?;

    let profile = sqlx::query!(
        "SELECT is_adherent, role FROM profiles WHERE id = $1",
        claims.sub
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::Unauthorized("Compte introuvable".into()))?;

    if !profile.is_adherent && profile.role != "staff" && profile.role != "admin" {
        return Err(AppError::Forbidden(
            "Cotisation MDLE à jour requise pour participer aux sondages".into(),
        ));
    }

    let is_open = sqlx::query_scalar!("SELECT is_open FROM polls WHERE id = $1", payload.poll_id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Sondage introuvable".into()))?;

    if !is_open {
        return Err(AppError::BadRequest("Ce sondage est clôturé".into()));
    }

    let valid_option = sqlx::query_scalar!(
        r#"
        SELECT COUNT(*) AS "count!"
        FROM poll_options
        WHERE id = $1 AND poll_id = $2
        "#,
        payload.option_id,
        payload.poll_id
    )
    .fetch_one(&state.db)
    .await?;

    if valid_option == 0 {
        return Err(AppError::BadRequest("Choix invalide pour ce sondage".into()));
    }

    sqlx::query!(
        r#"
        INSERT INTO poll_votes (poll_id, user_id, option_id)
        VALUES ($1, $2, $3)
        ON CONFLICT (poll_id, user_id)
        DO UPDATE SET option_id = EXCLUDED.option_id, created_at = NOW()
        "#,
        payload.poll_id,
        claims.sub,
        payload.option_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn toggle_poll(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<PollIdRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    sqlx::query!(
        "UPDATE polls SET is_open = NOT is_open WHERE id = $1",
        payload.poll_id
    )
    .execute(&state.db)
    .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}

async fn delete_poll(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<PollIdRequest>,
) -> Result<Json<ActionOkResponse>, AppError> {
    let _staff = state.require_staff(&headers).await?;

    sqlx::query!("DELETE FROM polls WHERE id = $1", payload.poll_id)
        .execute(&state.db)
        .await?;

    Ok(Json(ActionOkResponse { ok: true }))
}