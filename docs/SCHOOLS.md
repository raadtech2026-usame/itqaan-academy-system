# Several schools in one system

One app and one address serve every school. Each school has its **own database**; the person's sign-in
decides which one is opened.

| Database | Holds |
|---|---|
| `itqaan` (from `DATABASE_URL`) | The first school, exactly as before |
| `itqaan_platform` | The list of schools, their look and parts, and the owner's account. No school data |
| `itqaan_s_<code>` | One per school, with its own database login that cannot open any other |

The last two kinds are made by the app itself. No new environment variables are needed.

## Signing in

- Itqaan: the same usernames as always.
- Other schools: `username@code`, e.g. `maamule@alnuur`. The device then remembers the school, shows its
  logo and colours on the sign-in page, and the `@code` part is no longer needed there.

## The owner's panel (`/owner`)

Registers a school (parts, colours, classes, first administrator), changes its look, pauses or reopens it,
and makes a new password for its administrator. It shows counts only. It cannot change the first school.

Create the owner account (or give a new temporary password) inside the container:

```
node server/dist/index.js create-owner <username>
```

## Rules that keep schools apart

- `schools/middleware.ts` picks the school from the signed session only. `db.ts` sends every query to that
  school's database. Without a school, the query **fails**; it never falls back to Itqaan.
- User numbers repeat between schools, so `requireAuth` also checks that the session was issued by the school.
- The owner's accounts use a separate cookie and signing key. An owner session opens no school.
- If one school's database fails, that school alone is unavailable. The first school does not depend on the
  owner's database at all.
- Migrations in `server/migrations` run on every school's database, so they must work on all of them.

## Parts (modules)

`shared/schools.ts` lists the parts a school can have. A part that is off is closed on the server for
everyone, including the school's administrator. The public website belongs to the first school only.

## Checking it

`node server/test/multi-school.e2e.mjs <.env> <owner password file>` runs against a server on port 4100 whose
database is a throwaway copy named `ms_test`. It registers schools and tries to cross between them.

## Backups

`pg_dump` works on one database at a time: back up `itqaan`, `itqaan_platform` and each `itqaan_s_*`.
`JWT_SECRET` can change safely: database passwords are derived from it and set again at start.
