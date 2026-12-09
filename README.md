# Mafia

A mobile-first companion for a group playing **Mafia together in person**. Each player joins on their own phone, picks a numbered secret card, and votes. The organizer is a non-playing moderator who can also record votes spoken aloud.

This is the group’s version of Mafia. There is no night phase, night kills, Doctor, Detective, in-app chat, accounts, or AI.

## How a group wins

- **Civilians win** when every Mafia card has been caught by the end of a reveal.
- **Mafia win** if the last configured voting round ends with at least one Mafia player still hidden.
- The limited number of rounds is the Mafia’s chance to stay hidden.

## Local development

You need Node.js 20+ and Docker.

1. Start PostgreSQL (Postgres 16, same major version as Render):

   ```bash
   npm run db:up
   ```

   This waits until the health check passes.

2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy the local env file:

   ```bash
   cp .env.example .env
   ```

   On Windows PowerShell: `Copy-Item .env.example .env`

4. Run database migrations:

   ```bash
   npm run migrate
   ```

5. Start the API and Vite dev servers:

   ```bash
   npm run dev
   ```

6. Open [http://localhost:5173](http://localhost:5173). The UI proxies `/api` to the Node server on port 3000.

Local Postgres is published on port **15443** so it does not collide with other local Postgres containers.

`docker compose down` stops the database. The named volume `mafia_pg` keeps local data. Delete that volume only if you want to reset local games.

Tests use a separate `mafia_test` database so they never wipe an active local game:

```bash
npm test
```

## Deploy on Render

The app is **one web service plus one Postgres database**. Players get a single HTTPS URL. The Express server serves the built React app and `/api`.

Free-plan limits:

- The free web service can **sleep after 15 minutes** without traffic and take about a minute to wake. Open the game link and wait for it to respond before inviting players.
- **Free Render Postgres expires after 30 days.** Upgrade the database (and the web service if you need it always on) before a long-running or recurring game.

Deployment sequence:

1. Push this repository to GitHub.
2. In Render, create a new Blueprint from the repository (`render.yaml`).
3. Review the two resources: the `mafia` web service and the `mafia-db` Postgres database. Confirm both are on the plans you want. The Blueprint sets `DATABASE_URL` from the database’s **internal** connection string, so you do not copy a password between screens.
4. Deploy.
5. Open the generated `*.onrender.com` URL, wait for the service to wake, then create a test room.

The app listens on `0.0.0.0` and Render’s `PORT`. `/api/health` reports whether the process can reach Postgres. Migrations run on startup and never drop existing games.

## Scripts

| Script | What it does |
|---|---|
| `npm run db:up` | Start local Postgres with Docker Compose |
| `npm run db:down` | Stop Postgres (volume keeps data) |
| `npm run migrate` | Apply SQL migrations |
| `npm run dev` | Run API + Vite |
| `npm run build` | Build client and server |
| `npm start` | Serve the production build |
| `npm test` | Run game-rule and conflict tests against `mafia_test` |
