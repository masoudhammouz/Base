import { directDatabaseUrl } from "./scripts/env";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // Direct connection (not the pooler) for migrate / push / studio.
  dbCredentials: { url: directDatabaseUrl() },
  strict: true,
});
