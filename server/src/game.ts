import { pool, type Client } from "./db.js";
import { withTransaction } from "./db.js";
import {
  displayName,
  formatRecoveryCode,
  hashesEqual,
  hashToken,
  normalizeName,
  normalizeRecoveryInput,
  randomCode,
  randomToken,
  shuffle,
} from "./crypto.js";
import { badRequest, conflict, forbidden, notFound, unauthorized } from "./errors.js";
import { leadingGroup, rankTally, settingsValid, smallGameWarning } from "./ranking.js";
import type {
  Actor,
  BallotChoiceRow,
  BallotRow,
  BallotView,
  CardRow,
  ChoiceInput,
  Classification,
  EntryMethod,
  GameState,
  PlayerRow,
  PublicPlayer,
  RevealRow,
  Role,
  RoomRow,
  RoundSuspectRow,
  VoteTallyView,
  Winner,
} from "./types.js";

async function lockRoom(client: Client, code: string): Promise<RoomRow> {
  const result = await client.query<RoomRow>("SELECT * FROM rooms WHERE code = $1 FOR UPDATE", [
    code.toUpperCase(),
  ]);
  if (!result.rowCount) throw notFound("Room not found.");
  return result.rows[0];
}

async function loadPlayers(client: Client, roomId: string): Promise<PlayerRow[]> {
  const result = await client.query<PlayerRow>(
    "SELECT * FROM players WHERE room_id = $1 ORDER BY created_at ASC",
    [roomId]
  );
  return result.rows;
}

async function loadCards(client: Client, roomId: string): Promise<CardRow[]> {
  const result = await client.query<CardRow>(
    "SELECT * FROM cards WHERE room_id = $1 ORDER BY number ASC",
    [roomId]
  );
  return result.rows;
}

async function loadBallots(
  client: Client,
  roomId: string,
  round: number
): Promise<{ ballots: BallotRow[]; choices: BallotChoiceRow[] }> {
  const ballots = await client.query<BallotRow>(
    "SELECT * FROM ballots WHERE room_id = $1 AND round = $2",
    [roomId, round]
  );
  if (!ballots.rowCount) return { ballots: [], choices: [] };
  const ids = ballots.rows.map((row) => row.id);
  const choices = await client.query<BallotChoiceRow>(
    "SELECT * FROM ballot_choices WHERE ballot_id = ANY($1::uuid[])",
    [ids]
  );
  return { ballots: ballots.rows, choices: choices.rows };
}

async function loadReveals(client: Client, roomId: string): Promise<RevealRow[]> {
  const result = await client.query<RevealRow>(
    "SELECT * FROM reveals WHERE room_id = $1 ORDER BY round ASC, reveal_order ASC",
    [roomId]
  );
  return result.rows;
}

async function loadRoundSuspects(client: Client, roomId: string, round: number): Promise<RoundSuspectRow[]> {
  const result = await client.query<RoundSuspectRow>(
    "SELECT * FROM round_suspects WHERE room_id = $1 AND round = $2 ORDER BY sort_order ASC",
    [roomId, round]
  );
  return result.rows;
}

async function uniqueRoomCode(client: Client): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = randomCode(6);
    const existing = await client.query("SELECT 1 FROM rooms WHERE code = $1", [code]);
    if (!existing.rowCount) return code;
  }
  throw new Error("Could not allocate a room code");
}

function touchRoom(client: Client, roomId: string) {
  return client.query("UPDATE rooms SET updated_at = now() WHERE id = $1", [roomId]);
}

function hiddenStatus(status: PlayerRow["status"]): boolean {
  return status === "joined" || status === "picked";
}

function canVote(player: PlayerRow): boolean {
  return hiddenStatus(player.status);
}

function eligibleSuspect(player: PlayerRow): boolean {
  return hiddenStatus(player.status);
}

function requireOrganizer(actor: Actor): void {
  if (actor.kind !== "organizer") throw forbidden("Only the organizer can do that.");
}

function requirePhase(room: RoomRow, allowed: RoomRow["phase"][]): void {
  if (!allowed.includes(room.phase)) {
    throw conflict(`This action is not available during the ${room.phase} phase.`, "STALE");
  }
}

export async function createRoom(input: {
  playerCount: number;
  mafiaCount: number;
  roundCount: number;
}): Promise<{ code: string; organizerToken: string; recoveryCode: string }> {
  if (!settingsValid(input.playerCount, input.mafiaCount, input.roundCount)) {
    throw badRequest("Use at least one Mafia, more civilians than Mafia, and 3–24 players.");
  }
  const organizerToken = randomToken();
  const recoveryRaw = randomCode(8);
  return withTransaction(async (client) => {
    const code = await uniqueRoomCode(client);
    await client.query(
      `INSERT INTO rooms (
        code, player_count, mafia_count, round_count,
        organizer_token_hash, organizer_recovery_hash
      ) VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        code,
        input.playerCount,
        input.mafiaCount,
        input.roundCount,
        hashToken(organizerToken),
        hashToken(recoveryRaw),
      ]
    );
    return { code, organizerToken, recoveryCode: formatRecoveryCode(recoveryRaw) };
  });
}

export async function updateSettings(
  code: string,
  actor: Actor,
  input: { playerCount: number; mafiaCount: number; roundCount: number }
): Promise<void> {
  requireOrganizer(actor);
  if (!settingsValid(input.playerCount, input.mafiaCount, input.roundCount)) {
    throw badRequest("Those settings are not valid for this group.");
  }
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["lobby"]);
    const players = await loadPlayers(client, room.id);
    if (input.playerCount < players.length) {
      throw conflict("You cannot set the player count below the number of people who already joined.", "TOO_MANY_JOINED");
    }
    await client.query(
      `UPDATE rooms
       SET player_count = $2, mafia_count = $3, round_count = $4, updated_at = now()
       WHERE id = $1`,
      [room.id, input.playerCount, input.mafiaCount, input.roundCount]
    );
  });
}

export async function joinRoom(
  code: string,
  rawName: string
): Promise<{ playerToken: string; playerId: string }> {
  const name = displayName(rawName);
  const normalized = normalizeName(rawName);
  if (name.length < 1 || name.length > 24) {
    throw badRequest("Choose a name between 1 and 24 characters.");
  }
  const playerToken = randomToken();
  return withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["lobby"]);
    const players = await loadPlayers(client, room.id);
    if (players.length >= room.player_count) {
      throw conflict("This room is full. Ask the organizer to add a seat, or wait for the next game.", "ROOM_FULL");
    }
    if (players.some((player) => player.normalized_name === normalized)) {
      throw conflict("That name is already taken in this room. Try another.", "NAME_TAKEN");
    }
    const inserted = await client.query<PlayerRow>(
      `INSERT INTO players (room_id, display_name, normalized_name, token_hash)
       VALUES ($1,$2,$3,$4)
       RETURNING *`,
      [room.id, name, normalized, hashToken(playerToken)]
    );
    await touchRoom(client, room.id);
    return { playerToken, playerId: inserted.rows[0].id };
  });
}

export async function removePlayer(code: string, actor: Actor, playerId: string): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["lobby"]);
    const deleted = await client.query("DELETE FROM players WHERE id = $1 AND room_id = $2", [
      playerId,
      room.id,
    ]);
    if (!deleted.rowCount) throw notFound("Player not found.");
    await touchRoom(client, room.id);
  });
}

export async function startPicking(code: string, actor: Actor): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["lobby"]);
    const players = await loadPlayers(client, room.id);
    if (players.length < 3) {
      throw conflict("At least 3 players must join before card picking.", "LOBBY_NOT_FULL");
    }
    let playerCount = room.player_count;
    let mafiaCount = room.mafia_count;
    if (players.length !== playerCount) {
      playerCount = players.length;
      while (mafiaCount > 1 && playerCount - mafiaCount <= mafiaCount) mafiaCount -= 1;
      if (!settingsValid(playerCount, mafiaCount, room.round_count)) {
        throw conflict("Lower the Mafia count so there are more civilians than Mafia.", "INVALID_SETTINGS");
      }
      await client.query(
        `UPDATE rooms SET player_count = $2, mafia_count = $3, updated_at = now() WHERE id = $1`,
        [room.id, playerCount, mafiaCount]
      );
    }
    const roles: Role[] = shuffle([
      ...Array<Role>(mafiaCount).fill("mafia"),
      ...Array<Role>(playerCount - mafiaCount).fill("civilian"),
    ]);
    await client.query("DELETE FROM cards WHERE room_id = $1", [room.id]);
    for (let i = 0; i < roles.length; i++) {
      await client.query("INSERT INTO cards (room_id, number, role) VALUES ($1,$2,$3)", [
        room.id,
        i + 1,
        roles[i],
      ]);
    }
    await client.query(
      `UPDATE rooms SET phase = 'picking', current_round = 0, winner = NULL, updated_at = now() WHERE id = $1`,
      [room.id]
    );
  });
}

export async function claimCard(code: string, actor: Actor, number: number): Promise<void> {
  if (actor.kind !== "player") throw forbidden("The organizer does not pick a card.");
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["picking"]);
    const playerResult = await client.query<PlayerRow>(
      "SELECT * FROM players WHERE id = $1 AND room_id = $2 FOR UPDATE",
      [actor.playerId, room.id]
    );
    const player = playerResult.rows[0];
    if (!player) throw unauthorized();
    if (player.card_number === number) return;
    if (player.card_number != null) {
      throw conflict("You already picked a card.", "ALREADY_PICKED");
    }
    const cardResult = await client.query<CardRow>(
      "SELECT * FROM cards WHERE room_id = $1 AND number = $2 FOR UPDATE",
      [room.id, number]
    );
    const card = cardResult.rows[0];
    if (!card) throw badRequest("That card number is not in this game.");
    if (card.claimant_id) {
      throw conflict("Someone else just took that card. Pick another.", "CARD_TAKEN");
    }
    await client.query("UPDATE cards SET claimant_id = $1 WHERE id = $2", [player.id, card.id]);
    await client.query(
      "UPDATE players SET card_number = $1, status = 'picked' WHERE id = $2",
      [number, player.id]
    );
    const remaining = await client.query(
      "SELECT 1 FROM cards WHERE room_id = $1 AND claimant_id IS NULL",
      [room.id]
    );
    if (!remaining.rowCount) {
      await client.query(
        `UPDATE rooms SET phase = 'discussion', current_round = 1, updated_at = now() WHERE id = $1`,
        [room.id]
      );
    } else {
      await touchRoom(client, room.id);
    }
  });
}

export async function openVoting(code: string, actor: Actor): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["discussion"]);
    await client.query(`UPDATE rooms SET phase = 'voting', updated_at = now() WHERE id = $1`, [room.id]);
  });
}

function validateBallotChoices(
  voter: PlayerRow,
  players: PlayerRow[],
  choices: ChoiceInput[]
): void {
  if (!canVote(voter)) throw forbidden("Revealed players cannot vote.");
  const wanted = new Set(
    players.filter((player) => player.id !== voter.id && eligibleSuspect(player)).map((player) => player.id)
  );
  if (choices.length !== 1) {
    throw badRequest("Pick one player you think is Mafia.");
  }
  const choice = choices[0];
  if (choice.classification !== "mafia") {
    throw badRequest("A vote must name someone as Mafia.");
  }
  if (choice.targetId === voter.id) throw badRequest("You cannot vote for yourself.");
  if (!wanted.has(choice.targetId)) throw badRequest("That player is not eligible.");
}

async function upsertBallot(
  client: Client,
  room: RoomRow,
  voter: PlayerRow,
  players: PlayerRow[],
  choices: ChoiceInput[],
  method: EntryMethod
): Promise<void> {
  validateBallotChoices(voter, players, choices);
  const existing = await client.query<BallotRow>(
    "SELECT * FROM ballots WHERE room_id = $1 AND round = $2 AND voter_id = $3",
    [room.id, room.current_round, voter.id]
  );
  let ballotId: string;
  if (existing.rowCount) {
    ballotId = existing.rows[0].id;
    await client.query(
      `UPDATE ballots SET entry_method = $2, submitted = true, updated_at = now() WHERE id = $1`,
      [ballotId, method]
    );
    await client.query("DELETE FROM ballot_choices WHERE ballot_id = $1", [ballotId]);
  } else {
    const inserted = await client.query<BallotRow>(
      `INSERT INTO ballots (room_id, round, voter_id, entry_method, submitted)
       VALUES ($1,$2,$3,$4,true) RETURNING *`,
      [room.id, room.current_round, voter.id, method]
    );
    ballotId = inserted.rows[0].id;
  }
  for (const choice of choices) {
    await client.query(
      "INSERT INTO ballot_choices (ballot_id, target_id, classification) VALUES ($1,$2,$3)",
      [ballotId, choice.targetId, choice.classification]
    );
  }
}

export async function savePlayerBallot(
  code: string,
  actor: Actor,
  round: number,
  choices: ChoiceInput[]
): Promise<void> {
  if (actor.kind !== "player") throw forbidden("Use the spoken ballot form for another player.");
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["voting"]);
    if (round !== room.current_round) {
      throw conflict("This ballot is from an older round. Refresh and try again.", "STALE");
    }
    const players = await loadPlayers(client, room.id);
    const voter = players.find((player) => player.id === actor.playerId);
    if (!voter) throw unauthorized();
    await upsertBallot(client, room, voter, players, choices, "phone");
    await touchRoom(client, room.id);
  });
}

export async function saveSpokenBallot(
  code: string,
  actor: Actor,
  voterId: string,
  round: number,
  choices: ChoiceInput[]
): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["voting"]);
    if (round !== room.current_round) {
      throw conflict("This ballot is from an older round. Refresh and try again.", "STALE");
    }
    const players = await loadPlayers(client, room.id);
    const voter = players.find((player) => player.id === voterId);
    if (!voter) throw notFound("Player not found.");
    await upsertBallot(client, room, voter, players, choices, "spoken");
    await touchRoom(client, room.id);
  });
}

function pickList(pick?: string | string[] | null): string[] {
  if (Array.isArray(pick)) return [...new Set(pick.map(String).filter(Boolean))];
  if (typeof pick === "string" && pick) return [pick];
  return [];
}

export async function closeVoting(
  code: string,
  actor: Actor,
  pick?: string | string[] | null
): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["voting"]);
    const players = await loadPlayers(client, room.id);
    const { ballots, choices } = await loadBallots(client, room.id, room.current_round);
    const leaders = leadingGroup(buildTally(players, ballots, choices));
    const eligible = new Set(players.filter(eligibleSuspect).map((player) => player.id));
    let selected = pickList(pick).filter((id) => eligible.has(id));
    if (selected.length === 0 && leaders.length === 1) {
      selected = [leaders[0].playerId];
    } else if (selected.length === 0 && leaders.length > 1) {
      const names = joinNames(leaders.map((row) => row.displayName));
      throw conflict(`${names} are tied at ${leaders[0].votes}. Choose who to reveal.`, "TIE");
    }
    await client.query("DELETE FROM round_suspects WHERE room_id = $1 AND round = $2", [
      room.id,
      room.current_round,
    ]);
    for (const [index, id] of selected.entries()) {
      await client.query(
        "INSERT INTO round_suspects (room_id, round, player_id, sort_order) VALUES ($1,$2,$3,$4)",
        [room.id, room.current_round, id, index]
      );
    }
    await client.query(`UPDATE rooms SET phase = 'defence', updated_at = now() WHERE id = $1`, [room.id]);
  });
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

export async function cancelVoting(code: string, actor: Actor): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["voting"]);
    await client.query("DELETE FROM ballots WHERE room_id = $1 AND round = $2", [
      room.id,
      room.current_round,
    ]);
    await client.query("DELETE FROM round_suspects WHERE room_id = $1 AND round = $2", [
      room.id,
      room.current_round,
    ]);
    await client.query(`UPDATE rooms SET phase = 'discussion', updated_at = now() WHERE id = $1`, [
      room.id,
    ]);
  });
}

export async function resetBallots(code: string, actor: Actor): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["voting"]);
    await client.query("DELETE FROM ballots WHERE room_id = $1 AND round = $2", [
      room.id,
      room.current_round,
    ]);
    await touchRoom(client, room.id);
  });
}

async function applyReveal(
  client: Client,
  room: RoomRow,
  playerId: string,
  players: PlayerRow[],
  cards: CardRow[],
  ranking: NonNullable<ReturnType<typeof computeResults>>,
  reveals: RevealRow[]
): Promise<void> {
  const suspect = ranking.suspects.find((row) => row.playerId === playerId);
  if (!suspect) throw badRequest("That player is not a suspect this round.");
  if (suspect.revealed) throw conflict("That role is already public.", "ALREADY_REVEALED");
  const card = cards.find((row) => row.claimant_id === playerId);
  const player = players.find((row) => row.id === playerId);
  if (!card || !player) throw notFound("Player not found.");
  const order = (reveals.filter((row) => row.round === room.current_round).pop()?.reveal_order ?? 0) + 1;
  await client.query(
    `INSERT INTO reveals (room_id, round, player_id, role, reveal_order)
     VALUES ($1,$2,$3,$4,$5)`,
    [room.id, room.current_round, playerId, card.role, order]
  );
  const nextStatus = card.role === "mafia" ? "caught" : "confirmed";
  await client.query("UPDATE players SET status = $2 WHERE id = $1", [playerId, nextStatus]);
}

export async function revealSuspect(code: string, actor: Actor, playerId: string): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["defence"]);
    const players = await loadPlayers(client, room.id);
    const cards = await loadCards(client, room.id);
    const { ballots, choices } = await loadBallots(client, room.id, room.current_round);
    const reveals = await loadReveals(client, room.id);
    const selected = await loadRoundSuspects(client, room.id, room.current_round);
    const ranking = computeResults(room, players, cards, ballots, choices, reveals, selected);
    if (!ranking || ranking.noSuspects) {
      throw conflict("There are no suspects to reveal this round.", "NO_SUSPECTS");
    }
    await applyReveal(client, room, playerId, players, cards, ranking, reveals);
    await touchRoom(client, room.id);
  });
}

export async function revealRemaining(code: string, actor: Actor): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["defence"]);
    const players = await loadPlayers(client, room.id);
    const cards = await loadCards(client, room.id);
    const { ballots, choices } = await loadBallots(client, room.id, room.current_round);
    const selected = await loadRoundSuspects(client, room.id, room.current_round);
    let reveals = await loadReveals(client, room.id);
    let ranking = computeResults(room, players, cards, ballots, choices, reveals, selected);
    if (!ranking || ranking.noSuspects) {
      throw conflict("There are no suspects to reveal this round.", "NO_SUSPECTS");
    }
    const pendingIds = ranking.suspects.filter((row) => !row.revealed).map((row) => row.playerId);
    if (pendingIds.length === 0) throw conflict("Every scheduled card is already public.", "ALREADY_REVEALED");
    for (const playerId of pendingIds) {
      await applyReveal(client, room, playerId, players, cards, ranking, reveals);
      reveals = await loadReveals(client, room.id);
      ranking = computeResults(room, players, cards, ballots, choices, reveals, selected)!;
    }
    await touchRoom(client, room.id);
  });
}

function allMafiaCaught(players: PlayerRow[], cards: CardRow[]): boolean {
  const mafiaIds = new Set(cards.filter((card) => card.role === "mafia").map((card) => card.claimant_id));
  return [...mafiaIds].every((id) => {
    const player = players.find((row) => row.id === id);
    return player?.status === "caught";
  });
}

export async function finishRound(code: string, actor: Actor): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["defence"]);
    const players = await loadPlayers(client, room.id);
    const cards = await loadCards(client, room.id);
    const { ballots, choices } = await loadBallots(client, room.id, room.current_round);
    const reveals = await loadReveals(client, room.id);
    const selected = await loadRoundSuspects(client, room.id, room.current_round);
    const ranking = computeResults(room, players, cards, ballots, choices, reveals, selected);
    if (ranking && !ranking.noSuspects && ranking.suspects.some((row) => !row.revealed)) {
      throw conflict("Reveal every scheduled suspect before ending the round.", "REVEALS_PENDING");
    }
    const caughtAll = allMafiaCaught(players, cards);
    if (caughtAll) {
      await client.query(
        `UPDATE rooms SET phase = 'ended', winner = 'civilians', updated_at = now() WHERE id = $1`,
        [room.id]
      );
      return;
    }
    if (room.round_count > 0 && room.current_round >= room.round_count) {
      await client.query(
        `UPDATE rooms SET phase = 'ended', winner = 'mafia', updated_at = now() WHERE id = $1`,
        [room.id]
      );
      return;
    }
    await client.query(`UPDATE rooms SET phase = 'round_result', updated_at = now() WHERE id = $1`, [
      room.id,
    ]);
  });
}

export async function nextRound(code: string, actor: Actor): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["round_result"]);
    await client.query(
      `UPDATE rooms
       SET phase = 'discussion', current_round = current_round + 1, updated_at = now()
       WHERE id = $1`,
      [room.id]
    );
  });
}

export async function endGame(code: string, actor: Actor, winner: Winner): Promise<void> {
  requireOrganizer(actor);
  if (winner !== "mafia" && winner !== "civilians") {
    throw badRequest("Choose who won.");
  }
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["picking", "discussion", "voting", "defence", "round_result"]);
    await client.query(`UPDATE rooms SET phase = 'ended', winner = $2, updated_at = now() WHERE id = $1`, [
      room.id,
      winner,
    ]);
  });
}

export async function playAgain(code: string, actor: Actor): Promise<void> {
  requireOrganizer(actor);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    requirePhase(room, ["ended"]);
    await client.query("DELETE FROM reveals WHERE room_id = $1", [room.id]);
    await client.query("DELETE FROM ballots WHERE room_id = $1", [room.id]);
    await client.query("DELETE FROM round_suspects WHERE room_id = $1", [room.id]);
    await client.query("DELETE FROM cards WHERE room_id = $1", [room.id]);
    await client.query(
      `UPDATE players
       SET card_number = NULL, status = 'joined', reclaim_code_hash = NULL, reclaim_expires_at = NULL
       WHERE room_id = $1`,
      [room.id]
    );
    await client.query(
      `UPDATE rooms
       SET phase = 'lobby', current_round = 0, winner = NULL, updated_at = now()
       WHERE id = $1`,
      [room.id]
    );
  });
}

export async function issuePlayerReclaim(
  code: string,
  actor: Actor,
  playerId: string
): Promise<{ reclaimCode: string }> {
  requireOrganizer(actor);
  const reclaimRaw = randomCode(6);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    const updated = await client.query(
      `UPDATE players
       SET reclaim_code_hash = $3, reclaim_expires_at = now() + interval '2 hours'
       WHERE id = $1 AND room_id = $2`,
      [playerId, room.id, hashToken(reclaimRaw)]
    );
    if (!updated.rowCount) throw notFound("Player not found.");
    await touchRoom(client, room.id);
  });
  return { reclaimCode: reclaimRaw };
}

export async function issueOrganizerRecovery(code: string, actor: Actor): Promise<{ recoveryCode: string }> {
  requireOrganizer(actor);
  const recoveryRaw = randomCode(8);
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    await client.query("UPDATE rooms SET organizer_recovery_hash = $2, updated_at = now() WHERE id = $1", [
      room.id,
      hashToken(recoveryRaw),
    ]);
  });
  return { recoveryCode: formatRecoveryCode(recoveryRaw) };
}

export async function reclaimPlayer(
  code: string,
  rawName: string,
  reclaimCode: string
): Promise<{ playerToken: string; playerId: string }> {
  const normalized = normalizeName(rawName);
  const token = randomToken();
  const playerId = await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    const players = await loadPlayers(client, room.id);
    const player = players.find((row) => row.normalized_name === normalized);
    if (!player || !player.reclaim_code_hash || !player.reclaim_expires_at) {
      throw unauthorized("That recovery code is not valid.", "RECLAIM_INVALID");
    }
    if (player.reclaim_expires_at.getTime() < Date.now()) {
      throw unauthorized("That recovery code has expired.", "RECLAIM_EXPIRED");
    }
    if (!hashesEqual(player.reclaim_code_hash, hashToken(normalizeRecoveryInput(reclaimCode)))) {
      throw unauthorized("That recovery code is not valid.", "RECLAIM_INVALID");
    }
    await client.query(
      `UPDATE players
       SET token_hash = $2, reclaim_code_hash = NULL, reclaim_expires_at = NULL
       WHERE id = $1`,
      [player.id, hashToken(token)]
    );
    await touchRoom(client, room.id);
    return player.id;
  });
  return { playerToken: token, playerId };
}

export async function reclaimOrganizer(
  code: string,
  recoveryCode: string
): Promise<{ organizerToken: string }> {
  const token = randomToken();
  await withTransaction(async (client) => {
    const room = await lockRoom(client, code);
    if (!hashesEqual(room.organizer_recovery_hash, hashToken(normalizeRecoveryInput(recoveryCode)))) {
      throw unauthorized("That recovery code is not valid.", "RECLAIM_INVALID");
    }
    await client.query(
      `UPDATE rooms
       SET organizer_token_hash = $2, updated_at = now()
       WHERE id = $1`,
      [room.id, hashToken(token)]
    );
  });
  return { organizerToken: token };
}

export async function resolveActor(code: string, token: string | undefined): Promise<Actor> {
  if (!token) throw unauthorized();
  const hashed = hashToken(token);
  const roomResult = await pool.query<RoomRow>("SELECT * FROM rooms WHERE code = $1", [code.toUpperCase()]);
  if (!roomResult.rowCount) throw notFound("Room not found.");
  const room = roomResult.rows[0];
  if (hashesEqual(room.organizer_token_hash, hashed)) {
    return { kind: "organizer", roomId: room.id };
  }
  const player = await pool.query<PlayerRow>(
    "SELECT * FROM players WHERE room_id = $1 AND token_hash = $2",
    [room.id, hashed]
  );
  if (!player.rowCount) throw unauthorized("This phone is not signed into this room.");
  return { kind: "player", roomId: room.id, playerId: player.rows[0].id };
}

function countMafiaVotes(ballots: BallotRow[], choices: BallotChoiceRow[]): Map<string, number> {
  const submittedIds = new Set(ballots.filter((ballot) => ballot.submitted).map((ballot) => ballot.id));
  const votes = new Map<string, number>();
  for (const choice of choices) {
    if (!submittedIds.has(choice.ballot_id)) continue;
    if (choice.classification !== "mafia") continue;
    votes.set(choice.target_id, (votes.get(choice.target_id) ?? 0) + 1);
  }
  return votes;
}

function buildTally(players: PlayerRow[], ballots: BallotRow[], choices: BallotChoiceRow[]): VoteTallyView[] {
  const votes = countMafiaVotes(ballots, choices);
  return rankTally(
    players
      .filter(eligibleSuspect)
      .map((player) => ({
        playerId: player.id,
        displayName: player.display_name,
        votes: votes.get(player.id) ?? 0,
      }))
  );
}

function computeResults(
  room: RoomRow,
  players: PlayerRow[],
  _cards: CardRow[],
  ballots: BallotRow[],
  choices: BallotChoiceRow[],
  reveals: RevealRow[],
  selected: RoundSuspectRow[]
) {
  if (!["defence", "round_result", "ended"].includes(room.phase) || room.current_round < 1) {
    return null;
  }
  const submitted = ballots.filter((ballot) => ballot.submitted && ballot.round === room.current_round);
  const votes = countMafiaVotes(submitted, choices);
  const revealedThisRound = new Map(
    reveals
      .filter((row) => row.round === room.current_round)
      .map((row) => [row.player_id, row.role] as const)
  );
  const ordered = [...selected].sort((a, b) => a.sort_order - b.sort_order);
  const maxVotes = Math.max(0, ...[...votes.values()]);
  const tiedNames = players
    .filter((player) => (votes.get(player.id) ?? 0) === maxVotes && maxVotes > 0)
    .map((player) => player.display_name);
  const chosenNames = ordered
    .map((row) => players.find((player) => player.id === row.player_id)?.display_name)
    .filter((name): name is string => Boolean(name));
  const tieExplanation =
    tiedNames.length > 1 && chosenNames.length > 0
      ? chosenNames.length === 1
        ? `${joinNames(tiedNames)} were tied at ${maxVotes}. ${chosenNames[0]} was chosen.`
        : `${joinNames(tiedNames)} were tied at ${maxVotes}. ${joinNames(chosenNames)} were chosen.`
      : null;
  return {
    noSuspects: ordered.length === 0,
    tieExplanation,
    suspects: ordered.map((row) => {
      const player = players.find((person) => person.id === row.player_id);
      return {
        playerId: row.player_id,
        displayName: player?.display_name ?? "Unknown",
        mafiaVotes: votes.get(row.player_id) ?? 0,
        revealed: revealedThisRound.has(row.player_id),
        revealedRole: revealedThisRound.get(row.player_id) ?? null,
      };
    }),
    submittedCount: submitted.length,
    eligibleVoterCount: players.filter(canVote).length,
  };
}

function toBallotViews(
  players: PlayerRow[],
  ballots: BallotRow[],
  choices: BallotChoiceRow[]
): BallotView[] {
  const names = new Map(players.map((player) => [player.id, player.display_name]));
  return ballots.map((ballot) => {
    const ballotChoices = choices
      .filter((choice) => choice.ballot_id === ballot.id)
      .map((choice) => ({
        targetId: choice.target_id,
        displayName: names.get(choice.target_id) ?? "Unknown",
        classification: choice.classification as Classification,
      }));
    const accused = ballotChoices.find((choice) => choice.classification === "mafia") ?? ballotChoices[0];
    return {
      voterId: ballot.voter_id,
      voterName: names.get(ballot.voter_id) ?? "Unknown",
      entryMethod: ballot.entry_method,
      submitted: ballot.submitted,
      accusedId: accused?.targetId ?? null,
      accusedName: accused?.displayName ?? null,
      choices: ballotChoices,
    };
  });
}

export async function getState(code: string, actor: Actor): Promise<GameState> {
  return withTransaction(async (client) => {
    const roomResult = await client.query<RoomRow>("SELECT * FROM rooms WHERE code = $1", [
      code.toUpperCase(),
    ]);
    if (!roomResult.rowCount) throw notFound("Room not found.");
    const room = roomResult.rows[0];
    const players = await loadPlayers(client, room.id);
    const cards = await loadCards(client, room.id);
    const { ballots, choices } =
      room.current_round > 0 ? await loadBallots(client, room.id, room.current_round) : { ballots: [], choices: [] };
    const reveals = await loadReveals(client, room.id);
    const selected =
      room.current_round > 0 ? await loadRoundSuspects(client, room.id, room.current_round) : [];
    return buildState(room, players, cards, ballots, choices, reveals, selected, actor);
  });
}

export function buildState(
  room: RoomRow,
  players: PlayerRow[],
  cards: CardRow[],
  ballots: BallotRow[],
  choices: BallotChoiceRow[],
  reveals: RevealRow[],
  selected: RoundSuspectRow[],
  actor: Actor
): GameState {
  const drawComplete = cards.length > 0 && cards.every((card) => card.claimant_id);
  const publicRoleByPlayer = new Map<string, Role>();
  for (const reveal of reveals) publicRoleByPlayer.set(reveal.player_id, reveal.role);
  if (room.phase === "ended") {
    for (const card of cards) {
      if (card.claimant_id) publicRoleByPlayer.set(card.claimant_id, card.role);
    }
  }
  const votedIds = new Set(ballots.filter((ballot) => ballot.submitted).map((ballot) => ballot.voter_id));
  const playersView: PublicPlayer[] = players.map((player) => ({
    id: player.id,
    displayName: player.display_name,
    status: publicRoleByPlayer.has(player.id) ? player.status : player.card_number ? "picked" : "joined",
    hasPicked: player.card_number != null,
    hasVoted: votedIds.has(player.id),
    cardNumber: actor.kind === "organizer" ? player.card_number : null,
    publicRole: publicRoleByPlayer.get(player.id) ?? null,
  }));

  const youPlayer = actor.kind === "player" ? players.find((player) => player.id === actor.playerId) : undefined;
  const yourCard = youPlayer ? cards.find((card) => card.claimant_id === youPlayer.id) : undefined;
  let mafiaTeammates: string[] | undefined;
  if (drawComplete && yourCard?.role === "mafia") {
    mafiaTeammates = cards
      .filter((card) => card.role === "mafia" && card.claimant_id && card.claimant_id !== youPlayer?.id)
      .map((card) => players.find((player) => player.id === card.claimant_id)?.display_name)
      .filter((name): name is string => Boolean(name));
  }

  const ballotViews = toBallotViews(players, ballots, choices);
  const yourBallot = youPlayer ? ballotViews.find((ballot) => ballot.voterId === youPlayer.id) ?? null : null;
  const results = computeResults(room, players, cards, ballots, choices, reveals, selected);
  const eligibleTargets = youPlayer
    ? playersView.filter((player) => player.id !== youPlayer.id && !player.publicRole && player.status !== "caught" && player.status !== "confirmed")
    : playersView.filter((player) => !player.publicRole && player.status !== "caught" && player.status !== "confirmed");

  const revealViews = reveals.map((reveal) => ({
    round: reveal.round,
    playerId: reveal.player_id,
    displayName: players.find((player) => player.id === reveal.player_id)?.display_name ?? "Unknown",
    role: reveal.role,
    order: reveal.reveal_order,
  }));

  return {
    room: {
      code: room.code,
      phase: room.phase,
      currentRound: room.current_round,
      roundCount: room.round_count,
      playerCount: room.player_count,
      mafiaCount: room.mafia_count,
      civilianCount: room.player_count - room.mafia_count,
      winner: room.winner,
      playersJoined: players.length,
      smallGameWarning: smallGameWarning(room.player_count),
    },
    you: {
      kind: actor.kind,
      playerId: youPlayer?.id,
      displayName: youPlayer?.display_name,
      cardNumber: youPlayer?.card_number ?? null,
      role: actor.kind === "player" ? yourCard?.role ?? null : undefined,
      status: youPlayer?.status,
      mafiaTeammates,
    },
    players: playersView,
    cards:
      room.phase === "picking"
        ? cards.map((card) => ({
            number: card.number,
            taken: Boolean(card.claimant_id) && card.claimant_id !== youPlayer?.id,
          }))
        : [],
    eligibleTargets: eligibleTargets.filter((player) => hiddenStatus(
      players.find((row) => row.id === player.id)?.status ?? "joined"
    )),
    canVote: Boolean(youPlayer && canVote(youPlayer) && room.phase === "voting"),
    yourBallot: actor.kind === "player" ? yourBallot : null,
    results,
    reveals: revealViews,
    organizer:
      actor.kind === "organizer"
        ? {
            roster: players.map((player) => ({
              playerId: player.id,
              displayName: player.display_name,
              cardNumber: player.card_number,
              role: cards.find((card) => card.claimant_id === player.id)?.role
                ?? (room.phase === "picking" || room.phase === "lobby"
                  ? cards.find((card) => card.number === player.card_number)?.role ?? null
                  : cards.find((card) => card.claimant_id === player.id)?.role ?? null),
              status: player.status,
            })),
            ballots: ballotViews,
            tally: buildTally(players, ballots, choices),
            votedIds: players.filter((player) => votedIds.has(player.id)).map((player) => player.id),
            notVotedIds: players.filter((player) => canVote(player) && !votedIds.has(player.id)).map((player) => player.id),
          }
        : null,
  };
}

export async function publicRoom(code: string): Promise<{
  code: string;
  phase: RoomRow["phase"];
  playerCount: number;
  playersJoined: number;
  mafiaCount: number;
  roundCount: number;
}> {
  const result = await withTransaction(async (client) => {
    const room = await client.query<RoomRow>("SELECT * FROM rooms WHERE code = $1", [code.toUpperCase()]);
    if (!room.rowCount) throw notFound("Room not found.");
    const count = await client.query<{ n: string }>(
      "SELECT COUNT(*)::text AS n FROM players WHERE room_id = $1",
      [room.rows[0].id]
    );
    return { room: room.rows[0], joined: Number(count.rows[0].n) };
  });
  return {
    code: result.room.code,
    phase: result.room.phase,
    playerCount: result.room.player_count,
    playersJoined: result.joined,
    mafiaCount: result.room.mafia_count,
    roundCount: result.room.round_count,
  };
}
