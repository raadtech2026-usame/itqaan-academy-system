# Itqaan Academy — Xanaano & Waxbarasho System

Management system for **Itqaan Academy** (أكاديمية إتقان), Suuq Liif, Madiino, Muqdisho.
It covers enrollment, a flexible fee engine, invoices and payments, daily attendance, a teacher
portal, reports and an executive dashboard. The interface is bilingual (Somali by default, with
an English toggle).

| | |
|---|---|
| **Stack** | React 19 + Vite + Tailwind (web) · Node.js 22 + Express 5 + TypeScript (API) · PostgreSQL 16 |
| **Auth** | Username + password (bcrypt, cost 12) · JWT in an httpOnly cookie · role-based permissions + per-class scoping |
| **Deploy** | One Docker image (API serves the built web app) · `docker-compose.yml` for Coolify · health check at `/api/health` |

---

## Features

### Executive dashboard (admin)
- KPI cards: enrolled students (with new this month and boys/girls), today's attendance rate,
  expected vs collected fees for the month, and active teachers.
- Today's attendance by status and per class. Classes that haven't been marked are flagged.
- Charts: attendance-rate trend over the last 14 school days, expected vs collected over 6 months,
  students per class, and the fee mix (tuition, bus, food and discounts).
- Overdue balances, recent payments, an activity feed, and quick actions.

### Enrollment and fee engine
- Enrollment form that follows the academy's paper form, section by section: child, the person
  who brings the child, learning background, character, health, parent notes, parent
  confirmation and consent, then the fee plan.
- **Families:** each parent has one record with all their children (siblings). Typing a phone
  number that already belongs to a parent offers to link the new child; editing the parent
  updates every child. The **Waalidiinta** page lists each family with its monthly total and balance.
- After saving, the registration form opens in a new tab, ready to print and sign.
- **Custom fields:** admins can add their own enrollment questions (text, number, date, select,
  checkbox, phone) in *Settings → Enrollment Form Fields*. They're validated on the server.
- **Fee rules:**
  - **Lacagta Waxbarashada (Tuition):** mandatory (*Qasab*) and must be greater than 0. The
    amount defaults from the class.
  - **Lacagta Buska (Bus):** optional (*Ikhtiyaari*), with its own amount.
  - **Lacagta Cuntada (Food):** optional (*Ikhtiyaari*), with its own amount.
  - **Discount:** a fixed amount or a percentage, with a required reason.
  - **Custom total override:** replaces the computed total, with a required reason. It's recorded
    on the invoice as an adjustment line.
  - Monthly or per-term billing.
- The total updates live as you change toggles and amounts. The browser and the server use the
  **same** engine (`shared/fees.ts`), and the math is done in integer cents.
- Enrolling a child creates, in a single database transaction: the student, the fee plan, the
  first invoice, and optionally a first payment.

### Fees and payments
- Monthly or term invoices with line items. Generating invoices in bulk is idempotent: it never
  bills the same student twice for the same period.
- Partial payments, receipt numbers, and payment methods (Cash, EVC Plus, eDahab, Zaad, Bank).
  Overpayment is blocked.
- Invoices can be voided, but not once they have payments. Overdue invoices are flagged.
  Invoices are printable, and the list exports to CSV.

### Staff, payroll, expenses and profit
- **Staff (Shaqaalaha):** every employee (teacher, admin, cook, driver, cleaner, guard…) with a
  monthly salary. A login account is optional and is only needed by teachers and admins.
- **Payroll (Mushaarka):** pay a month's salaries in one step, with optional bonus or deduction
  per person. Each payment is recorded as a salary expense, and nobody can be paid twice for the
  same month.
- **Expenses (Qarashaadka):** rent, utilities, food, transport, supplies, maintenance and other
  costs. Expenses can be voided but never deleted.
- **Profit & loss (Faa'iidada):** income (fees received) minus expenses, broken down by month and
  by category. It also appears on the dashboard and in the reports.

### Reports
- Seven reports: Overview, Attendance, Payments, Balances, Class roster, Health alerts and Profit &
  expenses.
- Each report can be exported to **Excel** or opened as a **PDF** in a preview tab, where it can
  be printed or downloaded.

### Teacher portal (Macalimiin)
- Teachers sign in with the username and password an admin assigns them.
- They see **only their assigned classes and students**. Fees, balances and settings are never
  sent to them unless the admin ticks those sections for them. Whether they can see guardian contact
  details and medical notes is configurable.
- Fast attendance screen: tap Present / Late / Absent / Excused, add a note, or mark the whole
  class present. It works well on phones.
- Teachers can edit attendance for the last *N* days (default 7, set in Settings). Admins can
  edit any past date. Nobody can record attendance for a future date.

### Roles and permissions
- Three roles: **Administrator** (everything), **Manager** (every class, but only the areas
  opened for them) and **Teacher** (own classes; the default teacher sections unless changed).
- On the Staff page each **area** has one level: *Closed*, *View* or *Manage* (`ACCESS_AREAS` in
  `shared/constants.ts`). All money (invoices, payments, expenses, payroll, profit, financial reports)
  is one area, with an extra *Cashier* level that only takes payments. Managers can start from the
  Operations, Finance, Cashier or Registration preset, and the form previews the resulting menu.
- An area brings its own reports and home-page cards. The server does not send data from a closed area.
  The whole-school overview report needs students, attendance and full finance viewing together.
- A stored list that does not add up to a level is dropped, never rounded up.
- Someone who manages staff without being an administrator can only hand out sections they have
  themselves, and can never create or change an administrator login. Nobody changes their own role
  or permissions. Changes apply on the next request, and an open browser updates its
  menu within a minute (or on the next page change); no new sign-in is needed.

### Security
- Passwords are hashed with bcrypt. Login is rate-limited and protected against timing attacks.
  Accounts can be forced to change their password at first sign-in.
- Session cookies are httpOnly and SameSite=Lax, and marked Secure behind HTTPS. Changing a
  password, deactivating an account or changing a role signs that user out everywhere
  immediately (via a token version).
- CSRF protection through a custom-header check, plus Helmet with a strict content security
  policy.
- Every request is validated with zod. Database constraints back up the business rules.
- An activity log records enrollments, payments, voids, attendance saves and settings changes.

### Public website management

The **Website** page (permission `website.manage`) edits the text, schedule, rules, teachers, FAQ
and pictures of the public website (itqaanacademy.com, repo `itqaan-academy`) without a redeploy:

- Content is one JSON document (`app_settings` key `website`), validated by
  `server/src/modules/website/schema.ts`. Its shape and default text live in `shared/website.ts`.
- Pictures are resized in the browser (max 1600px JPEG) and stored in `website_media`, so they
  survive redeploys without a volume. Only real JPEG/PNG/WebP bytes are accepted (max 5 MB).
- The website reads `GET /api/public/website` (cached 60 s) and falls back to its bundled
  `src/content-defaults.json`. After changing `WEBSITE_DEFAULTS`, run `npm run website:defaults`
  to refresh that file in the website repo.

---

## Project structure

```
├── shared/                 # Code shared by API + web
│   ├── fees.ts             #   ← the fee engine (single source of truth)
│   └── constants.ts        #   roles, statuses, permission catalogue
├── server/
│   ├── migrations/         # Numbered SQL migrations (run automatically at startup)
│   └── src/
│       ├── modules/        # One folder per domain module
│       │   ├── index.ts    #   ← module registry (plug new modules in here)
│       │   ├── auth/       #   login, sessions, permissions, class scoping
│       │   ├── users/      #   login accounts
│       │   ├── staff/      #   employees, salaries, optional login
│       │   ├── guardians/  #   families (one parent, many children)
│       │   ├── expenses/   #   expenses, payroll, profit & loss
│       │   ├── classes/    #   classes / halaqas / groups
│       │   ├── students/   #   enrollment & student records
│       │   ├── fees/       #   fee plans, invoices, payments
│       │   ├── attendance/ #   daily attendance
│       │   ├── dashboard/  #   executive + teacher summaries
│       │   ├── reports/    #   attendance & balance reports
│       │   ├── settings/   #   school profile, fee defaults, custom fields
│       │   └── health/     #   /api/health
│       ├── seed.ts         # First-run setup (settings, first admin, classes) — no demo data
│       └── migrate.ts      # Migration runner (advisory-locked)
├── web/src/
│   ├── pages/              # One page per module
│   ├── components/         # UI kit, layout, fee editor
│   └── lib/                # api client, auth, i18n (so/en), formatting
├── Dockerfile              # Multi-stage production image
├── docker-compose.yml      # Production stack (app + Postgres) — Coolify ready
└── docker-compose.dev.yml  # Local Postgres for development
```

To add a future module such as `hifdh_progress`, `exams` or `notifications`, follow
[docs/MODULES.md](docs/MODULES.md).

---

## Local development

Requirements: Node.js 20 or newer, and Docker (only for the local Postgres).

```bash
cp .env.example .env          # then set ADMIN_PASSWORD (e.g. Admin@2026) and JWT_SECRET
npm install
npm run dev                   # starts Postgres (port 5434), the API (:4000) and Vite (:5173)
```

Open http://localhost:5173.

| Account | Username | Password |
|---|---|---|
| Admin | `admin` (`ADMIN_USERNAME`) | your `ADMIN_PASSWORD` |

The first start creates only the admin account, the school settings and the academy's classes.
There is no demo data. Add staff, then start enrolling students.

Useful scripts:

```bash
npm test             # fee engine unit tests
npm run typecheck    # TS checks for server + web
npm run build        # production build (web/dist + server/dist)
npm start            # run the production build
npm run db:down      # stop local Postgres
```

---

## Versions

The system numbers itself: when the server starts with code it has not run before, it takes the next number
(1.32, 1.33, …) and keeps the date in the table `releases` of the owner's database. A restart keeps the number.
It is shown at the bottom of the menu and in `/api/health`. In the phone app the app's own version (1.0.N, from the
Android build) is shown below it. Nothing has to be raised by hand.

---

## Deployment (Hostinger VPS + Coolify)

See **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** for the full step-by-step guide. Short version:

1. Push this repo to GitHub.
2. In Coolify, create a new resource from the GitHub repo and choose the **Docker Compose** build
   pack (it uses `docker-compose.yml`).
3. Set these environment variables: `POSTGRES_PASSWORD`, `JWT_SECRET` and `ADMIN_PASSWORD`.
4. Give the `app` service a domain on port 4000, e.g. `https://app.itqaanacademy.com:4000`. Coolify
   (Traefik) handles HTTPS.
5. Deploy, then check `https://<domain>/api/health`.

## API overview

All endpoints are under `/api`. Every request except `GET` needs the header
`X-Requested-With: itqaan`.

| Module | Endpoints |
|---|---|
| health | `GET /health` (also gives the running version) |
| auth | `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` · `POST /auth/change-password` |
| users | `GET/POST /users` · `PUT /users/:id` · `POST /users/:id/reset-password` |
| classes | `GET/POST /classes` · `PUT/DELETE /classes/:id` |
| students | `GET /students` · `GET/PUT /students/:id` · `PATCH /students/:id/status` · `POST /students/enroll` |
| fees | `POST /fees/quote` · `GET/PUT /fees/plans/:studentId` · `GET/POST /fees/invoices` · `GET /fees/invoices/:id` · `POST /fees/invoices/generate` · `POST /fees/invoices/:id/void` · `GET/POST /fees/payments` · `GET /fees/summary` |
| attendance | `GET/PUT /attendance/sheet` · `GET /attendance/overview` · `GET /attendance/student/:id` |
| dashboard | `GET /dashboard/summary` (admin, manager; open areas only) · `GET /dashboard/teacher` |
| staff | `GET/POST /staff` · `PUT /staff/:id` |
| guardians | `GET /guardians` · `GET /guardians/lookup?phone=` · `GET/PUT /guardians/:id` |
| expenses | `GET/POST /expenses` · `PUT /expenses/:id` · `POST /expenses/:id/void` · `GET/POST /expenses/payroll` · `GET /expenses/summary` |
| reports | `GET /reports/overview` · `/attendance` · `/payments` · `/balances` · `/roster` · `/health` · `/profit` |
| website | `GET/PUT /website` · `GET/POST /website/media` · `DELETE /website/media/:id` (permission `website.manage`) |
| public | `GET /public/website` · `GET /public/media/:id` (no sign-in, CORS open, for itqaanacademy.com) |
| settings | `GET /settings/public` · `GET /settings/app` · `GET /settings` · `PUT /settings/:key` · `/settings/enrollment-fields` CRUD |

Serving more than one school: see [docs/SCHOOLS.md](docs/SCHOOLS.md).
