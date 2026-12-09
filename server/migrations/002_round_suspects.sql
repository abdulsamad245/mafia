CREATE TABLE IF NOT EXISTS round_suspects (
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  round INT NOT NULL,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  sort_order INT NOT NULL,
  PRIMARY KEY (room_id, round, player_id)
);

CREATE INDEX IF NOT EXISTS idx_round_suspects_room_round ON round_suspects (room_id, round);
