ALTER TABLE profiles
    ADD COLUMN IF NOT EXISTS adherent_validated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS adherent_validated_by TEXT;

CREATE TABLE IF NOT EXISTS announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    tag TEXT NOT NULL DEFAULT 'Info',
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    author_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO announcements (title, body, tag, is_pinned, author_name)
SELECT
    'Bienvenue sur le portail de la MDLE',
    'Retrouvez ici votre pass QR dynamique, les créneaux console et les sondages du foyer.',
    'Info',
    TRUE,
    'Bureau MDLE'
WHERE NOT EXISTS (SELECT 1 FROM announcements);

CREATE TABLE IF NOT EXISTS polls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question TEXT NOT NULL,
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    created_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS poll_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id UUID NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    position INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS poll_votes (
    poll_id UUID NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    option_id UUID NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (poll_id, user_id)
);