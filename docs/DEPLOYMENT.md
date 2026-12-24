# Deploying to Hostinger VPS with Coolify

The target server already runs **Coolify 4.x** with its Traefik proxy, and it already hosts the
ITQAAN website. This app is deployed as a separate Coolify resource with its own PostgreSQL, so
it doesn't touch anything that's already running.

---

## 0. Before you start

- A domain or subdomain for the system, for example `app.itqaanacademy.com`. Add a DNS **A
  record** pointing it to the VPS IP.
- Generate two secrets on your PC:
  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # → JWT_SECRET
  node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"  # → POSTGRES_PASSWORD
  ```

## 1. Push the code to GitHub

```bash
cd "itqaan kids system"
gh auth login                        # once, if not logged in
git init -b main
git add .
git commit -m "Itqaan Academy System v1"
gh repo create itqaan-kids-system --private --source=. --push
```

The repo should be **private**, because it's an internal school system.

## 2. Create the resource in Coolify

There are two supported options. **Option A** is the fastest. **Option B** gives you Coolify's
built-in scheduled database backups.

### Option A: everything in one Docker Compose resource

1. In Coolify, open your project and choose **+ New → Private Repository (with GitHub App)**. If
   the GitHub App isn't connected, use **Deploy Key**.
2. Select `itqaan-kids-system`, branch `main`.
3. Set the **Build Pack** to **Docker Compose**, with the compose file at `/docker-compose.yml`.
4. Under **Environment Variables**, set:

   | Variable | Value |
   |---|---|
   | `POSTGRES_PASSWORD` | *(generated above)* |
   | `JWT_SECRET` | *(generated above, at least 32 characters)* |
   | `ADMIN_USERNAME` | `admin` *(or your choice)* |
   | `ADMIN_PASSWORD` | a strong password, e.g. `Itqaan#2026-Admin` |
   | `ADMIN_FULL_NAME` | `Maryan — Maamulka` *(optional)* |

5. Under the services list, set the domain for the **`app`** service to
   `https://app.itqaanacademy.com:4000`. The `:4000` tells Coolify which container port to route
   to. Coolify issues the HTTPS certificate automatically.
6. Click **Deploy**. On first start the container runs the migrations, creates the admin account
   and the academy's classes. No demo data is ever created.
7. Check `https://app.itqaanacademy.com/api/health`. It should return `{"status":"ok","db":"up",…}`.

### Option B: Coolify-managed PostgreSQL plus a Dockerfile app (recommended for backups)

1. **+ New → Database → PostgreSQL 16.** Name it `itqaan-db`. Under **Backups**, enable a daily
   scheduled backup (S3 or local).
2. **+ New → Private Repository →** `itqaan-kids-system`, with the **Build Pack** set to
   **Dockerfile**. Set **Ports Exposes** to `4000`.
3. Environment variables: the same as in Option A, except replace `POSTGRES_*` with:
   `DATABASE_URL` = the database's **internal** connection URL, copied from the database page.
4. Set the domain to `https://app.itqaanacademy.com`, set the health check path to `/api/health`,
   and deploy.

## 3. After the first deploy

1. Sign in as `admin`.
2. **Settings → School Profile:** check the name, phones, address and school days. These are
   pre-filled from the website.
3. **Settings → Fee Defaults:** set your real tuition, bus and food amounts and the currency.
4. **Classes:** adjust classes, capacities and default tuition per class.
5. **Staff (Shaqaalaha):** add every employee with their monthly salary. Give teachers a login
   and assign their classes; with "require password change" on, they choose their own password at
   first sign-in. Cooks, drivers and other staff don't need a login.
6. Each month, pay salaries from **Lacagaha → Mushaarka**; record other costs under
   **Lacagaha → Qarashaadka**. Profit appears under **Faa'iidada** and in **Warbixinno**.

## 4. Updates

Push to `main` and Coolify redeploys, either automatically (enable **Auto Deploy**) or when you
click **Redeploy**. New SQL migrations apply on startup. The database volume persists across
deploys.

## 5. Backups and restore

- **Option B:** use Coolify's database **Backups** tab.
- **Option A:** run a manual or cron backup on the VPS:
  ```bash
  docker exec $(docker ps -qf "name=db-") pg_dump -U itqaan itqaan | gzip > /root/backups/itqaan-$(date +%F).sql.gz
  ```
  Restore with:
  ```bash
  gunzip -c itqaan-YYYY-MM-DD.sql.gz | docker exec -i <db-container> psql -U itqaan itqaan
  ```

## Troubleshooting

| Symptom | Fix |
|---|---|
| Container restarts with `JWT_SECRET must be set…` | Add `JWT_SECRET` (at least 32 characters) in Coolify |
| `/api/health` returns 503 `db: down` | Check `DATABASE_URL`, or that the `db` service is healthy |
| Login works but you're immediately signed out | Open the site over **https** (cookies are Secure behind HTTPS) |
| Forgot the admin password and no other admin exists | In Coolify, open the `app` container's **Terminal** and run `node server/dist/index.js reset-password admin 'Temp#Pass2026'`. Sign in with that password; you'll be asked to set a new one. |
| Wrong "today" | The server uses `TZ=Africa/Mogadishu`. Don't override it. |
