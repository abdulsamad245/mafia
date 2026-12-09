import { getSession } from "./session";
import type { ApiError, GameState } from "./types";

async function request<T>(path: string, init: RequestInit & { code?: string } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (init.code) {
    const session = getSession(init.code);
    if (session) headers.set("Authorization", `Bearer ${session.token}`);
  }
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers, cache: "no-store" });
  } catch {
    const error: ApiError = { error: "You appear to be offline.", code: "OFFLINE", status: 0 };
    throw error;
  }
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    const error: ApiError = {
      error: data?.error || "Something went wrong.",
      code: data?.code || "ERROR",
      status: response.status,
    };
    throw error;
  }
  return data as T;
}

export const api = {
  health: () => request<{ ok: boolean; db: boolean }>("/api/health"),
  publicRoom: (code: string) =>
    request<{ code: string; phase: string; playerCount: number; playersJoined: number }>(`/api/rooms/${code}/public`),
  createRoom: (body: { playerCount: number; mafiaCount: number; roundCount: number }) =>
    request<{ code: string; organizerToken: string; recoveryCode: string }>("/api/rooms", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  join: (code: string, displayName: string) =>
    request<{ playerToken: string; playerId: string }>(`/api/rooms/${code}/join`, {
      method: "POST",
      body: JSON.stringify({ displayName }),
    }),
  reclaim: (code: string, body: { kind: "player" | "organizer"; displayName?: string; code: string }) =>
    request<{ playerToken?: string; playerId?: string; organizerToken?: string }>(`/api/rooms/${code}/reclaim`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  state: (code: string) => request<GameState>(`/api/rooms/${code}`, { code }),
  settings: (code: string, body: { playerCount: number; mafiaCount: number; roundCount: number }) =>
    request<GameState>(`/api/rooms/${code}/settings`, { method: "PATCH", code, body: JSON.stringify(body) }),
  startPicking: (code: string) =>
    request<GameState>(`/api/rooms/${code}/start-picking`, { method: "POST", code }),
  removePlayer: (code: string, playerId: string) =>
    request<GameState>(`/api/rooms/${code}/players/${playerId}`, { method: "DELETE", code }),
  claimCard: (code: string, number: number) =>
    request<GameState>(`/api/rooms/${code}/cards/${number}`, { method: "POST", code }),
  openVoting: (code: string) => request<GameState>(`/api/rooms/${code}/voting/open`, { method: "POST", code }),
  closeVoting: (code: string, pick?: string | string[]) =>
    request<GameState>(`/api/rooms/${code}/voting/close`, {
      method: "POST",
      code,
      body: JSON.stringify({
        suspectIds: Array.isArray(pick) ? pick : pick ? [pick] : [],
        pickId: Array.isArray(pick) ? pick[0] : pick,
      }),
    }),
  cancelVoting: (code: string) => request<GameState>(`/api/rooms/${code}/voting/cancel`, { method: "POST", code }),
  resetBallots: (code: string) => request<GameState>(`/api/rooms/${code}/voting/reset`, { method: "POST", code }),
  saveBallot: (code: string, round: number, targetId: string) =>
    request<GameState>(`/api/rooms/${code}/ballot`, {
      method: "POST",
      code,
      body: JSON.stringify({ round, targetId }),
    }),
  saveSpoken: (code: string, playerId: string, round: number, targetId: string) =>
    request<GameState>(`/api/rooms/${code}/players/${playerId}/ballot`, {
      method: "PUT",
      code,
      body: JSON.stringify({ round, targetId }),
    }),
  reveal: (code: string, playerId: string) =>
    request<GameState>(`/api/rooms/${code}/reveal/${playerId}`, { method: "POST", code }),
  revealAll: (code: string) => request<GameState>(`/api/rooms/${code}/reveal-all`, { method: "POST", code }),
  finishRound: (code: string) => request<GameState>(`/api/rooms/${code}/finish-round`, { method: "POST", code }),
  nextRound: (code: string) => request<GameState>(`/api/rooms/${code}/next-round`, { method: "POST", code }),
  endGame: (code: string, winner: "civilians" | "mafia") =>
    request<GameState>(`/api/rooms/${code}/end`, {
      method: "POST",
      code,
      body: JSON.stringify({ winner }),
    }),
  playAgain: (code: string) => request<GameState>(`/api/rooms/${code}/play-again`, { method: "POST", code }),
  playerReclaimCode: (code: string, playerId: string) =>
    request<{ reclaimCode: string }>(`/api/rooms/${code}/players/${playerId}/reclaim-code`, { method: "POST", code }),
  organizerRecovery: (code: string) =>
    request<{ recoveryCode: string }>(`/api/rooms/${code}/organizer/recovery-code`, { method: "POST", code }),
};
