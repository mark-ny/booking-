import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { randomBytes, createHmac } from "node:crypto";
import net from "node:net";
import { createServer } from "node:http";
import { SMTPServer } from "smtp-server";
import EmbeddedPostgres from "embedded-postgres";
import { pool } from "../lib/db.ts";
import { databaseCases } from "./workflow.mjs";
import { browserCases } from "./browser.mjs";
const dir = await mkdtemp(path.join(tmpdir(), "venue-pilot-"));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const children = [];
async function port() {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const n = s.address().port;
  await new Promise((r) => s.close(r));
  return n;
}
const pgPort = await port(),
  authPort = await port(),
  webPort = await port(),
  smtpPort = await port();
const pwd = randomBytes(20).toString("hex"),
  jwt = randomBytes(40).toString("hex");
const origin = "http://127.0.0.1:" + webPort,
  authUrl = "http://127.0.0.1:" + authPort;
const pg = new EmbeddedPostgres({
  databaseDir: path.join(dir, "pg"),
  user: "postgres",
  password: pwd,
  port: pgPort,
  persistent: false,
  autoRehydrateSymlinks: true,
  postgresFlags: [
    "-c",
    "listen_addresses=127.0.0.1",
    "-c",
    "unix_socket_directories=",
  ],
  onLog: () => {},
  onError: () => {},
});
const authDir = process.env.TEST_AUTH_DIR;
if (!authDir)
  throw Error(
    "Set TEST_AUTH_DIR to the extracted Supabase Auth release; see README.",
  );
const inbox = [];
const smtp = new SMTPServer({
  disabledCommands: ["STARTTLS", "AUTH"],
  authOptional: true,
  logger: false,
  onData(stream, session, cb) {
    let body = "";
    stream.on("data", (c) => (body += c.toString()));
    stream.on("end", () => {
      inbox.push(body);
      cb();
    });
  },
});
const template = createServer((req, res) => {
  res.setHeader("Content-Type", "text/html");
  res.end("<p>Your venue sign-in code is {{ .Token }}</p>");
});
function start(cmd, args, cwd, env) {
  const p = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let tail = "";
  for (const pipe of [p.stdout, p.stderr])
    pipe.on("data", (buf) => {
      tail = (tail + buf.toString()).slice(-8000);
    });
  children.push(p);
  return { p, tail: () => tail };
}
async function ready(url, proc) {
  for (let i = 0; i < 160; i++) {
    if (proc.p.exitCode !== null)
      throw Error(
        "Local service exited during startup: " + proc.tail().slice(-1400),
      );
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw Error("Local service readiness timed out");
}
let admin;
try {
  await pg.initialise();
  await pg.start();
  admin = pg.getPgClient();
  await admin.connect();
  await admin.query(
    "create role supabase_auth_admin login password '" +
      pwd +
      "'; create schema auth authorization supabase_auth_admin; alter role supabase_auth_admin set search_path=auth,public; create role anon; create role authenticated; create role service_role;",
  );
  await new Promise((r) => smtp.listen(smtpPort, "127.0.0.1", r));
  await new Promise((r) => template.listen(0, "127.0.0.1", r));
  const auth = start(path.resolve(authDir, "auth"), [], path.resolve(authDir), {
    GOTRUE_DB_DRIVER: "postgres",
    DB_NAMESPACE: "auth",
    DATABASE_URL:
      "postgres://supabase_auth_admin:" +
      pwd +
      "@127.0.0.1:" +
      pgPort +
      "/postgres",
    GOTRUE_SITE_URL: origin,
    API_EXTERNAL_URL: authUrl,
    GOTRUE_API_HOST: "127.0.0.1",
    PORT: String(authPort),
    GOTRUE_JWT_SECRET: jwt,
    GOTRUE_JWT_AUD: "authenticated",
    GOTRUE_JWT_ADMIN_ROLES: "service_role",
    GOTRUE_DISABLE_SIGNUP: "true",
    GOTRUE_EXTERNAL_EMAIL_ENABLED: "true",
    GOTRUE_SMTP_HOST: "127.0.0.1",
    GOTRUE_SMTP_PORT: String(smtpPort),
    GOTRUE_SMTP_ADMIN_EMAIL: "desk@example.test",
    GOTRUE_SMTP_MAX_FREQUENCY: "1s",
    GOTRUE_MAILER_TEMPLATES_MAGIC_LINK:
      "http://127.0.0.1:" + template.address().port + "/magic",
    LOG_LEVEL: "error",
  });
  await ready(authUrl + "/health", auth);
  const b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const payload =
    b64({ alg: "HS256", typ: "JWT" }) +
    "." +
    b64({
      role: "service_role",
      aud: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
  const adminToken =
    payload +
    "." +
    createHmac("sha256", jwt).update(payload).digest("base64url");
  const users = [];
  for (const name of ["owner", "clerk", "support"]) {
    const r = await fetch(authUrl + "/admin/users", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + adminToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: name + "@example.test",
        email_confirm: true,
      }),
    });
    if (!r.ok) throw Error("Test user setup failed: " + r.status);
    users.push((await r.json()).id);
  }
  for (const file of (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await admin.query(await readFile("supabase/migrations/" + file, "utf8"));
  await admin.query(await readFile("supabase/seed.sql", "utf8"));
  await admin.query("alter role venue_runtime password '" + pwd + "'");
  Object.assign(process.env, {
    DATABASE_URL:
      "postgres://venue_runtime:" + pwd + "@127.0.0.1:" + pgPort + "/postgres",
    APP_ORIGIN: origin,
    APP_SECRET: randomBytes(32).toString("hex"),
    SUPABASE_AUTH_URL: authUrl,
    SUPABASE_PUBLISHABLE_KEY: "test-local",
    TRUSTED_IP_HEADER: "",
  });
  const v = "10000000-0000-4000-8000-000000000001";
  await admin.query(
    "insert into venue.members values($1,$2,'owner'),($1,$3,'staff')",
    [v, users[0], users[1]],
  );
  await admin.query("insert into venue.platform_admins values($1)", [users[2]]);
  await databaseCases(admin, users);
  const web = start(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(webPort),
    ],
    root,
    { NEXT_TELEMETRY_DISABLED: "1" },
  );
  await ready(origin + "/v/reeds-house", web);
  try {
    await browserCases(origin, inbox);
  } catch (e) {
    throw new Error(
      "Browser check failed: " +
        String(e.message)
          .split("Call log:")[0]
          .replace(/[A-Za-z0-9_-]{43}/g, "[private]")
          .slice(0, 450),
    );
  }
  console.log("All database, HTTP and browser acceptance checks passed.");
} finally {
  for (const p of children.reverse()) p.kill("SIGTERM");
  if (template.listening) await new Promise((r) => template.close(r));
  smtp.close();
  if (process.env.DATABASE_URL?.includes(":" + pgPort + "/"))
    await pool().end();
  if (admin) await admin.end();
  await pg.stop();
  await rm(dir, { recursive: true, force: true });
}
