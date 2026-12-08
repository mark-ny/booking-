# Mak’sWebsites Venue Booking System

A single-venue storefront and an invite-only staff desk for independent event venues in Kisumu. The sample venue, Reeds House, is fictional. The sample has one space, two packages, stock photographs and test-only payment instructions. Use the [operator guide](OPERATOR_GUIDE.md) for a first booking.

| Route | Purpose |
| --- | --- |
| `/v/reeds-house` | Venue details, packages and a guest enquiry form |
| `/admin` | Owner and platform administrator overview, scoped to assigned venues |
| `/staff` | Email-code sign-in, calendar, booking files, payment verification and owner setup |
| `/quote#<private-token>` | Guest’s current offer, date-hold status, payment reporting and confirmation |
| `/` | Redirects to the venue configured in `DEFAULT_VENUE_SLUG` |

## Production on Neon

See [Neon deployment](NEON_DEPLOYMENT.md) for the managed PostgreSQL and Auth setup. The instructions below describe the original local acceptance environment.

## Run locally

Use Node 22.13+ or 24, npm, and Docker for the normal local Supabase stack. The automated acceptance suite has a separate Docker-free route below. Start in the extracted project directory.

```sh
npm ci
cp .env.example .env.local
npx supabase start
npx supabase status
```

A new local stack applies the migration under `supabase/migrations` and the fictitious seed under `supabase/seed.sql`. If Studio has no Reeds House on a **disposable** local installation, `npx supabase db reset` rebuilds the local database from those files and clears its previous contents. Use the local Studio, database and mail inbox addresses printed by the CLI.

1. Connect to the local database as its installation administrator using the database URL from the CLI. In `psql`, run `\password venue_runtime` and assign a fresh random password. That role owns no tables and cannot bypass row policies.
2. Set `DATABASE_URL` in `.env.local` to the **venue_runtime** connection, encoding special characters in the password. Use `SUPABASE_AUTH_URL` with the `/auth/v1` suffix and the CLI’s local publishable key in `SUPABASE_PUBLISHABLE_KEY`. None of these variables use a `NEXT_PUBLIC_` prefix.
3. Set `APP_SECRET` to the output of `openssl rand -hex 32`. Set `APP_ORIGIN` to the exact URL you will open, e.g. `http://localhost:3000`, without a trailing slash. For non-loopback use, configure HTTPS and verified database TLS. `DEFAULT_VENUE_SLUG` controls the home redirect.
4. Create the approved owner's test account in local Supabase Studio → Authentication → Users → Add user. For a local rehearsal, use an email such as `owner@example.test`, confirm the account in Studio, and copy the user UUID. Account creation is administrator-controlled. Guest enquiries require no login.
5. Associate the owner with the fictitious venue, substituting their UUID in the local SQL editor.

```sql
insert into venue.members(venue_id,user_id,role)
select id, '<approved-user-uuid>'::uuid, 'owner'
from venue.venues where slug = 'reeds-house';
```

6. Run `npm run dev`. Open the public venue page or `/staff`. Request a code and retrieve it from the **local** Supabase email inbox. The included magic-link template displays a one-time code. The staff session lasts up to one hour. A fresh code starts a new session.
7. For a production-mode rehearsal against the same local database, stop the dev server, run `npm run build`, then `npm start`.

## First real venue setup

Keep demonstration data in a test database. On a fresh pilot database apply the migration and omit the demonstration seed. A database administrator registers an approved platform operator once with `insert into venue.platform_admins(user_id) values ('<approved-uuid>')`. In the staff desk that operator can create a venue slug and assign its first approved owner. The venue starts unpublished. This role has no policy granting access to venue bookings or money.

The owner signs in and opens **Staff tools → Owner setup**. Add the space and capacity, package descriptions and rates, public contact, venue introduction, approved photos and the venue’s own M-Pesa instructions. Choose **Published on this installation** when ready. Owners can update prices and capacities. Earlier quote snapshots retain their issued prices. An owner grants or removes venue access by approved Supabase user UUID. Staff work on bookings and receipts. Staff lack owner setup privileges. Keep platform and venue accounts separate according to duty.

In hosted Auth, disable public signups and anonymous sign-ins, set the correct site URL and make the Magic Link email template show `{{ .Token }}`. Invite or pre-create approved accounts through the project administrator. Verify email delivery before adding the first operator. Configure the runtime connection with a trusted CA. Keep `venue` outside the Data API’s exposed schemas. Back up both the database and the app secret.

## Booking and payment model

- An enquiry records the requested interval. A quote version snapshots the package, extras, cancellation terms, event times, space and instructions. A revision supersedes the prior link atomically. Guest pages display the venue’s currently approved instructions while the offer is payable. Both the amount and the reference come from the venue’s own ledger at verification.
- PostgreSQL uses two half-open ranges in a GiST exclusion constraint. Occupancies cannot overlap in **space, event interval and validity interval**. A hold’s validity ends at expiry. A new hold may begin immediately afterwards. Confirmations and manual blocks use open-ended validity. This works across midnight and for adjacent events. No cleanup worker participates in correctness.
- Staff mutations lock the booking row and run in a database transaction. An unheld or expired booking requires explicit agreement to rebook. Converting it to a confirmation inserts a fresh occupancy, which the same database constraint checks. Receipt verification records money independently, even if the slot has gone.
- A venue-scoped unique index guards active M-Pesa references after normalization. A rejected claim stays in history and releases the reference for the legitimate report. Duplicate reports create a review event. Mismatched references cannot verify. A corrected amount needs explicit acknowledgement. Partial and late reports retain their flags.
- All amounts use integer hundredths of KES. Balance = latest quote total − verified payments + recorded refunds. Refunds include actor, timestamp and reason. Retrying a refund form with the same request key records it once. An external refund does not by itself cancel a confirmed booking.
- Database columns use `timestamptz`. The forms interpret dates in Nairobi time, including the explicit end date for overnight events. Calendar, quotes and history display Nairobi time.

## Privacy and operation

Only the backend connects as `venue_runtime`. Each staff transaction sets the actor after Supabase Auth validates the session through its user endpoint. Row policies consult venue memberships. Guest operations use scoped SQL functions and a narrowly projected quote view. Guest links contain a keyed 256-bit token and are looked up by digest. Keeping the token in the URL fragment excludes it from HTTP request paths. Staff can rotate it independently of the quote. Replacing the app secret invalidates existing guest links; staff must use **Replace private link** and share the new link.

The form endpoint enforces the configured origin, JSON body-size limits, typed validation and shared database-backed rate limits. `TRUSTED_IP_HEADER` is optional. Set it only when your ingress **overwrites** a single-client-IP header and blocks direct access to the application. An empty value safely shares an IP quota across visitors. The contact and quote quotas still apply. Private pages and API replies are marked no-store and noindex. Serve them directly through caches configured to honor those headers.

Keep HTTP request/response body logging, session replay, database bind-parameter logging and form analytics disabled on private routes. In particular, never capture quote fragments, receipts, guest contact details or email codes in observability tools. Venue receipts and contacts do exist inside the authorized operational database. Audit entries use event types, authenticated staff IDs and operator-provided reasons. Payment money always goes to the venue. WhatsApp opens only when staff choose to share an editable message.

## Acceptance suite

The test runner creates a fresh PostgreSQL 17 cluster, launches genuine Supabase Auth with a loopback SMTP inbox, applies the migration and seed, creates fictitious staff, starts the production Next server and exercises it with Chromium. It allocates local ports and cleans up after the run. It does not use the application's hosted environment. Run as a normal user on Linux/WSL2 with curl, tar and xz. A native Auth executable and its matching migrations can also be supplied through `TEST_AUTH_DIR`.

```sh
npm ci
npx playwright install chromium --only-shell
export TEST_AUTH_DIR="$(sh scripts/prepare-test-auth.sh)"
npm run lint
npm run typecheck
npm run build
npm test
```

A system Chromium binary can be selected with `CHROMIUM_PATH=/path/to/chromium`. On a minimal Linux image install the OS libraries Chromium requires. The helper downloads the pinned upstream Supabase Auth v2.199.0 Linux x86-64 release and verifies its archive checksum.

**Test coverage.** The database suite exercises independent concurrent staff connections, midnight and adjacent bookings, lazy expiry, manual blocks, late-payment conflict and rebooking, version snapshots, link revocation, repeated references, partial and mismatched receipts, rejection, cancellation, completion, refunds, platform separation and venue policies. Browser coverage uses a 390px guest viewport, email OTP via local SMTP, a staff quote and hold, M-Pesa reporting, staff verification and confirmation. HTTP checks cover origin validation, rate limits, private headers, unauthorized staff actions and duplicate receipts.

**Verified on 8 December 2026.** Lint, TypeScript checks, the optimized Next.js build and all 13 database, HTTP and browser check groups passed. The browser run used headless Chromium and a 390 × 844 guest viewport. PostgreSQL and Supabase Auth ran as real local processes. Docker and Podman were unavailable here, so the separate CLI container startup path was not exercised.

**Pilot limits.** The desk loads one venue’s booking queue and uses manual refresh after another staff member makes changes. Open guest quotes refresh on focus and about once a minute; writes always check current database state. The release excludes direct payment processing, WhatsApp API messages, subscriptions, marketplace discovery and advanced reporting. Setup and support billing are external.

**Before a live booking.** Verify the venue’s identity, photo rights, capacities, prices, cancellation terms, approved till or paybill instructions and staff list. Rehearse the OTP flow on the real mail provider, confirm TLS/cache and logging settings at the actual host, test restoring a backup, and have two staff rehearse statement matching and exception handling. The local suite cannot verify any of these venue-specific facts.

The sample photographs are stock event images, not photographs of a Kisumu property. Sources: [reception table](https://images.unsplash.com/photo-1519225421980-715cb0215aed) and [event room](https://images.unsplash.com/photo-1519167758481-83f550bb49b3).
