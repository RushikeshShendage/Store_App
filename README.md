# Storewise

A full-stack store ratings platform with a single login and role-specific experiences for system administrators, customers, and store owners.

## Stack

- React 19, TypeScript, Vite, and Lucide icons
- Express 5 API with TypeScript
- MySQL 8+, using parameterized SQL through `mysql2`
- JWT sessions, bcrypt password hashes, and Zod request validation

## Run locally

Requirements: Node.js 20.19+ (or 22.12+) and a running MySQL 8+ server.

1. Install packages:

   ```powershell
   npm install
   ```

2. In MySQL Workbench, make sure the `storewise` database exists. The app connects to the local MySQL server as `root` by default.

3. Copy `.env.example` to `.env`, then set `MYSQL_PASSWORD` to your local MySQL root password. Do not commit `.env`. Replace `JWT_SECRET` with a long random value before using the app beyond local development.

4. Create the database tables and seed the first administrator:

   ```powershell
   npm run db:migrate
   npm run db:seed
   ```

5. Start both the Express API and Vite frontend:

   ```powershell
   npm run dev
   ```

   Open http://localhost:5173. Vite proxies `/api` requests to the API at http://localhost:4000.

Seed administrator defaults: `admin@storewise.local` / `AdminPass!23`. Set `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NAME`, and `SEED_ADMIN_PASSWORD` in `.env` before running the seed command to customize them.

## Roles and workflows

- **System administrator:** review platform totals; search, filter, and sort people and stores; create customer, administrator, and store-owner accounts; add stores and optionally assign a store owner.
- **Customer:** register or sign in; search stores by name or address; submit or update a 1–5 rating.
- **Store owner:** review their store's average rating and customer submissions.
- **All signed-in users:** change their password and sign out.

Public signup always creates a normal customer. Administrators create elevated roles. Store owner accounts need an assigned store to see a dashboard.

## Validation and data model

Names are 20–60 characters for user accounts; addresses are limited to 400 characters; passwords are 8–16 characters and require an uppercase character and a special character. Emails are validated and normalized to lowercase. Store names are 1–60 characters. Scores are limited to integers from 1 to 5.

`server/db/schema.sql` creates normalized `users`, `stores`, and `ratings` tables in MySQL. Foreign keys, unique email addresses, a unique owner assignment, a unique `(user_id, store_id)` rating constraint, score checks, and listing indexes are enforced by MySQL. Re-running `npm run db:migrate` is safe for the current schema.

## Commands

- `npm run dev` starts the API and frontend together.
- `npm run build` type-checks and builds both frontend and server.
- `npm run lint` runs Oxlint.
- `npm run db:migrate` applies the SQL schema.
- `npm run db:seed` inserts the local administrator if it does not already exist.
