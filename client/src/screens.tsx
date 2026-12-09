import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { api } from "./api";
import {
  ActionBar,
  Avatar,
  Banner,
  ConfirmDialog,
  CopyCode,
  Disclosure,
  Icon,
  InviteCard,
  Brand,
  Credit,
  matches,
  PageTop,
  ProgressBar,
  RoleBadge,
  RoleCard,
  RolesToggle,
  RoomHeader,
  SearchField,
  SecretRoleBadge,
  Sheet,
  Stepper,
  useRoleReveal,
} from "./components";
import { clearSession, getSession, lastRoom, setSession } from "./session";
import type { GameState, PlayerStatus, PublicPlayer, Role } from "./types";
import { useGame } from "./useGame";

type Game = ReturnType<typeof useGame>;
type Confirm = { title: string; body: string; confirmLabel: string; danger?: boolean; run: () => void };

const SEARCH_THRESHOLD = 6;

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function joinNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function errorText(err: unknown) {
  return (err as { error?: string }).error ?? "Something went wrong.";
}

function ConfirmHost({ confirm, onClose }: { confirm: Confirm | null; onClose: () => void }) {
  if (!confirm) return null;
  return (
    <ConfirmDialog
      title={confirm.title}
      body={confirm.body}
      confirmLabel={confirm.confirmLabel}
      danger={confirm.danger}
      onClose={onClose}
      onConfirm={confirm.run}
    />
  );
}

function SettingsCard({
  playerCount,
  mafiaCount,
  roundCount,
  joined,
  disabled,
  onChange,
}: {
  playerCount: number;
  mafiaCount: number;
  roundCount: number;
  joined: number;
  disabled?: boolean;
  onChange: (next: { playerCount: number; mafiaCount: number; roundCount: number }) => void;
}) {
  const playerMin = Math.max(3, joined);
  const mafiaMaxFor = (players: number) => Math.max(1, Math.floor((players - 1) / 2));
  const mafiaMax = mafiaMaxFor(playerCount);
  const civilians = playerCount - mafiaCount;

  const playerHint =
    playerCount === playerMin && joined > 3
      ? `${plural(joined, "player")} already joined. Remove someone to lower this.`
      : undefined;
  const mafiaHint =
    mafiaCount === mafiaMax && playerCount < 24
      ? `Civilians must outnumber Mafia. Add players to allow more Mafia.`
      : undefined;
  const auto = roundCount === 0;
  const [savedLimit, setSavedLimit] = useState(() => (roundCount > 0 ? roundCount : 2));
  useEffect(() => {
    if (roundCount > 0) setSavedLimit(roundCount);
  }, [roundCount]);

  function setRounds(next: number) {
    onChange({ playerCount, mafiaCount, roundCount: next });
  }

  return (
    <section className="card">
      <h2 className="card-title">Game settings</h2>
      <div className="settings">
        <Stepper
          label="Players"
          description={joined > 0 ? `${joined} joined so far` : "Not counting the organizer"}
          value={playerCount}
          min={playerMin}
          max={24}
          disabled={disabled}
          hint={playerHint}
          onChange={(value) =>
            onChange({ playerCount: value, mafiaCount: Math.min(mafiaCount, mafiaMaxFor(value)), roundCount })
          }
        />
        <Stepper
          label="Mafia"
          description={`${plural(civilians, "civilian")}`}
          value={mafiaCount}
          min={1}
          max={mafiaMax}
          disabled={disabled}
          hint={mafiaHint}
          onChange={(value) => onChange({ playerCount, mafiaCount: value, roundCount })}
        />
        <div className="setting setting-stack">
          <div className="setting-text">
            <span className="setting-label">Voting rounds</span>
            <span className="setting-desc">
              {auto
                ? "No limit. Play until every Mafia is found."
                : "Mafia win if anyone is still hidden after the last round."}
            </span>
          </div>
          <div className="choice-seg" role="radiogroup" aria-label="Voting rounds">
            <button
              type="button"
              role="radio"
              aria-checked={auto}
              disabled={disabled}
              onClick={() => {
                if (!auto) setRounds(0);
              }}
            >
              Auto
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={!auto}
              disabled={disabled}
              onClick={() => {
                if (auto) setRounds(savedLimit);
              }}
            >
              Limit
            </button>
          </div>
        </div>
        {!auto && (
          <Stepper
            label="Round limit"
            description="Chances to catch the Mafia"
            value={roundCount}
            min={1}
            max={10}
            disabled={disabled}
            onChange={(value) => {
              setSavedLimit(value);
              setRounds(value);
            }}
          />
        )}
      </div>
    </section>
  );
}

function RulesDisclosure() {
  return (
    <Disclosure title="How the game works">
      <ol className="rules">
        <li>Everyone picks a numbered card. It secretly shows Mafia or Civilian.</li>
        <li>The group discusses aloud, then each player names one person they think is Mafia.</li>
        <li>
          Whoever gets the most votes is revealed and is out. They don’t vote again. If two or more tie, they can speak,
          then the organizer picks. The organizer can also reveal more than one person in the same round.
        </li>
        <li>
          <b>Civilians win</b> when every Mafia card is revealed. With a round limit, <b>Mafia win</b> if anyone is still
          hidden after the last round. Auto keeps going until every Mafia is found.
        </li>
        <li>The organizer can end the game at any time and choose who won.</li>
      </ol>
      <p className="muted small">The organizer runs the game and doesn’t get a card. There is no night phase.</p>
    </Disclosure>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const resume = lastRoom();
  const canResume = Boolean(resume && getSession(resume));

  function join(event: FormEvent) {
    event.preventDefault();
    const value = code.trim().toUpperCase();
    if (value.length < 4) {
      setError("Enter the room code shown on the organizer’s phone.");
      return;
    }
    navigate(`/join/${value}`);
  }

  return (
    <div className="app">
      <section className="intro">
        <Brand heading />
        <p className="muted">Secret cards on your phone. Talking and voting at the table.</p>
      </section>

      {canResume && resume && (
        <Link to={`/room/${resume}`} className="resume">
          <span>
            <span className="resume-label">Continue your game</span>
            <span className="resume-code">Room {resume}</span>
          </span>
          <Icon name="back" />
        </Link>
      )}

      <section className="card">
        <h2 className="card-title">Join a game</h2>
        <form className="stack" onSubmit={join} noValidate>
          <label className="field">
            <span className="field-label">Room code</span>
            <input
              className="input input-code"
              value={code}
              onChange={(event) => {
                setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8));
                setError(null);
              }}
              placeholder="ABC123"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="go"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "code-error" : undefined}
            />
          </label>
          {error && (
            <p className="field-error" id="code-error">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary btn-block btn-lg">
            Join game
          </button>
        </form>
      </section>

      <section className="card">
        <h2 className="card-title">Hosting tonight?</h2>
        <p className="muted small">The organizer sets up the room and runs each round. They don’t get a card.</p>
        <button type="button" className="btn btn-secondary btn-block" onClick={() => navigate("/create")}>
          Create a room
        </button>
      </section>
      <Credit />
    </div>
  );
}

export function CreatePage() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState({ playerCount: 8, mafiaCount: 2, roundCount: 0 });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const created = await api.createRoom(settings);
      setSession(created.code, { kind: "organizer", token: created.organizerToken, recoveryCode: created.recoveryCode });
      navigate(`/room/${created.code}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <PageTop back="/" />
      <div className="page-head">
        <h1>New game</h1>
        <p className="muted">You can still change these until card picking starts.</p>
      </div>
      <SettingsCard {...settings} joined={0} onChange={setSettings} />
      <RulesDisclosure />
      <ActionBar>
        {error && <Banner kind="err">{error}</Banner>}
        <button type="button" className="btn btn-primary btn-block btn-lg" disabled={busy} onClick={create}>
          {busy ? "Creating room…" : "Create room"}
        </button>
      </ActionBar>
    </div>
  );
}

export function JoinPage() {
  const { code = "" } = useParams();
  const roomCode = code.toUpperCase();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [room, setRoom] = useState<{ phase: string; playerCount: number; playersJoined: number } | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const session = getSession(roomCode);

  useEffect(() => {
    if (session) return;
    api
      .publicRoom(roomCode)
      .then(setRoom)
      .catch((err) => setRoomError(errorText(err)));
  }, [roomCode, session]);

  if (session) return <Navigate to={`/room/${roomCode}`} replace />;

  if (roomError) {
    return (
      <div className="app">
        <PageTop back="/" />
        <div className="page-head">
          <span className="room-chip">Room {roomCode}</span>
          <h1>Can’t find this room</h1>
          <p className="muted">Check the code on the organizer’s phone and try again.</p>
        </div>
        <Banner kind="err">{roomError}</Banner>
        <ActionBar>
          <button type="button" className="btn btn-primary btn-block btn-lg" onClick={() => navigate("/")}>
            Enter a different code
          </button>
        </ActionBar>
      </div>
    );
  }

  const closed = room !== null && (room.phase !== "lobby" || room.playersJoined >= room.playerCount);

  async function join(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Enter the name the group will see.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const joined = await api.join(roomCode, name.trim());
      setSession(roomCode, { kind: "player", token: joined.playerToken, playerId: joined.playerId });
      navigate(`/room/${roomCode}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form className="app" onSubmit={join} noValidate>
      <PageTop back="/" />
      <div className="page-head">
        <span className="room-chip">Room {roomCode}</span>
        <h1>Join the game</h1>
        {room && !closed && (
          <p className="muted">
            {room.playersJoined} of {room.playerCount} players have joined.
          </p>
        )}
      </div>
      {closed && (
        <Banner kind="warn">
          {room?.phase === "lobby" ? "This room is full." : "This game has already started."} If you were already playing,
          use “I lost access” below.
        </Banner>
      )}
      <section className="card">
        <label className="field">
          <span className="field-label">Your name</span>
          <input
            className="input"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            placeholder="e.g. Sam"
            maxLength={24}
            autoComplete="nickname"
            enterKeyHint="go"
            aria-invalid={Boolean(error)}
            aria-describedby="name-help"
          />
          <span className="field-help" id="name-help">
            Shown to everyone. Each name can only be used once in a room.
          </span>
        </label>
        {error && <p className="field-error">{error}</p>}
      </section>
      <Link to={`/recover/${roomCode}`} className="text-link">
        I was in this game but lost access
      </Link>
      <ActionBar>
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? "Joining…" : "Join game"}
        </button>
      </ActionBar>
    </form>
  );
}

export function RecoverPage() {
  const { code = "" } = useParams();
  const roomCode = code.toUpperCase();
  const navigate = useNavigate();
  const [kind, setKind] = useState<"player" | "organizer">("player");
  const [name, setName] = useState("");
  const [recover, setRecover] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if ((kind === "player" && !name.trim()) || !recover.trim()) {
      setError(kind === "player" ? "Enter your name and the code from the organizer." : "Enter your recovery code.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.reclaim(roomCode, { kind, displayName: name.trim(), code: recover.trim() });
      if (kind === "organizer" && result.organizerToken) {
        setSession(roomCode, { kind: "organizer", token: result.organizerToken });
      } else if (result.playerToken && result.playerId) {
        setSession(roomCode, { kind: "player", token: result.playerToken, playerId: result.playerId });
      }
      navigate(`/room/${roomCode}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form className="app" onSubmit={submit} noValidate>
      <PageTop back={`/join/${roomCode}`} />
      <div className="page-head">
        <span className="room-chip">Room {roomCode}</span>
        <h1>Get back in</h1>
        <p className="muted">
          {kind === "player"
            ? "Ask the organizer for a one-use code. Your card and votes are kept."
            : "Use the recovery code shown when you created the room."}
        </p>
      </div>
      <div className="seg seg-wide" role="group" aria-label="I am the">
        <button type="button" aria-pressed={kind === "player"} onClick={() => setKind("player")}>
          Player
        </button>
        <button type="button" aria-pressed={kind === "organizer"} onClick={() => setKind("organizer")}>
          Organizer
        </button>
      </div>
      <section className="card stack">
        {kind === "player" && (
          <label className="field">
            <span className="field-label">Your name in this game</span>
            <input className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={24} />
          </label>
        )}
        <label className="field">
          <span className="field-label">{kind === "player" ? "Code from the organizer" : "Recovery code"}</span>
          <input
            className="input input-code"
            value={recover}
            onChange={(event) => setRecover(event.target.value.toUpperCase())}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        {error && <p className="field-error">{error}</p>}
      </section>
      <ActionBar>
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? "Checking…" : "Get back in"}
        </button>
      </ActionBar>
    </form>
  );
}

export function RoomPage() {
  const { code = "" } = useParams();
  const roomCode = code.toUpperCase();
  const navigate = useNavigate();
  const session = getSession(roomCode);
  const game = useGame(session ? roomCode : undefined);
  const [leaving, setLeaving] = useState(false);

  if (!session) return <Navigate to={`/join/${roomCode}`} replace />;

  if (game.authLost) {
    return (
      <div className="app">
        <PageTop back="/" label="Home" />
        <section className="card status-card">
          <span className="status-icon warn">
            <Icon name="lock" size={28} />
          </span>
          <h2>This phone was signed out</h2>
          <p className="muted">{game.error || "This phone is no longer connected to the room."}</p>
        </section>
        <ActionBar>
          <button
            type="button"
            className="btn btn-primary btn-block btn-lg"
            onClick={() => {
              clearSession(roomCode);
              navigate(`/recover/${roomCode}`);
            }}
          >
            Get back in
          </button>
        </ActionBar>
      </div>
    );
  }

  if (!game.state) {
    return (
      <div className="app">
        <div className="page-top">
          <Brand />
        </div>
        <div className="loading" role="status">
          <span className="spinner" aria-hidden="true" />
          <p className="muted">Connecting to room {roomCode}…</p>
        </div>
        {game.error && <Banner kind="err">{game.error}</Banner>}
      </div>
    );
  }

  const state = game.state;
  const isOrganizer = state.you.kind === "organizer";
  const phase = state.room.phase;

  return (
    <div className="app">
      <RoomHeader state={state} onLeave={() => setLeaving(true)} />
      {leaving && (
        <ConfirmDialog
          title="Leave this room?"
          body={
            isOrganizer
              ? "The game stays open for the players. You can come back any time from “Continue your game” on the home screen, or create a new room there."
              : "You stay in the game. Come back any time from “Continue your game” on the home screen."
          }
          confirmLabel="Go to home screen"
          onClose={() => setLeaving(false)}
          onConfirm={() => navigate("/")}
        />
      )}
      {game.connection === "offline" && (
        <Banner kind="warn">You’re offline. Picks and votes need a connection.</Banner>
      )}
      {game.connection === "reconnecting" && <Banner kind="info">Reconnecting…</Banner>}
      {game.error && (
        <Banner kind="err" onDismiss={() => game.setError(null)}>
          {game.error}
        </Banner>
      )}
      <Fragment key={`${phase}-${state.room.currentRound}`}>
        {phase === "lobby" && (isOrganizer ? <OrganizerLobby state={state} game={game} /> : <PlayerLobby state={state} />)}
        {phase === "picking" && <Picking state={state} game={game} />}
        {phase === "discussion" && <Discussion state={state} game={game} />}
        {phase === "voting" &&
          (isOrganizer ? <OrganizerVoting state={state} game={game} /> : <PlayerVoting state={state} game={game} />)}
        {(phase === "defence" || phase === "round_result") && <Results state={state} game={game} />}
        {phase === "ended" && <Ended state={state} game={game} />}
      </Fragment>
    </div>
  );
}

function Intro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="intro-card">
      <h2>{title}</h2>
      <p>{children}</p>
    </section>
  );
}

function OrganizerLobby({ state, game }: { state: GameState; game: Game }) {
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [query, setQuery] = useState("");
  const { code, playersJoined: joined, playerCount: total, mafiaCount, roundCount } = state.room;
  const joinUrl = `${window.location.origin}/join/${code}`;
  const recoveryCode = getSession(code)?.recoveryCode;
  const players = state.players.filter((player) => matches(query, player.displayName));

  function start() {
    const mafia = Math.min(mafiaCount, Math.max(1, Math.floor((joined - 1) / 2)));
    const runStart = async () => {
      if (joined !== total || mafia !== mafiaCount) {
        await api.settings(code, { playerCount: joined, mafiaCount: mafia, roundCount });
      }
      return api.startPicking(code);
    };
    if (joined === total) {
      void game.run(runStart);
      return;
    }
    setConfirm({
      title: `Start with ${joined} players?`,
      body:
        mafia !== mafiaCount
          ? `Empty seats are removed and Mafia drops to ${mafia} so civilians still outnumber them. Nobody else can join after this.`
          : "Empty seats are removed and nobody else can join after this.",
      confirmLabel: "Start card picking",
      run: () => void game.run(runStart),
    });
  }

  const missing = 3 - joined;
  return (
    <>
      <InviteCard url={joinUrl} code={code} />

      <section className="card">
        <h2 className="card-title">Players</h2>
        <ProgressBar value={joined} max={total} label={`${joined} of ${total} joined`} />
        {joined >= SEARCH_THRESHOLD && (
          <SearchField value={query} onChange={setQuery} label="Find a player" placeholder="Find a player" />
        )}
        {joined === 0 ? (
          <p className="empty">Nobody has joined yet. Share the code above.</p>
        ) : (
          <ul className="list">
            {players.map((player) => (
              <li className="list-row" key={player.id}>
                <Avatar name={player.displayName} />
                <span className="list-main name">{player.displayName}</span>
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={() =>
                    setConfirm({
                      title: `Remove ${player.displayName}?`,
                      body: "They can join again before card picking starts.",
                      confirmLabel: "Remove player",
                      danger: true,
                      run: () => void game.run(() => api.removePlayer(code, player.id)),
                    })
                  }
                >
                  <Icon name="close" size={16} />
                  Remove
                </button>
              </li>
            ))}
            {players.length === 0 && <li className="empty">No players match “{query}”.</li>}
          </ul>
        )}
      </section>

      <SettingsCard
        playerCount={total}
        mafiaCount={mafiaCount}
        roundCount={roundCount}
        joined={joined}
        disabled={game.busy}
        onChange={(next) => void game.run(() => api.settings(code, next))}
      />
      <RulesDisclosure />
      {recoveryCode && (
        <Disclosure title="Your recovery code" meta="Private">
          <p className="muted small">If this phone loses the room, enter this code on the “Get back in” screen.</p>
          <CopyCode value={recoveryCode} label="recovery code" />
        </Disclosure>
      )}

      <ActionBar>
        {missing > 0 ? (
          <p className="action-status">
            {missing === 3 ? "At least 3 players need to join to start." : `${plural(missing, "more player")} needed to start.`}
          </p>
        ) : joined < total ? (
          <p className="action-status">
            {plural(total - joined, "seat")} still empty. You can wait or start now.
          </p>
        ) : null}
        <button
          type="button"
          className="btn btn-primary btn-block btn-lg"
          disabled={game.busy || missing > 0}
          onClick={start}
        >
          {joined === total || missing > 0 ? "Start card picking" : `Start with ${joined} players`}
        </button>
      </ActionBar>
      <ConfirmHost confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function PlayerLobby({ state }: { state: GameState }) {
  const { playersJoined: joined, playerCount: total } = state.room;
  return (
    <>
      <section className="card status-card">
        <span className="status-icon ok">
          <Icon name="check" size={28} />
        </span>
        <h2>
          You’re in, <span className="name">{state.you.displayName}</span>
        </h2>
        <p className="muted">Card picking starts when the organizer is ready.</p>
        <ProgressBar value={joined} max={total} label={`${joined} of ${total} players joined`} />
      </section>
      <section className="card">
        <h2 className="card-title">Who’s here</h2>
        <ul className="list">
          {state.players.map((player) => (
            <li className="list-row" key={player.id}>
              <Avatar name={player.displayName} />
              <span className="list-main name">{player.displayName}</span>
              {player.id === state.you.playerId && <span className="badge neutral">You</span>}
            </li>
          ))}
        </ul>
      </section>
      <RulesDisclosure />
    </>
  );
}

function Picking({ state, game }: { state: GameState; game: Game }) {
  const picked = state.players.filter((player) => player.hasPicked).length;
  const total = state.players.length;
  const progress = <ProgressBar value={picked} max={total} label={`${picked} of ${total} players have a card`} />;

  if (state.you.kind === "organizer") {
    return (
      <>
        <Intro title="Players are picking cards">Each player taps a number on their own phone. Discussion starts when everyone has one.</Intro>
        <section className="card">{progress}</section>
        <GroupCard state={state} title="Players" picking />
        <OrganizerTools state={state} game={game} />
        <ActionBar>
          <p className="action-status">Discussion opens automatically when everyone has picked.</p>
        </ActionBar>
      </>
    );
  }

  if (!state.you.cardNumber) {
    return (
      <>
        <section className="card">
          <h2 className="card-title">Pick a card</h2>
          <p className="muted small">Roles were shuffled before anyone picked. Any free number is a fair choice.</p>
          <div className="card-grid">
            {state.cards.map((card) => (
              <button
                type="button"
                key={card.number}
                className={`card-tile${card.taken ? " taken" : ""}`}
                aria-label={card.taken ? `Card ${card.number}, taken` : `Pick card ${card.number}`}
                disabled={card.taken || game.busy}
                onClick={() => void game.run(() => api.claimCard(state.room.code, card.number))}
              >
                <span className="card-tile-num">{card.number}</span>
                {card.taken && <span className="card-tile-tag">Taken</span>}
              </button>
            ))}
          </div>
        </section>
        <section className="card">{progress}</section>
      </>
    );
  }

  return (
    <>
      <RoleCard role={state.you.role} cardNumber={state.you.cardNumber} teammates={state.you.mafiaTeammates} />
      <section className="card">
        {progress}
        <p className="muted small">Discussion starts when everyone has a card.</p>
      </section>
    </>
  );
}

/** Roles this viewer may privately see: everything for the organizer, the team for a Mafia player. */
function secretRoles(state: GameState): Map<string, Role> {
  const roles = new Map<string, Role>();
  if (state.you.kind === "organizer") {
    state.organizer?.roster.forEach((row) => {
      if (row.role) roles.set(row.playerId, row.role);
    });
  } else if (state.you.role === "mafia") {
    const team = new Set(state.you.mafiaTeammates ?? []);
    state.players.forEach((player) => {
      if (player.id === state.you.playerId || team.has(player.displayName)) roles.set(player.id, "mafia");
    });
  }
  state.players.forEach((player) => {
    if (player.publicRole) roles.delete(player.id);
  });
  return roles;
}

function statusBadge(player: PublicPlayer, secret: Role | undefined, picking?: boolean) {
  if (player.publicRole === "mafia" || player.status === "caught") return <span className="badge mafia">Caught Mafia</span>;
  if (player.publicRole === "civilian" || player.status === "confirmed") return <span className="badge civilian">Civilian</span>;
  if (secret) return <SecretRoleBadge role={secret} />;
  if (picking) return <span className={`badge ${player.hasPicked ? "ok" : "neutral"}`}>{player.hasPicked ? "Has a card" : "Picking…"}</span>;
  return null;
}

function GroupCard({ state, title = "The group", picking }: { state: GameState; title?: string; picking?: boolean }) {
  const [showRoles, toggleRoles] = useRoleReveal();
  const secrets = secretRoles(state);
  const hidden = state.players.filter((player) => !player.publicRole).length;
  return (
    <section className="card">
      <div className="card-head">
        <div className="card-head-text">
          <h2 className="card-title">{title}</h2>
          {!picking && <span className="muted small">{hidden} still hidden</span>}
        </div>
        {secrets.size > 0 && <RolesToggle show={showRoles} onToggle={toggleRoles} />}
      </div>
      <ul className="list">
        {state.players.map((player) => (
          <li className="list-row" key={player.id}>
            <Avatar name={player.displayName} />
            <span className="list-main">
              <span className="name">
                {player.displayName}
                {player.id === state.you.playerId && <span className="you"> (you)</span>}
              </span>
            </span>
            {statusBadge(player, showRoles ? secrets.get(player.id) : undefined, picking)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RevealHistory({ state, beforeRound }: { state: GameState; beforeRound?: number }) {
  const rows = state.reveals.filter((row) => beforeRound === undefined || row.round < beforeRound);
  if (rows.length === 0) return null;
  return (
    <Disclosure title="Revealed cards" meta={plural(rows.length, "card")}>
      <ul className="list">
        {rows.map((row) => (
          <li className="list-row" key={`${row.round}-${row.playerId}`}>
            <span className="list-main">
              <span className="name">{row.displayName}</span>
              <span className="list-sub">Round {row.round}</span>
            </span>
            <RoleBadge role={row.role} />
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

function Discussion({ state, game }: { state: GameState; game: Game }) {
  const isOrganizer = state.you.kind === "organizer";
  return (
    <>
      <Intro title={`Round ${state.room.currentRound}: talk it out`}>
        {isOrganizer
          ? "Let the group discuss who might be Mafia. Open voting when they’re ready."
          : "Discuss who might be Mafia. Voting opens on your phone when the organizer is ready."}
      </Intro>
      {!isOrganizer && (
        <RoleCard role={state.you.role} cardNumber={state.you.cardNumber} teammates={state.you.mafiaTeammates} />
      )}
      <GroupCard state={state} />
      <RevealHistory state={state} />
      {isOrganizer && (
        <>
          <OrganizerTools state={state} game={game} />
          <ActionBar>
            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              disabled={game.busy}
              onClick={() => void game.run(() => api.openVoting(state.room.code))}
            >
              Open voting
            </button>
          </ActionBar>
        </>
      )}
    </>
  );
}

function VotedFor({ name }: { name: string | null }) {
  if (!name) return <p className="muted small">No name recorded.</p>;
  return (
    <div className="vote-pick">
      <Avatar name={name} />
      <span className="list-main">
        <span className="list-sub">Named as Mafia</span>
        <span className="name">{name}</span>
      </span>
    </div>
  );
}

function PlayerPicker({
  label,
  value,
  people,
  secrets,
  showRoles,
  onChange,
}: {
  label: string;
  value: string;
  people: PublicPlayer[];
  secrets: Map<string, Role>;
  showRoles: boolean;
  onChange: (id: string) => void;
}) {
  return (
    <div className="stack">
      <p className="field-label">{label}</p>
      <ul className="picker-list">
        {people.map((person) => (
          <li key={person.id}>
            <button
              type="button"
              className={`picker-option${person.id === value ? " selected" : ""}`}
              aria-pressed={person.id === value}
              onClick={() => onChange(person.id)}
            >
              <Avatar name={person.displayName} />
              <span className="name-line">
                <span className="name">{person.displayName}</span>
                {showRoles && secrets.get(person.id) && <SecretRoleBadge role={secrets.get(person.id)!} />}
              </span>
              {person.id === value && <Icon name="check" size={20} />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PlayerVoting({ state, game }: { state: GameState; game: Game }) {
  const [editing, setEditing] = useState(false);

  if (!state.canVote) {
    return (
      <>
        <section className="card status-card">
          <span className="status-icon warn">
            <Icon name="lock" size={28} />
          </span>
          <h2>You’re out</h2>
          <p className="muted">Revealed players don’t vote. You can still listen and watch the table.</p>
        </section>
        <GroupCard state={state} />
      </>
    );
  }

  if (state.yourBallot && !editing) {
    return (
      <>
        <section className="card status-card">
          <span className="status-icon ok">
            <Icon name="check" size={28} />
          </span>
          <h2>Ballot saved</h2>
          <p className="muted">
            {state.yourBallot.entryMethod === "spoken"
              ? "The organizer recorded your spoken vote."
              : "You can change it until the organizer closes voting."}
          </p>
        </section>
        <section className="card">
          <VotedFor name={state.yourBallot.accusedName} />
        </section>
        <ActionBar>
          <button type="button" className="btn btn-secondary btn-block btn-lg" onClick={() => setEditing(true)}>
            Change my ballot
          </button>
        </ActionBar>
      </>
    );
  }

  return <BallotForm state={state} game={game} mode="page" onDone={() => setEditing(false)} />;
}

function BallotForm({
  state,
  game,
  voter,
  mode,
  onDone,
  onClose,
}: {
  state: GameState;
  game: Game;
  voter?: PublicPlayer;
  mode: "page" | "sheet";
  onDone: () => void;
  onClose?: () => void;
}) {
  const voterId = voter?.id ?? state.you.playerId;
  const existing = voter ? state.organizer?.ballots.find((ballot) => ballot.voterId === voterId) : state.yourBallot;
  const targets = voter
    ? state.players.filter((person) => person.id !== voter.id && !person.publicRole)
    : state.eligibleTargets;
  const [showRoles, toggleRoles] = useRoleReveal();
  const secrets = secretRoles(state);
  const [targetId, setTargetId] = useState(existing?.accusedId ?? "");
  const picked = targets.find((person) => person.id === targetId);

  async function submit() {
    if (!targetId) return;
    const ok = await game.run(() =>
      voter
        ? api.saveSpoken(state.room.code, voter.id, state.room.currentRound, targetId)
        : api.saveBallot(state.room.code, state.room.currentRound, targetId)
    );
    if (ok) onDone();
  }

  const picker = (
    <>
      <p className="muted small">
        {voter
          ? `Ask ${voter.displayName} who they think is Mafia, then save that name.`
          : "Pick one person. Nobody else sees your vote until the organizer closes voting."}
      </p>
      {targets.some((person) => secrets.has(person.id)) && (
        <div className="toggle-row">
          <RolesToggle show={showRoles} onToggle={toggleRoles} />
        </div>
      )}
      <PlayerPicker
        label="Who is Mafia?"
        value={targetId}
        people={targets}
        secrets={secrets}
        showRoles={showRoles}
        onChange={setTargetId}
      />
    </>
  );

  const actions = (
    <button type="button" className="btn btn-primary btn-block btn-lg" disabled={!picked || game.busy} onClick={submit}>
      {game.busy
        ? "Saving…"
        : voter
          ? picked
            ? `Save vote for ${picked.displayName}`
            : `Save ${voter.displayName}’s vote`
          : picked
            ? existing
              ? `Change vote to ${picked.displayName}`
              : `Vote for ${picked.displayName}`
            : "Choose someone to continue"}
    </button>
  );

  if (mode === "sheet" && voter && onClose) {
    return (
      <Sheet
        title={`${voter.displayName}’s vote`}
        onClose={onClose}
        footer={(close) => (
          <>
            {actions}
            <button type="button" className="btn btn-secondary btn-block" onClick={close}>
              Cancel
            </button>
          </>
        )}
      >
        {picker}
      </Sheet>
    );
  }

  return (
    <>
      <section className="card stack">
        <h2 className="card-title">{existing ? "Change your vote" : "Your vote"}</h2>
        {existing && <Banner kind="info">You already voted. Saving again replaces that name.</Banner>}
        {picker}
      </section>
      <ActionBar>{actions}</ActionBar>
    </>
  );
}

function OrganizerVoting({ state, game }: { state: GameState; game: Game }) {
  const [query, setQuery] = useState("");
  const [speakerId, setSpeakerId] = useState<string | null>(null);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const seededLeader = useRef("");
  const code = state.room.code;
  const voted = new Set(state.organizer?.votedIds ?? []);
  const voters = state.players.filter((player) => player.status !== "caught" && player.status !== "confirmed");
  const doneCount = voters.filter((player) => voted.has(player.id)).length;
  const waiting = voters.length - doneCount;
  const shown = voters
    .filter((player) => matches(query, player.displayName))
    .sort((a, b) => Number(voted.has(a.id)) - Number(voted.has(b.id)));
  const speaker = state.players.find((player) => player.id === speakerId);
  const inspected = state.organizer?.ballots.find((ballot) => ballot.voterId === inspectId);
  const [showRoles, toggleRoles] = useRoleReveal();
  const secrets = secretRoles(state);
  const tally = state.organizer?.tally ?? [];
  const top = Math.max(1, ...tally.map((row) => row.votes));
  const maxVotes = Math.max(0, ...tally.map((row) => row.votes));
  const leaders = tally.filter((row) => row.votes === maxVotes && maxVotes > 0);
  const tied = leaders.length > 1;
  const leader = leaders.length === 1 ? leaders[0] : null;
  const waitingNote = waiting > 0 ? `${plural(waiting, "player")} haven’t voted and won’t be counted. ` : "";

  useEffect(() => {
    if (tied) {
      seededLeader.current = "";
      return;
    }
    if (leader && seededLeader.current !== leader.playerId) {
      const previous = seededLeader.current;
      seededLeader.current = leader.playerId;
      setPickedIds((ids) => {
        const next = ids.filter((id) => id !== previous);
        return next.includes(leader.playerId) ? next : [leader.playerId, ...next];
      });
    }
  }, [leader, tied]);

  function togglePick(playerId: string) {
    setPickedIds((ids) => (ids.includes(playerId) ? ids.filter((id) => id !== playerId) : [...ids, playerId]));
  }

  const selectedPeople = tally.filter((row) => pickedIds.includes(row.playerId));
  const selectedNames = selectedPeople.map((row) => row.displayName);
  const closingNames = selectedNames.length > 0 ? selectedNames : leader ? [leader.displayName] : [];

  return (
    <>
      <Intro title={`Round ${state.room.currentRound}: voting`}>
        {tied
          ? "There’s a tie for the lead. Let those people speak, then tap everyone you want to reveal."
          : leader
            ? `${leader.displayName} is ahead. Add anyone else you want revealed in this round.`
            : "Watch the count as votes come in. Tap names if you want to reveal more than one person."}
      </Intro>
      {tied && (
        <section className="card callout tie">
          <p className="eyebrow">Tied at {plural(maxVotes, "vote")}</p>
          <h2>{joinNames(leaders.map((row) => row.displayName))}</h2>
          <p className="muted">Let them defend themselves aloud. Then tap everyone you want to reveal.</p>
        </section>
      )}
      {leader && (
        <section className="card callout lead">
          <p className="eyebrow">Ahead</p>
          <h2>
            {leader.displayName}
            <span className="callout-score">{plural(leader.votes, "vote")}</span>
          </h2>
          <p className="muted">No tie, so nobody defends. You can still tap more names to reveal them together.</p>
        </section>
      )}
      <section className="card">
        <div className="card-head">
          <div className="card-head-text">
            <h2 className="card-title">The count</h2>
            <span className="muted small">{plural(doneCount, "ballot")} in</span>
          </div>
          {secrets.size > 0 && <RolesToggle show={showRoles} onToggle={toggleRoles} />}
        </div>
        <ProgressBar value={doneCount} max={voters.length} label={`${doneCount} of ${voters.length} have voted`} />
        {tally.length === 0 ? (
          <p className="empty">No hidden players left to accuse.</p>
        ) : (
          <ol className="tally">
            {tally.map((row, index) => {
              const inLead = leaders.some((leaderRow) => leaderRow.playerId === row.playerId);
              const chosen = pickedIds.includes(row.playerId);
              return (
                <li
                  className={`tally-row${inLead && tied ? " tied" : ""}${inLead && !tied ? " lead" : ""}${chosen ? " picked" : ""}`}
                  key={row.playerId}
                >
                  <span className="rank" aria-label={`Rank ${index + 1}`}>
                    {index + 1}
                  </span>
                  <div className="suspect-main">
                    <span className="name-line">
                      <span className="name">{row.displayName}</span>
                      {showRoles && secrets.get(row.playerId) && <SecretRoleBadge role={secrets.get(row.playerId)!} />}
                    </span>
                    <div className="vote-bar" aria-hidden="true">
                      <span style={{ width: `${(row.votes / top) * 100}%` }} />
                    </div>
                    <span className="list-sub">{plural(row.votes, "vote")}</span>
                  </div>
                  <span className="tally-count">{row.votes}</span>
                  <button
                    type="button"
                    className={`btn btn-sm ${chosen ? "btn-primary" : "btn-soft"}`}
                    onClick={() => togglePick(row.playerId)}
                  >
                    {chosen ? "Chosen" : "Choose"}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <Disclosure title="Who has voted" meta={`${doneCount}/${voters.length}`}>
        {voters.length >= SEARCH_THRESHOLD && (
          <SearchField value={query} onChange={setQuery} label="Find a voter" placeholder="Find who is speaking" />
        )}
        <ul className="list">
          {shown.map((player) => {
            const ballot = state.organizer?.ballots.find((row) => row.voterId === player.id);
            return (
              <li className="list-row" key={player.id}>
                <Avatar name={player.displayName} />
                <span className="list-main">
                  <span className="name-line">
                    <span className="name">{player.displayName}</span>
                    {showRoles && secrets.get(player.id) && <SecretRoleBadge role={secrets.get(player.id)!} />}
                  </span>
                  <span className={`list-sub${ballot ? " ok" : ""}`}>
                    {ballot
                      ? `${ballot.accusedName ?? "Voted"}${ballot.entryMethod === "spoken" ? " · aloud" : ""}`
                      : "Waiting"}
                  </span>
                </span>
                {ballot && (
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => setInspectId(player.id)}>
                    <Icon name="eye" size={16} />
                    View
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-sm ${ballot ? "btn-secondary" : "btn-soft"}`}
                  onClick={() => setSpeakerId(player.id)}
                >
                  {ballot ? "Edit" : "Record"}
                </button>
              </li>
            );
          })}
          {shown.length === 0 && <li className="empty">No players match “{query}”.</li>}
        </ul>
      </Disclosure>
      <OrganizerTools state={state} game={game} />

      <ActionBar>
        <button
          type="button"
          className="btn btn-primary btn-block btn-lg"
          disabled={game.busy || (tied && selectedNames.length === 0)}
          onClick={() =>
            setConfirm({
              title:
                closingNames.length > 1
                  ? `Reveal ${closingNames.length} people?`
                  : closingNames.length === 1
                    ? `Reveal ${closingNames[0]}?`
                    : "Close without a reveal?",
              body:
                closingNames.length > 1
                  ? `${waitingNote}${joinNames(closingNames)} will be revealed next.`
                  : closingNames.length === 1
                    ? `${waitingNote}${closingNames[0]} will be revealed next.`
                    : `${waitingNote}Nobody has a vote, so no card is revealed this round.`,
              confirmLabel: closingNames.length > 0 ? "Close and reveal" : "Close voting",
              danger: closingNames.length === 0,
              run: () => void game.run(() => api.closeVoting(code, pickedIds)),
            })
          }
        >
          {tied && selectedNames.length === 0
            ? "Pick who to reveal"
            : closingNames.length > 1
              ? `Reveal ${closingNames.length} people`
              : closingNames.length === 1
                ? `Reveal ${closingNames[0]}`
                : "Close without a reveal"}
        </button>
        <div className="btn-pair">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              setConfirm({
                title: "Clear all ballots?",
                body: "Every ballot this round is deleted and everyone votes again.",
                confirmLabel: "Clear ballots",
                danger: true,
                run: () => void game.run(() => api.resetBallots(code)),
              })
            }
          >
            Clear ballots
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              setConfirm({
                title: "Back to discussion?",
                body: "Ballots are cleared and this round isn’t used up.",
                confirmLabel: "Back to discussion",
                danger: true,
                run: () => void game.run(() => api.cancelVoting(code)),
              })
            }
          >
            Back to discussion
          </button>
        </div>
      </ActionBar>

      {speaker && (
        <BallotForm
          key={speaker.id}
          state={state}
          game={game}
          voter={speaker}
          mode="sheet"
          onDone={() => setSpeakerId(null)}
          onClose={() => setSpeakerId(null)}
        />
      )}
      {inspected && (
        <Sheet
          title={`${inspected.voterName}’s vote`}
          onClose={() => setInspectId(null)}
          footer={(close) => (
            <button type="button" className="btn btn-secondary btn-block" onClick={close}>
              Done
            </button>
          )}
        >
          <p className="muted small">{inspected.entryMethod === "spoken" ? "Recorded by you." : "Submitted on their phone."}</p>
          <VotedFor name={inspected.accusedName} />
        </Sheet>
      )}
      <ConfirmHost confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function SuspectsCard({ state, onReveal }: { state: GameState; onReveal?: (playerId: string, name: string) => void }) {
  const [showRoles, toggleRoles] = useRoleReveal();
  const secrets = secretRoles(state);
  const results = state.results;
  if (!results) return null;
  if (results.noSuspects) {
    return (
      <section className="card status-card">
        <h2>Nobody to reveal</h2>
        <p className="muted">There were no votes this round, so no card is turned over.</p>
      </section>
    );
  }
  const top = Math.max(1, ...results.suspects.map((row) => row.mafiaVotes));
  const pendingSecret = results.suspects.some((row) => !row.revealed && secrets.has(row.playerId));
  return (
    <section className="card">
      <div className="card-head">
        <div className="card-head-text">
          <h2 className="card-title">To reveal</h2>
          <span className="muted small">{plural(results.submittedCount, "ballot")}</span>
        </div>
        {pendingSecret && <RolesToggle show={showRoles} onToggle={toggleRoles} />}
      </div>
      {results.tieExplanation && <p className="note">{results.tieExplanation}</p>}
      <ol className="suspects">
        {results.suspects.map((suspect) => {
          const rank = 1 + results.suspects.filter((row) => row.mafiaVotes > suspect.mafiaVotes).length;
          return (
            <li className="suspect" key={suspect.playerId}>
              <span className="rank" aria-label={`Rank ${rank}`}>
                {rank}
              </span>
              <div className="suspect-main">
                <span className="name-line">
                  <span className="name">{suspect.displayName}</span>
                  {showRoles && !suspect.revealed && secrets.get(suspect.playerId) && (
                    <SecretRoleBadge role={secrets.get(suspect.playerId)!} />
                  )}
                </span>
                <div className="vote-bar" aria-hidden="true">
                  <span style={{ width: `${(suspect.mafiaVotes / top) * 100}%` }} />
                </div>
                <span className="list-sub">{plural(suspect.mafiaVotes, "Mafia vote")}</span>
              </div>
              {suspect.revealed && suspect.revealedRole ? (
                <RoleBadge role={suspect.revealedRole} />
              ) : onReveal ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onReveal(suspect.playerId, suspect.displayName)}
                >
                  Reveal
                </button>
              ) : (
                <span className="badge neutral">Waiting</span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Results({ state, game }: { state: GameState; game: Game }) {
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const isOrganizer = state.you.kind === "organizer";
  const { phase, currentRound, roundCount, mafiaCount, code } = state.room;
  const suspects = state.results?.suspects ?? [];
  const pending = suspects.filter((row) => !row.revealed);
  const canFinish = phase === "defence" && (state.results?.noSuspects || pending.length === 0);
  const caught = state.reveals.filter((row) => row.role === "mafia").length;
  const stillHidden = mafiaCount - caught;

  const onReveal =
    isOrganizer && phase === "defence"
      ? (playerId: string, name: string) =>
          setConfirm({
            title: `Reveal ${name}’s card?`,
            body: "Everyone will see their role. This can’t be undone.",
            confirmLabel: "Reveal card",
            danger: true,
            run: () => void game.run(() => api.reveal(code, playerId)),
          })
      : undefined;

  return (
    <>
      {phase === "defence" ? (
        <Intro title="Reveal">
          {isOrganizer
            ? state.results?.tieExplanation
              ? `${state.results.tieExplanation}${
                  pending.length > 0
                    ? ` Reveal ${suspects.length > 1 ? "their cards" : "their card"} when you’re ready.`
                    : ""
                }`
              : suspects.length > 1
                ? `${joinNames(suspects.map((row) => row.displayName))} were chosen.${
                    pending.length > 0 ? " Reveal their cards when you’re ready." : ""
                  }`
                : pending.length > 0
                  ? "This person had the most votes. Reveal their card when you’re ready."
                  : "This person had the most votes."
            : state.results?.tieExplanation
              ? state.results.tieExplanation
              : suspects.length > 1
                ? `${joinNames(suspects.map((row) => row.displayName))} were chosen. The organizer will reveal their cards.`
                : "This person had the most votes. The organizer will reveal their card."}
        </Intro>
      ) : (
        <section className="card status-card">
          <h2>Round {currentRound} done</h2>
          <p className="muted">
            {roundCount === 0
              ? `${plural(stillHidden, "Mafia")} still hidden. Keep going until they’re all found, or the organizer ends the game.`
              : `${plural(stillHidden, "Mafia")} still hidden. ${plural(roundCount - currentRound, "round")} left to find ${
                  stillHidden === 1 ? "them" : "them all"
                }.`}
          </p>
        </section>
      )}
      <SuspectsCard state={state} onReveal={onReveal} />
      {!isOrganizer && (
        <RoleCard role={state.you.role} cardNumber={state.you.cardNumber} teammates={state.you.mafiaTeammates} />
      )}
      {isOrganizer && state.organizer && state.organizer.ballots.length > 0 && (
        <Disclosure title="All votes" meta={plural(state.organizer.ballots.length, "ballot")}>
          <div className="stack">
            {state.organizer.ballots.map((ballot) => (
              <div key={ballot.voterId}>
                <p className="ballot-owner">
                  <span className="name">{ballot.voterName}</span>{" "}
                  <span className="list-sub">{ballot.entryMethod === "spoken" ? "aloud" : "phone"}</span>
                </p>
                <VotedFor name={ballot.accusedName} />
              </div>
            ))}
          </div>
        </Disclosure>
      )}
      <RevealHistory state={state} beforeRound={currentRound} />
      {isOrganizer && <OrganizerTools state={state} game={game} />}

      {isOrganizer && phase === "defence" && (
        <ActionBar>
          {canFinish ? (
            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              disabled={game.busy}
              onClick={() => void game.run(() => api.finishRound(code))}
            >
              Finish round {currentRound}
            </button>
          ) : (
            <>
              {pending.length > 1 && (
                <button
                  type="button"
                  className="btn btn-primary btn-block btn-lg"
                  disabled={game.busy}
                  onClick={() =>
                    setConfirm({
                      title: `Reveal ${pending.length} people?`,
                      body: `${joinNames(pending.map((row) => row.displayName))} will be shown at once. This can’t be undone.`,
                      confirmLabel: "Reveal all",
                      danger: true,
                      run: () => void game.run(() => api.revealAll(code)),
                    })
                  }
                >
                  Reveal all
                </button>
              )}
              <p className="action-status">
                Reveal {plural(pending.length, "more suspect")} to finish the round.
              </p>
            </>
          )}
        </ActionBar>
      )}
      {phase === "round_result" && (
        <ActionBar>
          {isOrganizer ? (
            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              disabled={game.busy}
              onClick={() => void game.run(() => api.nextRound(code))}
            >
              Start round {currentRound + 1}
            </button>
          ) : (
            <p className="action-status">Waiting for the organizer to start round {currentRound + 1}.</p>
          )}
        </ActionBar>
      )}
      <ConfirmHost confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function Ended({ state, game }: { state: GameState; game: Game }) {
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const winner = state.room.winner ?? "mafia";
  const isOrganizer = state.you.kind === "organizer";
  const yourSide = state.you.role === "mafia" ? "mafia" : "civilians";
  const caughtAllMafia = state.reveals.filter((row) => row.role === "mafia").length >= state.room.mafiaCount;
  const lastRound =
    state.room.roundCount > 0 && state.room.currentRound >= state.room.roundCount;
  const rows = isOrganizer
    ? (state.organizer?.roster ?? []).map((row) => ({ id: row.playerId, name: row.displayName, role: row.role, card: row.cardNumber }))
    : state.players.map((player) => ({ id: player.id, name: player.displayName, role: player.publicRole, card: player.cardNumber }));
  const sorted = [...rows].sort((a, b) => Number(b.role === "mafia") - Number(a.role === "mafia"));
  const subtitle =
    winner === "civilians"
      ? caughtAllMafia
        ? "Every Mafia card was revealed."
        : "The organizer called it for the civilians."
      : lastRound
        ? "At least one Mafia stayed hidden through the last round."
        : "The organizer ended the game.";

  return (
    <>
      <section className={`hero ${winner}`}>
        <h2 className="hero-title">{winner === "civilians" ? "Civilians win" : "Mafia win"}</h2>
        <p>{subtitle}</p>
        {!isOrganizer && state.you.role && (
          <span className="hero-you">{yourSide === winner ? "Your side won" : "Your side lost"}</span>
        )}
      </section>
      <section className="card">
        <h2 className="card-title">Everyone’s cards</h2>
        <ul className="list">
          {sorted.map((row) => (
            <li className="list-row" key={row.id}>
              <Avatar name={row.name} />
              <span className="list-main">
                <span className="name">{row.name}</span>
                {row.card != null && <span className="list-sub">Card {row.card}</span>}
              </span>
              {row.role ? <RoleBadge role={row.role} /> : <span className="badge neutral">Unknown</span>}
            </li>
          ))}
        </ul>
      </section>
      <ActionBar>
        {isOrganizer ? (
          <button
            type="button"
            className="btn btn-primary btn-block btn-lg"
            disabled={game.busy}
            onClick={() =>
              setConfirm({
                title: "Play again?",
                body: "Everyone stays in the room. Cards are reshuffled and the group picks again.",
                confirmLabel: "Play again",
                run: () => void game.run(() => api.playAgain(state.room.code)),
              })
            }
          >
            Play again
          </button>
        ) : (
          <p className="action-status">The organizer can start a new game with the same group.</p>
        )}
      </ActionBar>
      <ConfirmHost confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function rosterLine(cardNumber: number | null, status: PlayerStatus) {
  if (cardNumber == null) return "No card yet";
  if (status === "caught") return `Card ${cardNumber} · Caught`;
  if (status === "confirmed") return `Card ${cardNumber} · Revealed`;
  return `Card ${cardNumber}`;
}

function OrganizerTools({ state, game }: { state: GameState; game: Game }) {
  const code = state.room.code;
  const [query, setQuery] = useState("");
  const [reclaim, setReclaim] = useState<{ name: string; code: string } | null>(null);
  const [recovery, setRecovery] = useState<string | null>(getSession(code)?.recoveryCode ?? null);
  const [ending, setEnding] = useState(false);
  const roster = state.organizer?.roster ?? [];
  const rows = roster.filter((row) => matches(query, row.displayName));
  const canEnd = state.room.phase !== "lobby" && state.room.phase !== "ended";

  async function makeReclaim(playerId: string, name: string) {
    try {
      const result = await api.playerReclaimCode(code, playerId);
      setReclaim({ name, code: result.reclaimCode });
    } catch (err) {
      game.setError(errorText(err));
    }
  }

  async function newRecovery() {
    try {
      const result = await api.organizerRecovery(code);
      setRecovery(result.recoveryCode);
      const session = getSession(code);
      if (session) setSession(code, { ...session, recoveryCode: result.recoveryCode });
    } catch (err) {
      game.setError(errorText(err));
    }
  }

  return (
    <>
      <Disclosure title="Private roster" meta="Only you">
        <p className="muted small">Every player’s card and role. Tap Recover if someone loses their phone.</p>
        {roster.length >= SEARCH_THRESHOLD && (
          <SearchField value={query} onChange={setQuery} label="Find a player" placeholder="Find a player" />
        )}
        <ul className="list">
          {rows.map((row) => (
            <li className="list-row" key={row.playerId}>
              <span className="list-main">
                <span className="name">{row.displayName}</span>
                <span className="list-sub">{rosterLine(row.cardNumber, row.status)}</span>
              </span>
              {row.role && <RoleBadge role={row.role} />}
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => makeReclaim(row.playerId, row.displayName)}>
                <Icon name="key" size={16} />
                Recover
              </button>
            </li>
          ))}
          {rows.length === 0 && <li className="empty">No players match “{query}”.</li>}
        </ul>
      </Disclosure>
      <Disclosure title="Your recovery code" meta="Private">
        <p className="muted small">If this phone loses the room, enter this on the “Get back in” screen.</p>
        {recovery ? <CopyCode value={recovery} label="recovery code" /> : <p className="muted small">No code saved on this phone.</p>}
        <button type="button" className="btn btn-secondary btn-block" onClick={newRecovery}>
          {recovery ? "Replace with a new code" : "Make a recovery code"}
        </button>
      </Disclosure>
      {canEnd && (
        <button
          type="button"
          className="btn btn-secondary btn-block"
          disabled={game.busy}
          onClick={() => setEnding(true)}
        >
          End game
        </button>
      )}
      {ending && (
        <Sheet
          title="End the game?"
          onClose={() => setEnding(false)}
          footer={(close) => (
            <>
              <button
                type="button"
                className="btn btn-primary btn-block btn-lg"
                disabled={game.busy}
                onClick={() => {
                  void game.run(() => api.endGame(code, "civilians"));
                  close();
                }}
              >
                Civilians win
              </button>
              <button
                type="button"
                className="btn btn-danger btn-block btn-lg"
                disabled={game.busy}
                onClick={() => {
                  void game.run(() => api.endGame(code, "mafia"));
                  close();
                }}
              >
                Mafia win
              </button>
              <button type="button" className="btn btn-secondary btn-block" onClick={close}>
                Keep playing
              </button>
            </>
          )}
        >
          <p className="muted">This stops the game right now. Everyone will see all the cards. Who won?</p>
        </Sheet>
      )}
      {reclaim && (
        <Sheet
          title={`Code for ${reclaim.name}`}
          onClose={() => setReclaim(null)}
          footer={(close) => (
            <button type="button" className="btn btn-primary btn-block btn-lg" onClick={close}>
              Done
            </button>
          )}
        >
          <p className="muted">
            On their phone, {reclaim.name} opens the join link, taps “I was in this game but lost access”, and enters:
          </p>
          <CopyCode value={reclaim.code} label="reclaim code" />
          <p className="muted small">Works once, for 2 hours. Their card and votes are kept.</p>
        </Sheet>
      )}
    </>
  );
}