export type Phase =
  | "lobby"
  | "picking"
  | "discussion"
  | "voting"
  | "defence"
  | "round_result"
  | "ended";

export type Role = "mafia" | "civilian";
export type ActorKind = "organizer" | "player";
export type PlayerStatus = "joined" | "picked" | "caught" | "confirmed";
export type EntryMethod = "phone" | "spoken";
export type Classification = "mafia" | "civilian";
export type Winner = "civilians" | "mafia";

export type RoomRow = {
  id: string;
  code: string;
  player_count: number;
  mafia_count: number;
  round_count: number;
  phase: Phase;
  current_round: number;
  winner: Winner | null;
  organizer_token_hash: string;
  organizer_recovery_hash: string;
  created_at: Date;
  updated_at: Date;
};

export type PlayerRow = {
  id: string;
  room_id: string;
  display_name: string;
  normalized_name: string;
  token_hash: string;
  card_number: number | null;
  status: PlayerStatus;
  reclaim_code_hash: string | null;
  reclaim_expires_at: Date | null;
  created_at: Date;
};

export type CardRow = {
  id: string;
  room_id: string;
  number: number;
  role: Role;
  claimant_id: string | null;
};

export type BallotRow = {
  id: string;
  room_id: string;
  round: number;
  voter_id: string;
  entry_method: EntryMethod;
  submitted: boolean;
  created_at: Date;
  updated_at: Date;
};

export type BallotChoiceRow = {
  id: string;
  ballot_id: string;
  target_id: string;
  classification: Classification;
};

export type RevealRow = {
  id: string;
  room_id: string;
  round: number;
  player_id: string;
  role: Role;
  reveal_order: number;
  revealed_at: Date;
};

export type RoundSuspectRow = {
  room_id: string;
  round: number;
  player_id: string;
  sort_order: number;
};

export type Actor =
  | { kind: "organizer"; roomId: string }
  | { kind: "player"; roomId: string; playerId: string };

export type PublicPlayer = {
  id: string;
  displayName: string;
  status: PlayerStatus;
  hasPicked: boolean;
  hasVoted: boolean;
  cardNumber: number | null;
  publicRole: Role | null;
};

export type CardFace = { number: number; taken: boolean };

export type BallotChoiceView = {
  targetId: string;
  displayName: string;
  classification: Classification;
};

export type BallotView = {
  voterId: string;
  voterName: string;
  entryMethod: EntryMethod;
  submitted: boolean;
  accusedId: string | null;
  accusedName: string | null;
  choices: BallotChoiceView[];
};

export type VoteTallyView = {
  playerId: string;
  displayName: string;
  votes: number;
};

export type SuspectView = {
  playerId: string;
  displayName: string;
  mafiaVotes: number;
  revealed: boolean;
  revealedRole: Role | null;
};

export type RevealView = {
  round: number;
  playerId: string;
  displayName: string;
  role: Role;
  order: number;
};

export type OrganizerRosterRow = {
  playerId: string;
  displayName: string;
  cardNumber: number | null;
  role: Role | null;
  status: PlayerStatus;
};

export type GameState = {
  room: {
    code: string;
    phase: Phase;
    currentRound: number;
    roundCount: number;
    playerCount: number;
    mafiaCount: number;
    civilianCount: number;
    winner: Winner | null;
    playersJoined: number;
    smallGameWarning: boolean;
  };
  you: {
    kind: ActorKind;
    playerId?: string;
    displayName?: string;
    cardNumber?: number | null;
    role?: Role | null;
    status?: PlayerStatus;
    mafiaTeammates?: string[];
    recoveryCode?: string | null;
  };
  players: PublicPlayer[];
  cards: CardFace[];
  eligibleTargets: PublicPlayer[];
  canVote: boolean;
  yourBallot: BallotView | null;
  results: {
    noSuspects: boolean;
    tieExplanation: string | null;
    suspects: SuspectView[];
    submittedCount: number;
    eligibleVoterCount: number;
  } | null;
  reveals: RevealView[];
  organizer: {
    roster: OrganizerRosterRow[];
    ballots: BallotView[];
    tally: VoteTallyView[];
    votedIds: string[];
    notVotedIds: string[];
  } | null;
};

export type ChoiceInput = {
  targetId: string;
  classification: Classification;
};
