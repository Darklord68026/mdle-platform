ALTER TABLE consoles
    ADD COLUMN IF NOT EXISTS price_per_player_cents INT NOT NULL DEFAULT 100,
    ADD COLUMN IF NOT EXISTS terms_text TEXT NOT NULL DEFAULT E'• Cotisation MDLE à jour obligatoire.\n• Présence au foyer requise dans les 5 premières minutes du créneau.\n• Règlement à effectuer au comptoir du bureau avant de lancer la partie.\n• Prendre soin des manettes et du matériel (toute dégradation engage la responsabilité des joueurs).\n• Délai de 48h entre deux réservations pour laisser tourner tout le monde.';

ALTER TABLE console_bookings
    ADD COLUMN IF NOT EXISTS player_count INT NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS co_player_ids UUID[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS co_players TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS price_cents INT NOT NULL DEFAULT 100,
    ADD COLUMN IF NOT EXISTS is_paid BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS accepted_terms BOOLEAN NOT NULL DEFAULT TRUE;