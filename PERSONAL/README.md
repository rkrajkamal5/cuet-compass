# PERSONAL DEPLOYMENT & CREDENTIAL MANAGEMENT GUIDE

> **SECURITY RULE:** Never store real passwords, database URLs with credentials, API keys, or session secrets in this file or in Git. All secrets must live only in `.env` (gitignored locally) or your hosting provider's Secret / Environment Variables dashboard.

---

## 1. Hosting & Database Provider Plan

- **Recommended Hosting Provider (Web App + Node.js API):** **Render** (Web Service, Node.js runtime) or **Railway**.
- **Recommended Production Database Provider:** **Neon** (Managed Serverless PostgreSQL), **Supabase** (PostgreSQL), or **Render PostgreSQL** (`DB_CLIENT=postgres`).
  - *Local Development Default:* Built-in **SQLite** (`DB_CLIENT=sqlite`) stored at `database/data/cuet_compass.sqlite` (zero external credentials required).
  - *MySQL 8 Option:* Supported via `DB_CLIENT=mysql` (`database/schemas/schema.mysql.sql`).
- **Project Deployment URL:** `<TO BE FILLED AFTER PUBLIC DEPLOYMENT APPROVAL — e.g. https://cuet-compass.onrender.com>`

---

## 2. Database Connection Setup

1. **Local SQLite (Default):**
   - Set `DB_CLIENT=sqlite` and `SQLITE_PATH=./database/data/cuet_compass.sqlite` in `.env`.
   - Run `npm run db:init` (or `npm start`, which runs `initializeDatabase()` automatically).
2. **Production PostgreSQL (Neon / Supabase / Render):**
   - Provision a PostgreSQL instance in your chosen provider.
   - Copy the SSL connection URI into `DATABASE_URL` in the hosting dashboard.
   - Set `DB_CLIENT=postgres`.
   - Run `npm run db:init` once (or let `server.js` initialize on startup) to create tables from `database/schemas/schema.postgres.sql` and seed initial records.

---

## 3. API & External Data Services

- **Internal REST API:** Served on the same origin under `/api/*` (no external paid APIs required).
- **Optional Open Government Data (OGD) API (`data.gov.in`):**
  - If you register a free API key at `https://data.gov.in/` for AISHE institution catalogs, configure `DATA_GOV_API_KEY` in `.env` / hosting secrets.

---

## 4. Environment Variables & Where They Are Configured

- **Local Development:** `D:\College\.env` (copied from `.env.example`; ignored by `.gitignore`).
- **Production (Render / Railway):** Configured in **Service Settings -> Environment -> Secret Files / Environment Variables**.

| Variable | Purpose | Required in Production? |
| :--- | :--- | :--- |
| `NODE_ENV` | Set to `production` | Yes |
| `PORT` | Server port (Render injects automatically) | Auto / 3000 |
| `CORS_ORIGIN` | Allowed origin URL (e.g. `https://your-app.onrender.com`) | Yes |
| `DB_CLIENT` | `postgres`, `mysql`, or `sqlite` | Yes (`postgres` recommended) |
| `DATABASE_URL` | PostgreSQL connection string (when `DB_CLIENT=postgres`) | Yes (for Postgres) |
| `SESSION_SECRET` | Random 64+ char hex secret for signing admin session cookies | Yes |
| `ADMIN_EMAIL` | Administrator login email | Yes |
| `ADMIN_PASSWORD` | Initial administrator password (used on first DB bootstrap) | Yes |
| `DATA_GOV_API_KEY` | Optional OGD AISHE dataset API key | Optional |

---

## 5. How to Rotate or Update Credentials

1. **Rotate `SESSION_SECRET`:**
   - Generate a new random 64-character hex string (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   - Update `SESSION_SECRET` in the hosting dashboard and redeploy. All existing admin cookies are immediately invalidated.
2. **Rotate `ADMIN_PASSWORD`:**
   - Update `ADMIN_PASSWORD` in `.env` / hosting secrets, or update the hash in the `admins` table using `src/middleware/auth.js` (`hashPassword`).
3. **Rotate Database Credentials:**
   - Rotate the database user password inside Neon / Supabase / Render Postgres, update `DATABASE_URL` in the hosting environment, and restart the service.

---

## 6. Public Deployment Checklist (Approval Required Before Publishing)

1. Confirm which hosting provider account (Render / Railway / Neon) you want to authorize.
2. Create the production database and set `DB_CLIENT=postgres` + `DATABASE_URL`.
3. Set `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `CORS_ORIGIN` in the provider dashboard.
4. Deploy using `npm install` (build) and `npm start` (start command).
5. Verify `/api/health`, `/colleges.html`, `/predictor.html`, and `/admin.html` over the live HTTPS URL.
