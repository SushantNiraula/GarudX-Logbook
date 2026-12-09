# GarudX Logbook

Private team daily log for GarudX: each person logs their work per project every day, reports issues and incidents, and one admin sees everything on a dashboard.

Stack: Next.js (client pages) · Supabase (Postgres + Auth + Storage, row-level security) · Vercel.

## Who sees what

| | Member | Admin |
|---|---|---|
| Own entries (many per day, any project) | read / write | read / write |
| Other people's entries | — | read only |
| Projects | read | create / edit |
| Issues | ones they reported or own | all; assign owner; delete |
| Team, invites, audit log | — | yes |

The database enforces all of this (RLS), not only the UI. Every table also needs two-factor login (aal2) and an active account.

## Joining

Sign-up is closed. The admin opens **Team → Invite**, gets a one-time link (`/join#token`, valid 7 days), and sends it by WhatsApp/Viber/email. The person sets a password and scans a QR code for 2FA. Only a hash of the token is stored.

The first admin is bootstrapped once: set `private.settings.admin_email`, then use **Admin first-time setup** on the sign-in page with that email (works whether or not others joined first).

## Setup

1. Create a Supabase project. Run `supabase/migrations/0001_core.sql` in the SQL editor.
2. `update private.settings set admin_email = 'lead@garudx.com';`
3. Supabase → Authentication → Sign In / Providers → Email: turn **Confirm email** off (or set up custom SMTP, e.g. the garudx.com mailbox; the built-in mailer only sends to project team members). Authentication → URL configuration: set Site URL to the deployed URL.
4. Env vars (hosting panel or `.env.local`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key).
5. `npm install && npm run build && npm start` (Node 20.9 or newer).

## Hosting

Production: **https://logbook.garudx.com** on Hostinger (Web App from this GitHub repo, branch `main`; every push redeploys).
Build `npm run build`, start `npm start`, Node 22+. The daily GitHub Action `keep-alive.yml` pings Supabase so the free project never pauses.

## Tests

`supabase/tests/` runs the migration against plain Postgres 16 with small stand-ins for Supabase's `auth` and `storage` schemas and checks 64 access rules:

```
psql -d test -f supabase/tests/stubs.sql -f supabase/migrations/0001_core.sql -f supabase/tests/tests.sql
```
