import type { Session } from "./types";

const KEY = "mafia.sessions.v1";

type Store = Record<string, Session>;

function read(): Store {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") as Store;
  } catch {
    return {};
  }
}

function write(store: Store) {
  localStorage.setItem(KEY, JSON.stringify(store));
}

export function getSession(code: string): Session | null {
  return read()[code.toUpperCase()] ?? null;
}

export function setSession(code: string, session: Session) {
  const store = read();
  store[code.toUpperCase()] = session;
  write(store);
  localStorage.setItem("mafia.lastRoom", code.toUpperCase());
}

export function clearSession(code: string) {
  const store = read();
  delete store[code.toUpperCase()];
  write(store);
}

export function lastRoom(): string | null {
  return localStorage.getItem("mafia.lastRoom");
}
