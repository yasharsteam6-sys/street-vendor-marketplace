# بازارچه خیابانی — Street Vendor Marketplace

Multi-vendor marketplace for local street vendors. Node.js/Express API with a
SQLite database and a Persian (RTL) frontend, GPS store locations on a MapLibre
map, a customer cart/checkout flow, a vendor dashboard and an admin
management center.

## Stack

- **Runtime**: Node.js (Express 5)
- **Database**: SQLite via better-sqlite3 (WAL mode, foreign keys on)
- **Auth**: JWT (`customer`, `vendor`, `admin` roles) + bcrypt password hashing
- **Frontend**: vanilla JS, Persian RTL UI, MapLibre GL + Geoapify tiles
- **Tests**: Playwright (browser) + standalone Node HTTP suites

## Getting started

```bash
# install dependencies
npm install

# copy the environment template and fill in your keys
cp .env.example .env

# initialize the database schema (idempotent)
node init-db.js

# start the server
npm start
```

The app runs on http://localhost:3000.

The server also applies additive migrations on boot (`src/migrations.js`), so an
existing database is brought up to date without losing data.

## Demo data

```bash
# Persian fake data (stores + products), idempotent
node scripts/seed-persian-data.js

# status / purge
node scripts/seed-persian-data.js --status
node scripts/seed-persian-data.js --purge

# legacy English demo seed (optional)
node scripts/seed-demo-data.js
```

Seeded rows use the email domain `@persian.seed.local` so they can be
identified and removed without touching real user data.

## Default accounts (development seed)

| Role | Email | Password |
| ---- | ----- | -------- |
| Admin | admin@example.com | password123 |
| Persian seed vendor | store*@persian.seed.local | PersianSeed!1234 |

## Testing

```bash
# Playwright browser suite (starts its own server on port 3100)
npx playwright test

# standalone HTTP suites (isolated throwaway SQLite files)
node tests/vendor-approval-lifecycle.spec.js
node tests/vendor-product-crud.spec.js
node tests/admin-lifecycle.spec.js
```

## Project layout

```
src/
  index.js            express app entry
  db.js               data access layer
  migrations.js       additive, idempotent schema migrations
  routes/             auth, customer, vendor, checkout, admin
  middleware/auth.js  JWT + role/approval middleware
public/               Persian RTL frontend
scripts/              seed scripts
tests/                Playwright + Node HTTP test suites
```

## Security notes

- `.env` is gitignored; never commit real keys.
- Passwords are bcrypt-hashed; auth is JWT-based with role checks.
- Vendor product writes enforce ownership (`WHERE vendor_id = ?`) in SQL.
- The audit log is append-only and strips secrets/coordinates from snapshots.
