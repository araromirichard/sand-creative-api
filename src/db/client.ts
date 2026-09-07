import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { env, isProd } from "../env.js";
import * as schema from "./schema.js";

const { Pool } = pg;

const needsSsl =
  isProd || /\bsslmode=require\b/.test(env.DATABASE_URL) || /render\.com|neon\.tech|supabase/.test(env.DATABASE_URL);

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
});

export const db = drizzle(pool, { schema, casing: "snake_case" });

export type DB = typeof db;
export { schema };
