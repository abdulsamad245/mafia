import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
dotenv.config({ path: path.join(root, ".env") });

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://mafia:mafia@localhost:15443/mafia_test";
process.env.PGSSL = "false";
