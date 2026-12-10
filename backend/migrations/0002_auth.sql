ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT '',
ADD COLUMN IF NOT EXISTS pass_secret TEXT NOT NULL DEFAULT '';

INSERT INTO foyer_status (id, is_open, staff_note)
VALUES (1, FALSE, 'Fermé - OUverture à 12h00')
ON CONFLICT (id) DO NOTHING;