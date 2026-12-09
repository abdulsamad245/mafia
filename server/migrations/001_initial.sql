CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$ BEGIN
  CREATE TYPE room_phase AS ENUM (
    'lobby', 'picking', 'discussion', 'voting', 'defence', 'round_result', 'ended'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE player_status AS ENUM ('joined', 'picked', 'caught', 'confirmed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE card_role AS ENUM ('mafia', 'civilian');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE entry_method AS ENUM ('phone', 'spoken');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE classification AS ENUM ('mafia', 'civilian');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE winner_side AS ENUM ('civilians', 'mafia');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  player_count INT NOT NULL,
  mafia_count INT NOT NULL,
  round_count INT NOT NULL,
  phase room_phase NOT NULL DEFAULT 'lobby',
  current_round INT NOT NULL DEFAULT 0,
  winner winner_side,
  organizer_token_hash TEXT NOT NULL,
  organizer_recovery_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT rooms_counts_valid CHECK (
    player_count >= 3
    AND mafia_count >= 1
    AND player_count - mafia_count > mafia_count
    AND round_count >= 1
  )
);

CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  card_number INT,
  status player_status NOT NULL DEFAULT 'joined',
  reclaim_code_hash TEXT,
  reclaim_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT players_unique_name UNIQUE (room_id, normalized_name),
  CONSTRAINT players_unique_token UNIQUE (token_hash)
);

CREATE UNIQUE INDEX IF NOT EXISTS players_one_card
  ON players (room_id, card_number)
  WHERE card_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  number INT NOT NULL,
  role card_role NOT NULL,
  claimant_id UUID REFERENCES players(id) ON DELETE SET NULL,
  CONSTRAINT cards_unique_number UNIQUE (room_id, number)
);

CREATE UNIQUE INDEX IF NOT EXISTS cards_one_claimant
  ON cards (claimant_id)
  WHERE claimant_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS ballots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  round INT NOT NULL,
  voter_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  entry_method entry_method NOT NULL,
  submitted BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ballots_one_per_voter UNIQUE (room_id, round, voter_id)
);

CREATE TABLE IF NOT EXISTS ballot_choices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ballot_id UUID NOT NULL REFERENCES ballots(id) ON DELETE CASCADE,
  target_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  classification classification NOT NULL,
  CONSTRAINT ballot_choices_unique_target UNIQUE (ballot_id, target_id)
);

CREATE TABLE IF NOT EXISTS reveals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  round INT NOT NULL,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  role card_role NOT NULL,
  reveal_order INT NOT NULL,
  revealed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT reveals_unique_player_round UNIQUE (room_id, round, player_id)
);

CREATE INDEX IF NOT EXISTS idx_players_room ON players (room_id);
CREATE INDEX IF NOT EXISTS idx_cards_room ON cards (room_id);
CREATE INDEX IF NOT EXISTS idx_ballots_room_round ON ballots (room_id, round);
CREATE INDEX IF NOT EXISTS idx_ballot_choices_ballot ON ballot_choices (ballot_id);
CREATE INDEX IF NOT EXISTS idx_reveals_room_round ON reveals (room_id, round);
CREATE INDEX IF NOT EXISTS idx_rooms_code ON rooms (code);
