ALTER TABLE rooms DROP CONSTRAINT IF EXISTS rooms_counts_valid;
ALTER TABLE rooms ADD CONSTRAINT rooms_counts_valid CHECK (
  player_count >= 3
  AND mafia_count >= 1
  AND player_count - mafia_count > mafia_count
  AND round_count >= 0
);
