# ✦ Light Bearers — Picnic Registration & Management Portal

A modern, fully-automated registration portal for the **Light Bearers Members' Picnic
Hangout**. Registration is **free** — participants fill a short form, are auto-assigned to a
balanced group, and instantly get a unique reference plus a scannable QR check-in code.
Administrators manage records, check attendees in at the venue, and export the data.

Built as a real full-stack app with a functional backend and database — not a static page.

---

## ✨ Features

| Area | What it does |
|------|--------------|
| **Simple registration** | Short, validated form: name, email, WhatsApp, gender, and an optional worker → department field. Duplicate-email prevention. **No payment.** |
| **Auto group allocation** | Every registrant is automatically placed in the **least-full** group (Lighters / Bearers / Anchors / Trailblazers) with cryptographic random tie-breaking — balanced and unpredictable, and it scales automatically. |
| **Reference + QR** | Unique `LBYY-XXXXX` reference per participant, plus a scannable QR encoding a secure verification token (no PII). Downloadable, emailed, printable, used for venue check-in. |
| **Confirmation email** | Automatic registration confirmation via **Resend** (reference, group, QR), with a delivery log and retries. |
| **Admin dashboard** | Secure login (JWT, bcrypt), role-based access, live stats, search/filter/sort/paginate, participant detail & edit, group stats, check-in, notification log, audit log, settings, admin management. |
| **Check-in** | Scan a participant's QR with any phone camera → opens their check-in page; or look up by reference / use the in-dashboard scanner. |
| **Exports** | One-click **Excel (.xlsx)**, **CSV**, and **PDF** exports that respect the active filters. |

---

## 🧱 Tech stack

- **Backend:** Node.js + Express
- **Database:** PostgreSQL via **Prisma ORM** — serverless-friendly (no persistent disk needed).
- **Package manager:** **pnpm**
- **Auth:** JWT (httpOnly cookie), `bcryptjs`, role-based access control.
- **Security:** Helmet (CSP), rate limiting, server-side validation, audit logs.
- **Email:** [Resend](https://resend.com) (HTTP API), with a console fallback for local dev.
- **QR:** `qrcode`. **Exports:** `exceljs`, `pdfkit`, native CSV.
- **Frontend:** framework-free, responsive HTML/CSS/JS (deep navy + gold luxury design system).

---

## 🚀 Quick start

> Requires **Node.js 22**, **pnpm**, and a **PostgreSQL** database (e.g. a free
> [Neon](https://neon.tech) or [Supabase](https://supabase.com) project).

```bash
pnpm install                 # installs deps + generates the Prisma client
cp .env.example .env         # set DATABASE_URL (+ JWT_SECRET, admin, Resend…)
pnpm db:push                 # create the tables from the Prisma schema
pnpm start                   # http://localhost:4000  (admin at /admin)
```

A **bootstrap admin** is created on first run from `ADMIN_EMAIL` / `ADMIN_PASSWORD` —
log in and change the password. Dev reload: `pnpm dev`. Inspect data: `pnpm db:studio`.

> No Postgres handy? Set `DATABASE_URL="file:./prisma/dev.db"` and change the datasource
> `provider` to `sqlite` in `prisma/schema.prisma`, then `pnpm db:push`.

---

## ⚙️ Configuration (`.env`)

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | **Required.** PostgreSQL connection string. |
| `PUBLIC_BASE_URL` | Public site URL (QR codes, emails, check-in links). Auto-detected on Vercel/Render. |
| `JWT_SECRET` | Admin-session secret — set a long random value in production. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Bootstrap superadmin (first run). |
| `EVENT_NAME` | Event title shown across the portal. |
| `GROUPS` | Comma-separated group names (default: Lighters,Bearers,Anchors,Trailblazers). |
| `RESEND_API_KEY` | Resend API key — blank = console mode (emails logged, not sent). |
| `MAIL_FROM` | "From" address (domain verified in Resend; `onboarding@resend.dev` for testing). |

---

## 👥 Admin roles

| Role | Capabilities |
|------|--------------|
| **superadmin** | Everything, plus settings, admin management, and the audit log. |
| **admin** | Manage & edit participants, check-in, exports, retry emails. |
| **verifier** | Check participants in. |

Add admins from **Settings → Administrators** (superadmin), or the CLI:

```bash
node src/scripts/seedAdmin.js someone@example.com "Their Name" "StrongPassword" admin
```

---

## 🔄 Participant journey

1. Visit the portal and complete the short form.
2. The system validates input, auto-assigns a balanced group, and generates a unique reference.
3. The confirmation page shows the reference, group, and QR code; a confirmation email is sent.
4. At the venue, the participant presents their QR code and staff scan it to check them in.

Participants can return any time via **Find my ticket** (reference + email) or their emailed link.

---

## 🛠️ Operations

- **Schema:** `prisma/schema.prisma`. Apply with `pnpm db:push` (sync) or migrations
  (`pnpm prisma migrate dev` locally, `pnpm db:migrate` to deploy).
- **Backups:** handled by your Postgres provider, or `pg_dump "$DATABASE_URL"`.
- **Reset for a new event:** `pnpm prisma migrate reset` (or drop/recreate the DB).

---

## ☁️ Deployment

The app is serverless-friendly (Postgres, no disk writes). Set these env vars on any host:
`DATABASE_URL`, `JWT_SECRET`, `PUBLIC_BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`,
`RESEND_API_KEY`, `MAIL_FROM`. Run `pnpm prisma db:push` (or migrate) against the prod DB once.

- **Vercel** — `vercel.json` + `api/index.js` are included; the Express app is served as a
  serverless function (all routes rewritten to it, `public/**` bundled). Set the env vars in the
  Vercel dashboard, and point `DATABASE_URL` at a **pooled** Postgres URL (e.g. Neon pooler).
- **Render** — `render.yaml` provisions a Postgres database + web service (one-click Blueprint).
- **Docker / Railway / Fly.io / VPS** — a `Dockerfile` is included (Node 22 + pnpm + Prisma).

---

## 📡 API overview

Public: `GET /api/config`, `GET /api/counters`, `POST /api/register`, `POST /api/lookup`,
`GET /api/ticket/:token`, `GET /api/qr/:token.png`

Auth: `POST /api/auth/login|logout`, `GET /api/auth/me`, `POST /api/auth/change-password`

Admin (cookie-auth, role-gated): `GET /api/admin/stats`, `GET/PATCH /api/admin/participants[/:id]`,
`POST /api/admin/participants/:id/checkin|undo-checkin`, `GET/POST /api/admin/verify/:token[...]`,
`GET /api/admin/groups|notifications|audit`, `GET /api/admin/export?format=xlsx|csv|pdf`,
`GET/POST /api/admin/settings`, `GET/POST /api/admin/admins`.

---

## 📁 Project structure

```
lightBearers/
├── server.js                 # long-running entry (Render/Docker/local)
├── api/index.js              # Vercel serverless entry (exports the Express app)
├── vercel.json  render.yaml  Dockerfile
├── prisma/schema.prisma      # Postgres data model (Prisma)
├── src/
│   ├── config.js  app.js
│   ├── db/                   # Prisma client + settings/bootstrap helpers
│   ├── middleware/           # auth, security, validation
│   ├── routes/               # public, auth, admin
│   ├── services/             # registration, groups, participants, stats,
│   │                         # email, settings, notifications, audit, export, admins
│   ├── scripts/seedAdmin.js
│   └── utils/
└── public/                   # frontend (landing, ticket, find, verify, admin SPA)
```

---

## 🧪 Correctness under load

- **Balanced group allocation** is decided inside a **Serializable** Prisma transaction
  (`src/services/registration.js`): read group counts → pick least-full → insert. Postgres
  aborts conflicting concurrent transactions and the service retries, so groups stay balanced.
- **Reference numbers** are unique by DB constraint, regenerated on the (astronomically rare) collision.
- **Duplicate registrations** are blocked by a `UNIQUE` email constraint (checked in-tx).

---

Built with care for the Light Bearers community. ✦
