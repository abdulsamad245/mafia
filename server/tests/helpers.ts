import { pool } from "../src/db.js";
import { runMigrations } from "../src/migrate.js";
import {
  claimCard,
  createRoom,
  getState,
  joinRoom,
  savePlayerBallot,
  saveSpokenBallot,
  startPicking,
} from "../src/game.js";
import type { Actor, ChoiceInput, GameState } from "../src/types.js";

let migrated = false;

export async function resetDb() {
  if (!migrated) {
    await runMigrations();
    migrated = true;
  }
  await pool.query("DELETE FROM rooms");
}

export function organizer(roomId: string): Actor {
  return { kind: "organizer", roomId };
}

export function player(roomId: string, playerId: string): Actor {
  return { kind: "player", roomId, playerId };
}

export async function seedLobby(playerCount = 5, mafiaCount = 1, roundCount = 2) {
  const created = await createRoom({ playerCount, mafiaCount, roundCount });
  const joins = [];
  for (let i = 0; i < playerCount; i++) {
    joins.push(await joinRoom(created.code, `Player ${i + 1}`));
  }
  const state = await getState(created.code, { kind: "organizer", roomId: "pending" }).catch(() => null);
  const orgState = await getState(created.code, {
    kind: "organizer",
    roomId: "",
  });
  return { created, joins, orgState };
}

export async function fullRoom(playerCount = 5, mafiaCount = 1, roundCount = 2) {
  const created = await createRoom({ playerCount, mafiaCount, roundCount });
  const joins: Array<{ playerToken: string; playerId: string; name: string }> = [];
  for (let i = 0; i < playerCount; i++) {
    const name = `Player ${i + 1}`;
    const joined = await joinRoom(created.code, name);
    joins.push({ ...joined, name });
  }
  const org: Actor = { kind: "organizer", roomId: "x" };
  await startPicking(created.code, org);
  return { code: created.code, created, joins, org };
}

export async function pickAll(code: string, joins: Array<{ playerId: string }>) {
  await Promise.all(
    joins.map((join, index) => claimCard(code, { kind: "player", roomId: "x", playerId: join.playerId }, index + 1))
  );
}

export async function stateAs(code: string, kind: "organizer" | "player", playerId?: string): Promise<GameState> {
  return getState(code, kind === "organizer" ? { kind, roomId: "x" } : { kind, roomId: "x", playerId: playerId! });
}

export function accuseChoice(targetId: string): ChoiceInput[] {
  return [{ targetId, classification: "mafia" }];
}

export function completeChoices(state: GameState, voterId: string, mafiaIds: string[] = []): ChoiceInput[] {
  const targets = state.players.filter(
    (person) => person.id !== voterId && !person.publicRole && person.status !== "caught" && person.status !== "confirmed"
  );
  const pick = mafiaIds.find((id) => id !== voterId && targets.some((person) => person.id === id)) ?? targets[0]?.id;
  if (!pick) return [];
  return accuseChoice(pick);
}

export async function everyoneVotes(code: string, joins: Array<{ playerId: string }>, targetId: string) {
  const round = (await stateAs(code, "organizer")).room.currentRound;
  for (const join of joins) {
    const view = await stateAs(code, "player", join.playerId);
    if (!view.canVote) continue;
    const pick =
      join.playerId === targetId
        ? view.eligibleTargets[0]?.id
        : targetId;
    if (!pick) continue;
    await savePlayerBallot(code, { kind: "player", roomId: "x", playerId: join.playerId }, round, accuseChoice(pick));
  }
}

export { saveSpokenBallot };
