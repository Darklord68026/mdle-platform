CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student', -- 'student' ou 'staff'
    is_adherent BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS foyer_status (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1), -- Verouille une seule ligne
    is_open BOOLEAN NOT NULL DEFAULT FALSE,
    staff_note TEXT NOT NULL DEFAULT 'Foyer fermé',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Initialisation de l'état par défaut du foyer
INSERT INTO foyer_status (id, is_open, staff_note)
VALUES (1, FALSE, 'Fermé - Ouverture à 12h00')
ON CONFLICT (id) DO NOTHING;