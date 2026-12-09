import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
dotenv.config({ path: path.join(root, ".env") });

export default async function setup() {
  const adminUrl = process.env.TEST_ADMIN_URL ?? "postgres://mafia:mafia@localhost:15443/mafia";
  const admin = new pg.Pool({ connectionString: adminUrl, ssl: false });
  try {
    const found = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'mafia_test'");
    if (!found.rowCount) {
      await admin.query("CREATE DATABASE mafia_test");
    }
  } finally {
    await admin.end();
  }
}
