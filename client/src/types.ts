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

export type PublicPlayer = {
  id: string;
  displayName: string;
  status: PlayerStatus;
  hasPicked: boolean;
  hasVoted: boolean;
  cardNumber: number | null;
  publicRole: Role | null;
};

export type CardFace = {
  number: number;
  taken: boolean;
};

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

export type ApiError = {
  error: string;
  code: string;
  status: number;
};

export type Session = {
  kind: ActorKind;
  token: string;
  playerId?: string;
  recoveryCode?: string;
};
