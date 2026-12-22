import {serveCommunity} from "./community-web.js";
import { createDatabase } from "@gofa/persistence";
import { createApp } from "./app.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");

// Keep this pool separate from the settlement worker's connection budget.
const db = createDatabase(databaseUrl, { max: 24 });
const app = createApp({ db });
serveCommunity(app);
let closing = false;

async function close(): Promise<void> {
  if (closing) return;
  closing = true;
  await app.close();
  await db.close();
}

process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());

try {
  await app.listen({
    host: process.env.HOST ?? "127.0.0.1",
    port: Number(process.env.PORT ?? "3000")
  });
} catch (cause) {
  await close();
  throw cause;
}
