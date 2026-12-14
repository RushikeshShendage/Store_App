# Storewise Project Guidance

- Keep API routes in `server/index.ts`, database access parameterized through `mysql2`, and schema changes in `server/db/schema.sql`.
- Validate request bodies with the shared Zod schemas in `server/lib/validation.ts` and protect private routes with `server/lib/auth.ts` role middleware.
- Keep role-specific UI flows in `src/App.tsx` and shared visual rules in `src/App.css` and `src/index.css`.
- Never commit `.env` values. Use `.env.example` for local configuration documentation.
- Before completing changes, run `npm run lint` and `npm run build`.
