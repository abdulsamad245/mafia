import "./loadEnv.js";
import pg from "pg";

const { Pool } = pg;

function sslOption(): boolean | { rejectUnauthorized: boolean } {
  const url = process.env.DATABASE_URL ?? "";
  if (process.env.PGSSL === "false" || url.includes("sslmode=disable")) return false;
  if (url.includes("render.com") || url.includes("sslmode=require")) {
    return { rejectUnauthorized: false };
  }
  return false;
}

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: sslOption(),
  max: 10,
});

export type Client = pg.PoolClient;

export async function withTransaction<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore rollback errors
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function pingDb(): Promise<boolean> {
  try {
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

export { Pool };
