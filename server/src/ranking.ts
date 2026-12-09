export type TallyRow = {
  playerId: string;
  displayName: string;
  votes: number;
};

export function rankTally(scored: TallyRow[]): TallyRow[] {
  return [...scored].sort((a, b) => b.votes - a.votes || a.displayName.localeCompare(b.displayName));
}

export function leadingGroup(tally: TallyRow[]): TallyRow[] {
  const max = Math.max(0, ...tally.map((row) => row.votes));
  if (max < 1) return [];
  return tally.filter((row) => row.votes === max);
}

export function settingsValid(playerCount: number, mafiaCount: number, roundCount: number): boolean {
  return (
    Number.isInteger(playerCount) &&
    Number.isInteger(mafiaCount) &&
    Number.isInteger(roundCount) &&
    playerCount >= 3 &&
    playerCount <= 24 &&
    mafiaCount >= 1 &&
    playerCount - mafiaCount > mafiaCount &&
    roundCount >= 0 &&
    roundCount <= 10
  );
}

export function smallGameWarning(playerCount: number): boolean {
  return playerCount <= 5;
}
