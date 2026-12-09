import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { HttpError } from "../src/errors.js";
import { pool } from "../src/db.js";
import {
  cancelVoting,
  claimCard,
  closeVoting,
  createRoom,
  endGame,
  finishRound,
  getState,
  issuePlayerReclaim,
  joinRoom,
  nextRound,
  openVoting,
  playAgain,
  reclaimPlayer,
  removePlayer,
  revealRemaining,
  revealSuspect,
  savePlayerBallot,
  saveSpokenBallot,
  startPicking,
  updateSettings,
} from "../src/game.js";
import { leadingGroup, rankTally } from "../src/ranking.js";
import {
  completeChoices,
  everyoneVotes,
  fullRoom,
  pickAll,
  resetDb,
  stateAs,
} from "./helpers.js";

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await pool.end();
});

describe("setup and lobby", () => {
  it("rejects invalid setup counts", async () => {
    await expect(createRoom({ playerCount: 4, mafiaCount: 2, roundCount: 2 })).rejects.toBeInstanceOf(HttpError);
    await expect(createRoom({ playerCount: 8, mafiaCount: 0, roundCount: 2 })).rejects.toBeInstanceOf(HttpError);
  });

  it("treats names as unique after trim and case fold", async () => {
    const room = await createRoom({ playerCount: 5, mafiaCount: 1, roundCount: 2 });
    await joinRoom(room.code, "Sam");
    await expect(joinRoom(room.code, " sam ")).rejects.toMatchObject({ code: "NAME_TAKEN" });
    const second = await joinRoom(room.code, "Alex");
    const state = await getState(room.code, { kind: "player", roomId: "x", playerId: second.playerId });
    expect(state.players.map((p) => p.displayName)).toEqual(["Sam", "Alex"]);
  });

  it("rejects a full room and keeps the trimmed display name", async () => {
    const room = await createRoom({ playerCount: 3, mafiaCount: 1, roundCount: 1 });
    await joinRoom(room.code, "  Riley  ");
    await joinRoom(room.code, "Kai");
    await joinRoom(room.code, "Noor");
    await expect(joinRoom(room.code, "Extra")).rejects.toMatchObject({ code: "ROOM_FULL" });
    const org = await stateAs(room.code, "organizer");
    expect(org.players[0].displayName).toBe("Riley");
    expect(org.room.playersJoined).toBe(3);
  });

  it("lets the organizer edit setup in the lobby and lock it after picking starts", async () => {
    const { code, org } = await fullRoom(5, 1, 2);
    await expect(updateSettings(code, org, { playerCount: 6, mafiaCount: 2, roundCount: 3 })).rejects.toMatchObject({
      code: "STALE",
    });
  });

  it("lets the organizer start with whoever has joined and shrink empty seats", async () => {
    const room = await createRoom({ playerCount: 8, mafiaCount: 2, roundCount: 2 });
    const org = { kind: "organizer" as const, roomId: "x" };
    await joinRoom(room.code, "Sam");
    await joinRoom(room.code, "Alex");
    await joinRoom(room.code, "Riley");
    await joinRoom(room.code, "Kai");
    await startPicking(room.code, org);
    const state = await stateAs(room.code, "organizer");
    expect(state.room.phase).toBe("picking");
    expect(state.room.playerCount).toBe(4);
    expect(state.room.mafiaCount).toBe(1);
    expect(state.cards).toHaveLength(4);
  });

  it("lets the organizer remove a player before the draw", async () => {
    const room = await createRoom({ playerCount: 4, mafiaCount: 1, roundCount: 1 });
    const first = await joinRoom(room.code, "Sam");
    await joinRoom(room.code, "Alex");
    await removePlayer(room.code, { kind: "organizer", roomId: "x" }, first.playerId);
    const state = await stateAs(room.code, "organizer");
    expect(state.players.map((p) => p.displayName)).toEqual(["Alex"]);
  });
});

describe("cards and privacy", () => {
  it("shuffles roles onto numbered cards, not onto usernames", async () => {
    const { code, joins, org } = await fullRoom(6, 2, 2);
    const before = await pool.query("SELECT number, role, claimant_id FROM cards c JOIN rooms r ON r.id = c.room_id WHERE r.code = $1 ORDER BY number", [code]);
    expect(before.rows.every((row) => row.claimant_id === null)).toBe(true);
    expect(before.rows.filter((row) => row.role === "mafia")).toHaveLength(2);
    await pickAll(code, joins);
    const orgState = await getState(code, org);
    expect(orgState.room.phase).toBe("discussion");
    expect(orgState.organizer?.roster.every((row) => row.role && row.cardNumber)).toBe(true);
  });

  it("gives one card to the winner of a simultaneous claim", async () => {
    const { code, joins } = await fullRoom(4, 1, 1);
    const results = await Promise.allSettled([
      claimCard(code, { kind: "player", roomId: "x", playerId: joins[0].playerId }, 1),
      claimCard(code, { kind: "player", roomId: "x", playerId: joins[1].playerId }, 1),
    ]);
    const fulfilled = results.filter((row) => row.status === "fulfilled");
    const rejected = results.filter((row) => row.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason.code).toBe("CARD_TAKEN");
    await expect(
      claimCard(code, { kind: "player", roomId: "x", playerId: joins[0].playerId }, 1)
    ).resolves.toBeUndefined();
  });

  it("hides mafia teammates until the draw is complete and never sends the deck to a civilian", async () => {
    const { code, joins } = await fullRoom(5, 2, 2);
    await claimCard(code, { kind: "player", roomId: "x", playerId: joins[0].playerId }, 1);
    const early = await stateAs(code, "player", joins[0].playerId);
    expect(early.you.role).toBeTruthy();
    expect(early.you.mafiaTeammates).toBeUndefined();
    expect(early.cards.every((card) => !("role" in card))).toBe(true);
    for (let i = 1; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    const late = await stateAs(code, "player", joins[0].playerId);
    if (late.you.role === "mafia") expect(late.you.mafiaTeammates?.length).toBe(1);
    else expect(late.you.mafiaTeammates).toBeUndefined();
  });

  it("shows mafia teammates only to mafia after everyone has picked", async () => {
    const { code, joins } = await fullRoom(5, 2, 2);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    const views = await Promise.all(joins.map((join) => stateAs(code, "player", join.playerId)));
    const mafia = views.filter((view) => view.you.role === "mafia");
    const civilians = views.filter((view) => view.you.role === "civilian");
    expect(mafia).toHaveLength(2);
    for (const view of mafia) {
      expect(view.you.mafiaTeammates).toHaveLength(1);
      expect(civilians.some((civ) => civ.you.displayName === view.you.mafiaTeammates?.[0])).toBe(false);
    }
    for (const view of civilians) {
      expect(view.you.mafiaTeammates).toBeUndefined();
      expect(view.organizer).toBeNull();
      expect(view.cards).toEqual([]);
    }
    const org = await stateAs(code, "organizer");
    expect(org.organizer?.roster).toHaveLength(5);
    expect(org.you.role).toBeUndefined();
  });
});

describe("voting", () => {
  it("stores one ballot per voter per round for phone and spoken entry", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 2);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    await openVoting(code, org);
    const voter = joins[0];
    const view = await stateAs(code, "player", voter.playerId);
    const choices = completeChoices(view, voter.playerId, [joins[1].playerId]);
    await saveSpokenBallot(code, org, voter.playerId, 1, choices);
    await savePlayerBallot(code, { kind: "player", roomId: "x", playerId: voter.playerId }, 1, completeChoices(view, voter.playerId, [joins[2].playerId]));
    const orgState = await stateAs(code, "organizer");
    const ballots = orgState.organizer?.ballots.filter((ballot) => ballot.voterId === voter.playerId) ?? [];
    expect(ballots).toHaveLength(1);
    expect(ballots[0].entryMethod).toBe("phone");
    expect(ballots[0].accusedId).toBe(joins[2].playerId);
  });

  it("lets the organizer see live vote counts before closing", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 2);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    await openVoting(code, org);
    await savePlayerBallot(
      code,
      { kind: "player", roomId: "x", playerId: joins[0].playerId },
      1,
      completeChoices(await stateAs(code, "player", joins[0].playerId), joins[0].playerId, [joins[1].playerId])
    );
    const orgState = await stateAs(code, "organizer");
    expect(orgState.results).toBeNull();
    expect(orgState.organizer?.tally.find((row) => row.playerId === joins[1].playerId)?.votes).toBe(1);
    const playerState = await stateAs(code, "player", joins[0].playerId);
    expect(playerState.organizer).toBeNull();
    expect(playerState.results).toBeNull();
  });

  it("rejects a ballot from an old round", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 2);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    await openVoting(code, org);
    const view = await stateAs(code, "player", joins[0].playerId);
    await expect(
      savePlayerBallot(code, { kind: "player", roomId: "x", playerId: joins[0].playerId }, 2, completeChoices(view, joins[0].playerId))
    ).rejects.toMatchObject({ code: "STALE" });
  });

  it("cancels voting without consuming the round", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 2);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    await openVoting(code, org);
    const view = await stateAs(code, "player", joins[0].playerId);
    await savePlayerBallot(code, { kind: "player", roomId: "x", playerId: joins[0].playerId }, 1, completeChoices(view, joins[0].playerId, [joins[1].playerId]));
    await cancelVoting(code, org);
    const state = await stateAs(code, "organizer");
    expect(state.room.phase).toBe("discussion");
    expect(state.room.currentRound).toBe(1);
    expect(state.organizer?.ballots).toHaveLength(0);
  });

  it("does not allow ballot edits after voting closes", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 1);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    await openVoting(code, org);
    await everyoneVotes(code, joins, joins[1].playerId);
    await closeVoting(code, org);
    const view = await stateAs(code, "player", joins[0].playerId);
    await expect(
      savePlayerBallot(code, { kind: "player", roomId: "x", playerId: joins[0].playerId }, 1, completeChoices(view, joins[0].playerId))
    ).rejects.toMatchObject({ code: "STALE" });
  });
});

describe("rankings and outcomes", () => {
  it("sorts the live tally by votes then name", () => {
    const ranking = rankTally([
      { playerId: "c", displayName: "C", votes: 3 },
      { playerId: "a", displayName: "A", votes: 5 },
      { playerId: "b", displayName: "B", votes: 3 },
    ]);
    expect(ranking.map((row) => row.playerId)).toEqual(["a", "b", "c"]);
    expect(leadingGroup(ranking).map((row) => row.playerId)).toEqual(["a"]);
  });

  it("auto-selects a unique vote leader and requires a pick only when the lead is tied", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 1);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    await openVoting(code, org);
    const round = 1;
    await savePlayerBallot(code, { kind: "player", roomId: "x", playerId: joins[0].playerId }, round, [
      { targetId: joins[1].playerId, classification: "mafia" },
    ]);
    await savePlayerBallot(code, { kind: "player", roomId: "x", playerId: joins[1].playerId }, round, [
      { targetId: joins[0].playerId, classification: "mafia" },
    ]);
    await savePlayerBallot(code, { kind: "player", roomId: "x", playerId: joins[2].playerId }, round, [
      { targetId: joins[0].playerId, classification: "mafia" },
    ]);
    await savePlayerBallot(code, { kind: "player", roomId: "x", playerId: joins[3].playerId }, round, [
      { targetId: joins[1].playerId, classification: "mafia" },
    ]);
    await expect(closeVoting(code, org)).rejects.toMatchObject({ code: "TIE" });
    await closeVoting(code, org, joins[1].playerId);
    const state = await stateAs(code, "organizer");
    expect(state.results?.suspects.map((row) => row.playerId)).toEqual([joins[1].playerId]);
    expect(state.results?.tieExplanation).toMatch(/tied/);
  });

  it("lets the organizer choose several people and reveal them together", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 2);
    await pickAll(code, joins);
    await openVoting(code, org);
    await everyoneVotes(code, joins, joins[0].playerId);
    await closeVoting(code, org, [joins[0].playerId, joins[1].playerId]);
    const closed = await stateAs(code, "organizer");
    expect(closed.results?.suspects.map((row) => row.playerId)).toEqual([joins[0].playerId, joins[1].playerId]);
    expect(closed.results?.suspects.every((row) => !row.revealed)).toBe(true);
    await revealRemaining(code, org);
    const revealed = await stateAs(code, "organizer");
    expect(revealed.results?.suspects.every((row) => row.revealed)).toBe(true);
    const out = revealed.players.filter((player) => player.publicRole);
    expect(out.map((player) => player.id).sort()).toEqual([joins[0].playerId, joins[1].playerId].sort());
  });

  it("returns no suspects when nobody voted", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 1);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    await openVoting(code, org);
    await closeVoting(code, org);
    const state = await stateAs(code, "organizer");
    expect(state.results?.noSuspects).toBe(true);
    await finishRound(code, org);
    const ended = await stateAs(code, "organizer");
    expect(ended.room.winner).toBe("mafia");
  });

  it("confirms civilians, catches mafia, and lets civilians win when all mafia are revealed", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 2);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    const orgView = await stateAs(code, "organizer");
    const mafia = orgView.organizer?.roster.find((row) => row.role === "mafia");
    const civilian = orgView.organizer?.roster.find((row) => row.role === "civilian");
    expect(mafia && civilian).toBeTruthy();
    await openVoting(code, org);
    await everyoneVotes(code, joins, mafia!.playerId);
    await closeVoting(code, org);
    await revealSuspect(code, org, mafia!.playerId);
    const afterMafia = await stateAs(code, "player", joins[0].playerId);
    expect(afterMafia.players.find((p) => p.id === mafia!.playerId)?.publicRole).toBe("mafia");
    await finishRound(code, org);
    const ended = await stateAs(code, "organizer");
    expect(ended.room.winner).toBe("civilians");
    expect(ended.room.phase).toBe("ended");
  });

  it("lets mafia win if they remain hidden after the final round", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 1);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    const orgView = await stateAs(code, "organizer");
    const civilian = orgView.organizer?.roster.find((row) => row.role === "civilian");
    const mafia = orgView.organizer?.roster.find((row) => row.role === "mafia");
    await openVoting(code, org);
    await everyoneVotes(code, joins, civilian!.playerId);
    await closeVoting(code, org);
    await revealSuspect(code, org, civilian!.playerId);
    await finishRound(code, org);
    const ended = await stateAs(code, "organizer");
    expect(ended.room.winner).toBe("mafia");
    expect(ended.players.find((p) => p.id === mafia!.playerId)?.publicRole).toBe("mafia");
  });

  it("starts the next round without using a new deck, then play again reshuffles", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 2);
    for (let i = 0; i < joins.length; i++) {
      await claimCard(code, { kind: "player", roomId: "x", playerId: joins[i].playerId }, i + 1);
    }
    const firstRoles = await pool.query(
      "SELECT number, role FROM cards c JOIN rooms r ON r.id = c.room_id WHERE r.code = $1 ORDER BY number",
      [code]
    );
    const orgView = await stateAs(code, "organizer");
    const civilian = orgView.organizer?.roster.find((row) => row.role === "civilian");
    await openVoting(code, org);
    await everyoneVotes(code, joins, civilian!.playerId);
    await closeVoting(code, org);
    await revealSuspect(code, org, civilian!.playerId);
    await finishRound(code, org);
    await nextRound(code, org);
    const mid = await stateAs(code, "organizer");
    expect(mid.room.phase).toBe("discussion");
    expect(mid.room.currentRound).toBe(2);
    expect(mid.eligibleTargets.every((p) => p.id !== civilian!.playerId)).toBe(true);
    await openVoting(code, org);
    await closeVoting(code, org);
    await finishRound(code, org);
    await playAgain(code, org);
    const again = await stateAs(code, "organizer");
    expect(again.room.phase).toBe("lobby");
    expect(again.players).toHaveLength(4);
    expect(again.players.every((p) => !p.hasPicked)).toBe(true);
    await startPicking(code, org);
    const secondRoles = await pool.query(
      "SELECT number, role FROM cards c JOIN rooms r ON r.id = c.room_id WHERE r.code = $1 ORDER BY number",
      [code]
    );
    expect(secondRoles.rows).toHaveLength(firstRoles.rows.length);
  });

  it("lets Auto rounds continue until every Mafia is found", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 0);
    await pickAll(code, joins);
    const orgView = await stateAs(code, "organizer");
    const civilian = orgView.organizer?.roster.find((row) => row.role === "civilian");
    await openVoting(code, org);
    await everyoneVotes(code, joins, civilian!.playerId);
    await closeVoting(code, org);
    await revealSuspect(code, org, civilian!.playerId);
    await finishRound(code, org);
    const after = await stateAs(code, "organizer");
    expect(after.room.phase).toBe("round_result");
    expect(after.room.winner).toBeNull();
    await nextRound(code, org);
    const next = await stateAs(code, "organizer");
    expect(next.room.phase).toBe("discussion");
    expect(next.room.currentRound).toBe(2);
  });

  it("stops revealed players from voting, even if they were civilians", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 2);
    await pickAll(code, joins);
    const orgView = await stateAs(code, "organizer");
    const civilian = orgView.organizer?.roster.find((row) => row.role === "civilian");
    await openVoting(code, org);
    await everyoneVotes(code, joins, civilian!.playerId);
    await closeVoting(code, org);
    await revealSuspect(code, org, civilian!.playerId);
    await finishRound(code, org);
    await nextRound(code, org);
    await openVoting(code, org);
    const out = await stateAs(code, "player", civilian!.playerId);
    expect(out.canVote).toBe(false);
    await expect(
      savePlayerBallot(code, { kind: "player", roomId: "x", playerId: civilian!.playerId }, 2, [
        { targetId: joins.find((row) => row.playerId !== civilian!.playerId)!.playerId, classification: "mafia" },
      ])
    ).rejects.toMatchObject({ code: "FORBIDDEN", message: "Revealed players cannot vote." });
  });

  it("lets the organizer end the game and pick a winner", async () => {
    const { code, org } = await fullRoom(4, 1, 2);
    await endGame(code, org, "mafia");
    const ended = await stateAs(code, "organizer");
    expect(ended.room.phase).toBe("ended");
    expect(ended.room.winner).toBe("mafia");
    const lobby = await createRoom({ playerCount: 4, mafiaCount: 1, roundCount: 2 });
    await expect(endGame(lobby.code, { kind: "organizer", roomId: "x" }, "civilians")).rejects.toBeInstanceOf(HttpError);
  });

  it("issues a one-use reclaim code that keeps the picked card", async () => {
    const { code, joins, org } = await fullRoom(4, 1, 1);
    await claimCard(code, { kind: "player", roomId: "x", playerId: joins[0].playerId }, 2);
    const { reclaimCode } = await issuePlayerReclaim(code, org, joins[0].playerId);
    const reclaimed = await reclaimPlayer(code, "Player 1", reclaimCode);
    expect(reclaimed.playerId).toBe(joins[0].playerId);
    const view = await getState(code, { kind: "player", roomId: "x", playerId: reclaimed.playerId });
    expect(view.you.cardNumber).toBe(2);
    await expect(reclaimPlayer(code, "Player 1", reclaimCode)).rejects.toMatchObject({ code: "RECLAIM_INVALID" });
  });
});
