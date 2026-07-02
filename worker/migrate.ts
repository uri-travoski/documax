// One-shot migration runner (compose `migrate` service). IPv4-first is set
// in-code too so a bare `docker run` works without NODE_OPTIONS
// (docs/gotchas.md: EAI_AGAIN resolving the in-network `postgres` host).
import { setDefaultResultOrder } from "node:dns";
setDefaultResultOrder("ipv4first");

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const RETRY_SECONDS = 60;

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const deadline = Date.now() + RETRY_SECONDS * 1000;
  for (;;) {
    try {
      await pool.query("SELECT 1");
      break;
    } catch (e) {
      if (Date.now() > deadline) throw e;
      console.log(`migrate: database not reachable yet (${e instanceof Error ? (e as NodeJS.ErrnoException).code ?? e.message : e}), retrying…`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  const db = drizzle(pool);
  await migrate(db, { migrationsFolder: "drizzle" });
  console.log("migrate: all migrations applied");
  await pool.end();
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
