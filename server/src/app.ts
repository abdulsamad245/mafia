import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import { pingDb } from "./db.js";
import { HttpError } from "./errors.js";
import {
  cancelVoting,
  claimCard,
  closeVoting,
  createRoom,
  endGame,
  finishRound,
  getState,
  issueOrganizerRecovery,
  issuePlayerReclaim,
  joinRoom,
  nextRound,
  openVoting,
  playAgain,
  publicRoom,
  reclaimOrganizer,
  reclaimPlayer,
  removePlayer,
  resetBallots,
  resolveActor,
  revealRemaining,
  revealSuspect,
  savePlayerBallot,
  saveSpokenBallot,
  startPicking,
  updateSettings,
} from "./game.js";
import type { Actor, ChoiceInput } from "./types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, "../../client/dist");

function bearer(req: Request): string | undefined {
  const header = req.header("authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) return undefined;
  return header.slice(7).trim() || undefined;
}

function choicesFromBody(body: { targetId?: string; choices?: ChoiceInput[] } | undefined): ChoiceInput[] {
  if (typeof body?.targetId === "string" && body.targetId) {
    return [{ targetId: body.targetId, classification: "mafia" }];
  }
  return body?.choices ?? [];
}

async function actorFor(req: Request): Promise<Actor> {
  const code = String(req.params.code ?? "");
  return resolveActor(code, bearer(req));
}

function noStore(_req: Request, res: Response, next: NextFunction) {
  res.set("Cache-Control", "no-store");
  next();
}

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "64kb" }));

  app.get("/api/health", noStore, async (_req, res) => {
    const db = await pingDb();
    res.status(db ? 200 : 503).json({ ok: db, db });
  });

  app.get("/api/rooms/:code/public", noStore, async (req, res, next) => {
    try {
      res.json(await publicRoom(req.params.code));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms", noStore, async (req, res, next) => {
    try {
      const { playerCount, mafiaCount, roundCount } = req.body ?? {};
      const created = await createRoom({
        playerCount: Number(playerCount),
        mafiaCount: Number(mafiaCount),
        roundCount: Number(roundCount),
      });
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/join", noStore, async (req, res, next) => {
    try {
      const joined = await joinRoom(req.params.code, String(req.body?.displayName ?? ""));
      res.status(201).json(joined);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/reclaim", noStore, async (req, res, next) => {
    try {
      const kind = req.body?.kind === "organizer" ? "organizer" : "player";
      if (kind === "organizer") {
        res.json(await reclaimOrganizer(req.params.code, String(req.body?.code ?? "")));
        return;
      }
      res.json(
        await reclaimPlayer(req.params.code, String(req.body?.displayName ?? ""), String(req.body?.code ?? ""))
      );
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/rooms/:code", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/rooms/:code/settings", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await updateSettings(req.params.code, actor, {
        playerCount: Number(req.body?.playerCount),
        mafiaCount: Number(req.body?.mafiaCount),
        roundCount: Number(req.body?.roundCount),
      });
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/start-picking", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await startPicking(req.params.code, actor);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/rooms/:code/players/:playerId", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await removePlayer(req.params.code, actor, req.params.playerId);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/cards/:number", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await claimCard(req.params.code, actor, Number(req.params.number));
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/voting/open", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await openVoting(req.params.code, actor);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/voting/close", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      const suspectIds = Array.isArray(req.body?.suspectIds)
        ? req.body.suspectIds.map(String)
        : typeof req.body?.pickId === "string" && req.body.pickId
          ? [req.body.pickId]
          : [];
      await closeVoting(req.params.code, actor, suspectIds);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/voting/cancel", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await cancelVoting(req.params.code, actor);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/voting/reset", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await resetBallots(req.params.code, actor);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/ballot", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      const choices = choicesFromBody(req.body);
      await savePlayerBallot(req.params.code, actor, Number(req.body?.round), choices);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/rooms/:code/players/:playerId/ballot", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      const choices = choicesFromBody(req.body);
      await saveSpokenBallot(req.params.code, actor, req.params.playerId, Number(req.body?.round), choices);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/reveal-all", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await revealRemaining(req.params.code, actor);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/reveal/:playerId", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await revealSuspect(req.params.code, actor, req.params.playerId);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/finish-round", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await finishRound(req.params.code, actor);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/next-round", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await nextRound(req.params.code, actor);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/end", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      const winner = req.body?.winner === "civilians" ? "civilians" : req.body?.winner === "mafia" ? "mafia" : "";
      await endGame(req.params.code, actor, winner as "civilians" | "mafia");
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/play-again", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      await playAgain(req.params.code, actor);
      res.json(await getState(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/players/:playerId/reclaim-code", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      const result = await issuePlayerReclaim(req.params.code, actor, req.params.playerId);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/rooms/:code/organizer/recovery-code", noStore, async (req, res, next) => {
    try {
      const actor = await actorFor(req);
      res.json(await issueOrganizerRecovery(req.params.code, actor));
    } catch (error) {
      next(error);
    }
  });

  app.use("/api", noStore, (_req, res) => {
    res.status(404).json({ error: "Not found.", code: "NOT_FOUND" });
  });

  app.use(express.static(clientDist, { maxAge: "1y", index: false, immutable: true }));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.set("Cache-Control", "no-store");
    res.sendFile(path.join(clientDist, "index.html"), (error) => {
      if (error) next();
    });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error(error);
    res.status(500).json({ error: "Something went wrong. Please try again.", code: "SERVER" });
  });

  return app;
}
