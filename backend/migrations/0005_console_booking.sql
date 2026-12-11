CREATE TABLE IF NOT EXISTS consoles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    games_info TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS console_opening_windows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_minute INT NOT NULL CHECK (start_minute BETWEEN 0 AND 1420),
    end_minute INT NOT NULL CHECK (end_minute BETWEEN 20 AND 1440 AND end_minute > start_minute),
    label TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS console_bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    console_id UUID NOT NULL REFERENCES consoles(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    checked_in BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT valid_booking_range CHECK (end_at > start_at)
);

CREATE INDEX IF NOT EXISTS idx_console_bookings_range
    ON console_bookings(console_id, start_at, end_at);

-- Une seule console pré-configurée par défaut
INSERT INTO consoles (name, games_info)
SELECT 'Console du Foyer', 'EA Sports FC, Mario Kart 8, Rocket League'
WHERE NOT EXISTS (SELECT 1 FROM consoles);

-- Horaires d'ouverture par défaut du lundi au vendredi (modifiables dans l'interface Staff)
INSERT INTO console_opening_windows (day_of_week, start_minute, end_minute, label)
SELECT d, 600, 620, 'Récré matin'
FROM generate_series(1, 5) AS d
WHERE NOT EXISTS (SELECT 1 FROM console_opening_windows);

INSERT INTO console_opening_windows (day_of_week, start_minute, end_minute, label)
SELECT d, 720, 820, 'Pause midi'
FROM generate_series(1, 5) AS d
WHERE (SELECT COUNT(*) FROM console_opening_windows) <= 5;

INSERT INTO console_opening_windows (day_of_week, start_minute, end_minute, label)
SELECT d, 930, 950, 'Récré après-midi'
FROM unnest(ARRAY[1, 2, 4, 5]) AS d
WHERE (SELECT COUNT(*) FROM console_opening_windows) <= 10;