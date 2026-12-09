import { createApp } from "./app.js";
import { pool } from "./db.js";
import { runMigrations } from "./migrate.js";

const port = Number(process.env.PORT || 3000);

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required");
    process.exit(1);
  }
  await runMigrations();
  const app = createApp();
  app.listen(port, "0.0.0.0", () => {
    console.log(`Mafia listening on http://0.0.0.0:${port}`);
  });
}

main().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
