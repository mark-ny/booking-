import { Pool, type PoolClient } from "pg";
import { createHmac } from "node:crypto";
import { Problem } from "./input";
const shared = globalThis as typeof globalThis & { venuePool?: Pool };
export function pool() {
  const runtimeUrl = process.env.VENUE_DATABASE_URL;
  let connectionString = runtimeUrl ||
    (process.env.NEON_AUTH_BASE_URL ? undefined : process.env.DATABASE_URL);
  if (!connectionString) throw new Error("Database unavailable");
  if (runtimeUrl) {
    const url = new URL(runtimeUrl);
    url.searchParams.set("sslmode", "verify-full");
    connectionString = url.toString();
  }
  return (shared.venuePool ??= new Pool({
    connectionString,
    max: 6,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 15000,
  }));
}
export async function tx<T>(
  user: string | null,
  fn: (c: PoolClient) => Promise<T>,
): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("begin");
    await c.query("set local search_path=pg_catalog,venue");
    await c.query("select set_config('venue.actor',$1,true)", [user ?? ""]);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
export function keyed(purpose: string, value: string) {
  const key = process.env.APP_SECRET;
  if (!key || key.length < 32 || key.startsWith("replace-with-"))
    throw new Error("Missing application secret");
  return createHmac("sha256", key)
    .update(purpose + "|" + value)
    .digest("base64url");
}
export const digest = (v: string) => keyed("quote-lookup", v);
export async function limit(bucket: string, max: number, seconds: number) {
  const r = await pool().query("select venue.throttle($1,$2,$3) ok", [
    keyed("rate", bucket),
    max,
    seconds,
  ]);
  if (!r.rows[0].ok)
    throw new Problem("Too many attempts. Please try again later.", 429);
}
export async function member(c: PoolClient, v: string, owner = false) {
  const r = await c.query("select venue.member_role($1) role", [v]);
  if (!r.rows[0].role || (owner && r.rows[0].role !== "owner"))
    throw new Problem("Venue access denied.", 403);
}
export async function audit(
  c: PoolClient,
  v: string,
  b: string | null,
  action: string,
  detail = "",
) {
  await c.query(
    "insert into history(venue_id,booking_id,action,detail,actor) values($1,$2,$3,$4,actor())",
    [v, b, action, detail],
  );
}
