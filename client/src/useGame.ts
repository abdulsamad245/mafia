import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { getSession } from "./session";
import type { ApiError, GameState } from "./types";

export function useGame(code: string | undefined) {
  const [state, setState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authLost, setAuthLost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<"ok" | "offline" | "reconnecting">("ok");

  const refresh = useCallback(async () => {
    if (!code || !getSession(code)) return;
    try {
      const next = await api.state(code);
      setState(next);
      setError(null);
      setAuthLost(false);
      setConnection(navigator.onLine ? "ok" : "offline");
    } catch (err) {
      const apiError = err as ApiError;
      if (apiError.status === 401) {
        setAuthLost(true);
        setError(apiError.error);
        return;
      }
      if (apiError.code === "OFFLINE" || !navigator.onLine) {
        setConnection("offline");
        return;
      }
      setConnection("reconnecting");
      setError(apiError.error);
    }
  }, [code]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    const onVis = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onOnline = () => {
      setConnection("reconnecting");
      void refresh();
    };
    const onOffline = () => setConnection("offline");
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refresh]);

  const run = useCallback(
    async (action: () => Promise<GameState | void>) => {
      setBusy(true);
      try {
        const next = await action();
        if (next) setState(next);
        else await refresh();
        setError(null);
        setConnection("ok");
        return true;
      } catch (err) {
        const apiError = err as ApiError;
        setError(apiError.error);
        if (apiError.code === "STALE" || apiError.code === "CARD_TAKEN" || apiError.code === "CONFLICT") {
          await refresh();
        }
        if (apiError.status === 401) setAuthLost(true);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [refresh]
  );

  return { state, error, setError, authLost, busy, connection, refresh, run, setState };
}
