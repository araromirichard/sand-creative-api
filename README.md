# Sand Creative — API

Express + TypeScript REST API for the Sand Creative website and back office.
Postgres via **Drizzle ORM**. PDF quotations/invoices rendered with Puppeteer.
Transactional email via Resend. Media via Cloudinary (signed direct uploads).

## Stack

| Concern      | Choice                                    |
| ------------ | ----------------------------------------- |
| Runtime      | Node 20+, ESM, Express 4                  |
| DB           | PostgreSQL 16 + Drizzle ORM / drizzle-kit |
| Auth         | Email + bcrypt, JWT in httpOnly cookie    |
| Validation   | Zod (`middleware/validate.ts`)            |
| PDF          | Puppeteer + HTML template                 |
| Email        | Resend (`lib/email.ts`)                   |
| Media        | Cloudinary signed uploads                 |
| Host         | Render (`render.yaml` blueprint)          |

## Local setup

```bash
cp .env.example .env          # then set JWT_SECRET (openssl rand -base64 48)
npm install
docker compose up -d          # Postgres on :5432
npm run db:generate           # (already committed — only after schema edits)
npm run db:migrate
npm run db:seed               # admin user + sample projects/quotation
npm run dev                   # http://localhost:4000
```

Seed admin defaults to `admin@sandcreative.co` / `ChangeMe_2026!` (override in `.env`).

## Scripts

| Script               | Does                                    |
| -------------------- | --------------------------------------- |
| `npm run dev`        | tsx watch server                        |
| `npm run build`      | `tsc` → `dist/`                         |
| `npm run start`      | run `dist/index.js`                     |
| `npm run db:generate`| generate SQL migration from schema      |
| `npm run db:migrate` | apply migrations                        |
| `npm run db:push`    | push schema without a migration (dev)   |
| `npm run db:seed`    | seed baseline data                      |
| `npm run db:studio`  | Drizzle Studio                          |

## API surface

### Public (`/api`)
```
GET  /projects?category=&featured=&status=&sort=&page=&pageSize=&q=
GET  /projects/categories
GET  /projects/:slug
GET  /promotions/active
GET  /clients
POST /enquiries              # rate-limited, honeypot, emails a notification
POST /auth/login  ·  POST /auth/logout  ·  GET /auth/me
```

### Admin (`/api/admin`, cookie auth)
```
GET  /dashboard/overview
CRUD /projects        + /:id/images, /reorder, /bulk
GET  /enquiries       + /:id, PATCH /:id, POST /:id/reply
CRUD /promotions
CRUD /clients
CRUD /quotations      + /:id/pdf?download=0|1, /:id/send, /:id/convert-to-invoice, /next-number
CRUD /invoices        + /:id/pdf, /:id/send, /:id/payments, /:id/status, /next-number
POST /media/sign      # Cloudinary signed upload payload
```

## Deploy (Render)

Push to GitHub, then in Render: **New → Blueprint** and select this repo.
`render.yaml` provisions the web service + a Postgres instance and runs
`db:migrate` on every deploy. Set the `sync: false` env vars in the dashboard
(`WEB_ORIGINS`, `RESEND_API_KEY`, Cloudinary keys, `SEED_ADMIN_*`, etc.).
Run `npm run db:seed` once from the Render shell after the first deploy.

## Notes

- Quotation/invoice **numbers** are editable free text with a smart default
  (`SCS/<CLIENTCODE>-<NN>/<MM>.<YYYY>`); the counter is per-kind, per-year.
- The PDF template (`src/templates/document.ts`) is a faithful rebuild of the
  client's existing quotation layout and is used for both on-screen preview
  (`?download=0`) and download (`?download=1`).
- Without `RESEND_API_KEY` / Cloudinary keys the API still runs — email sends
  are logged and skipped, media-sign returns `503 MEDIA_NOT_CONFIGURED`.
