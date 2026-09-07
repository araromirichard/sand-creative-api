import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://sand:sand@localhost:5432/sand_creative",
  },
  casing: "snake_case",
  verbose: true,
  strict: true,
});
