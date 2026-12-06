# System Document - Register / Login Backend

Stack: Node.js + ExpressJS + TypeScript + PostgreSQL (Supabase, `pg`) + JWT HS256. Google sign-in via Google ID token. Status: DESIGN only; `backend/` has no code. Companion docs: `api-design.md`, `table-design.md`.

## 1. Scope

In: email+password register/login, Google sign-in, JWT access + rotating refresh tokens, logout, `/me`, rate limiting, input validation.
Out: email verification, password reset, MFA, RBAC, other providers (see open decisions).

## 2. Project layout (TypeScript, D14)

```
backend/
  src/
    app.ts            express app (helmet, cors, json limit, routes, error handler); exported for supertest
    server.ts         listen
    config/env.ts     loads + validates env vars, fails fast if missing
    db/pool.ts        pg Pool (DATABASE_URL, app_user)
    db/migrate.ts     migration runner (MIGRATION_DATABASE_URL)
    routes/auth.routes.ts, me.routes.ts
    controllers/      thin: parse, call service, respond
    services/         auth.service.ts, token.service.ts, google.service.ts (verifyIdToken wrapper, mockable)
    repositories/     users.repo.ts, identities.repo.ts, refreshTokens.repo.ts (all SQL here)
    middleware/       authenticate.ts, validate.ts, rateLimit.ts, errorHandler.ts
    utils/            AppError.ts, hash helpers
  migrations/         001_init.sql, 002_*.sql (plain SQL, numeric order, no secrets)
  tests/              *.test.ts (vitest + supertest)
  docs/
  package.json  tsconfig.json  vitest.config.ts
  .env.example       names only, no values
  .gitignore         must contain .env
```
Layering: route -> controller -> service -> repository. SQL only in repositories.

`package.json` scripts: `build` = `tsc -p tsconfig.json` (outDir `dist`); `dev` = `tsx watch src/server.ts`; `start` = `node dist/server.js`; `test` = `vitest run`; `migrate` = `tsx src/db/migrate.ts` (or `node dist/db/migrate.js` in prod).
`tsconfig`: `strict: true`, target ES2022, module NodeNext, `outDir: dist`, `rootDir: src`, `esModuleInterop`.
Dependencies: express, pg, jsonwebtoken (HS256 pinned), bcryptjs, google-auth-library, helmet, cors, express-rate-limit, zod. Dev: typescript, tsx, vitest, supertest, @types/*.
Test runner: vitest + supertest.

## 3. Environment variables (no secrets in code)

| Name | Purpose | Notes |
|------|---------|-------|
| NODE_ENV | development/production | |
| PORT | listen port | |
| DATABASE_URL | Postgres connection string for role `app_user` (DML only) | Supabase; password only here |
| MIGRATION_DATABASE_URL | privileged role, used only by `npm run migrate` | never set in the app runtime |
| JWT_ACCESS_SECRET | signs access JWT (HS256, D9) | >= 32 random bytes |
| JWT_ACCESS_TTL | e.g. `15m` | |
| REFRESH_TOKEN_TTL_DAYS | e.g. `30` | |
| GOOGLE_CLIENT_ID | audience check for Google ID token | D10: no value yet; required at boot only outside tests; tests mock verification |
| CORS_ORIGINS | comma-separated allowed origins | |
| BCRYPT_COST | e.g. 12 | bcryptjs (pure JS, no native build on Windows); CPU cost is higher than native, tune to ~250 ms |

`config/env.js` validates presence/format at boot and exits if invalid. `.env.example` lists names only. Production secrets come from the host's secret store.

## 4. Flows

### Register
validate -> lower-case email -> hash password (bcryptjs cost >= 12) -> INSERT user with `email_verified_at = NULL` (catch unique violation -> 409) -> issue tokens.

### Login
validate -> find user by email -> compare hash (dummy compare if user/password missing, to equalize timing) -> check status -> issue tokens. Rate-limit: per IP and per email (e.g. 5 failures / 15 min).

### Google login (ID-token flow, D4)
Client obtains Google ID token -> `POST /auth/google` -> server verifies with `google-auth-library` `verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID })` (wrapped in `google.service.ts` so tests mock it) -> `sub` is the identity key. One DB transaction, decision order:
1. identity (google, `sub`) exists -> login (check `status`).
2. Google `email_verified` false -> 403 `GOOGLE_EMAIL_NOT_VERIFIED`.
3. user with same email exists:
   - `email_verified_at IS NULL` -> 409 `ACCOUNT_LINK_CONFLICT`; no link, no login, nothing written.
   - `email_verified_at IS NOT NULL` -> insert identity, login.
4. else create user (`email_verified_at = now()`, no password) + identity, login.

Effects (D5/D6): since there is no verify flow, every local-register user is unverified, so a Google login with the same email always gets 409 until a verify feature ships. An attacker who pre-registers a victim's email gets no access via the victim's Google login, and the victim cannot be linked into the attacker's account. Residual cost: the victim is blocked from Google sign-in with that email (availability only); the fix is the D6 verify flow (verified owner can then link; an unverified squatter row could be reclaimed). Reverse case: a Google-created user's email makes later local register return 409 `EMAIL_TAKEN`.

### Tokens
- Access JWT claims: `sub` (user id), `iat`, `exp`, `iss`; no PII, no roles yet. Algorithm pinned in verify options (reject `none`/alg switching).
- Refresh token: 32+ random bytes (crypto), base64url; only SHA-256 hash stored. On `/auth/refresh`: look up by hash; if valid -> revoke it, insert a new one in same `family_id`, return both new tokens (single transaction). If a revoked token is presented -> revoke the whole family and return 401 (reuse detection).
- Logout revokes the family. Disabling a user (`status`) blocks login and refresh; existing access tokens live out their <=15 min TTL (accepted trade-off; no per-request DB hit).

## 5. Security checklist

- Passwords: never logged, never returned; max length enforced before hashing.
- Generic login error + timing equalization; rate limiting on register/login/google/refresh.
- `helmet`, strict CORS allow-list, JSON body limit (e.g. 10kb), trust-proxy configured correctly for IP rate limits.
- Parameterized queries only (`pg`); app connects as `app_user` (DML on the 3 tables only, no DDL; password set out-of-band, never in migration files or repo). Migration runner uses a separate env-only URL and never logs it.
- Always HTTPS in production; HSTS via helmet.
- Refresh token travels in the JSON body (D3): no cookie, so no CSRF on `/auth/refresh`; client must store it securely.
- Account linking only when Google reports `email_verified=true` AND the local user's `email_verified_at` is NOT NULL; otherwise 409 (closes pre-registration takeover; D5/D6).
- Log auth events (login ok/fail, link, reuse detected) without secrets/tokens.
- Periodic cleanup job deleting expired refresh tokens.

## 6. Non-functional

Stateless API (JWT) -> horizontally scalable; DB pool sized per instance; rate-limit store must be shared (Redis) once running >1 instance (D11). Hashing cost is the main CPU hotspot at login (bcryptjs is pure JS, so it blocks the event loop more than native bcrypt; keep cost ~10-12, consider native `bcrypt` or a worker if load grows).

## 7. Testing plan (when implemented)

Vitest + supertest against a test DB (migrations applied). Google verification is mocked (`google.service` stubbed; no real GOOGLE_CLIENT_ID needed).
Unit: token service (HS256 only, `none`/other alg rejected), password helper (72-byte limit).
Integration: register dup email; login wrong/unknown/Google-only; refresh rotation + reuse detection; `/me` with expired/forged token; rate limit.
Google linking cases (required):
1. Unknown email + verified Google -> 201, user created with `email_verified_at` set, identity row.
2. Existing identity (`sub`) -> 200 login, no new rows.
3. Local user, `email_verified_at` NULL, Google verified same email -> 409 `ACCOUNT_LINK_CONFLICT`; no identity row, no refresh token row, no tokens in body.
4. Local user with `email_verified_at` set (set directly in DB), Google verified same email -> 200, identity linked, same user id.
5. Google `email_verified=false` -> 403, nothing written (also with matching local email).
6. Invalid/expired/wrong-aud token (mock throws) -> 401 `INVALID_GOOGLE_TOKEN`.
7. Pre-registration attack: register victim@x.com with password, then Google login as victim@x.com -> 409; attacker's password login still works but no Google identity is attached to that user.
8. Disabled user via existing identity -> 423.
9. Google-created user then local register same email -> 409 `EMAIL_TAKEN`; password login for Google-only user -> 401.
10. Concurrent same-`sub` first logins -> one user/identity (unique constraint, no 500).

## 8. Decisions

All values below are provisional choices made by the team and await owner confirmation. Change = update all three docs.

| ID | Decision | Chosen (provisional) | Status / note |
|----|----------|----------------------|---------------|
| D1 | SQL database | PostgreSQL on Supabase | Decided, awaiting owner confirm |
| D2 | Data access / migrations | `pg` parameterized + plain numbered `.sql` migrations + own runner | Decided, awaiting owner confirm |
| D3 | Refresh token transport | JSON body | Decided, awaiting owner confirm |
| D4 | Google flow | ID-token POST (`/auth/google`) | Decided, awaiting owner confirm |
| D5 | Link Google to existing local email | Only if local `email_verified_at` NOT NULL; else 409 `ACCOUNT_LINK_CONFLICT` | Decided, awaiting owner confirm (security-critical) |
| D6 | Email verification for local sign-up | None for now; `email_verified_at` stays NULL for local users | Decided; verify flow is future work and unlocks linking |
| D7 | Register 409 reveals existing emails | Accepted | Revisit with D6 |
| D8 | Forgot/reset password, MFA, roles | Out of scope | Decided |
| D9 | JWT signing | HS256 | Decided, awaiting owner confirm |
| D10 | Google credentials | `GOOGLE_CLIENT_ID` from env; no value yet; tests mock verification | Owner must create it in Google Cloud Console; never hard-code |
| D11 | Rate-limit store | In-memory (single instance) | Redis when >1 instance |
| D12 | Password hash | bcryptjs (pure JS, no native build on Windows), 72-byte cap | Decided, awaiting owner confirm |
| D13 | Token lifetimes | access 15m / refresh 30d | Assumed, awaiting owner confirm |
| D14 | Language | TypeScript | Decided, awaiting owner confirm |

## Agents feature

Users store agent inputs in the `agents` table: skill name, multi-line description and an ordered JSONB array `sections` of `{type, body}` (type from the fixed set Role, Purpose, Description, Rules, Verification, Steps, Examples, Notes, each at most once). `SKILL.md` is rendered on read by a pure function: `name`/`description` are JSON-quoted YAML scalars (injection-safe, newlines escaped), each section becomes `## <Type>` plus its verbatim Markdown body; returned inline (`skillMd`) or as a `SKILL.md` download. Agents can be edited (`PUT`, full replace). `/api/v1/agents` gets its own `express.json({limit:'128kb'})` registered before the global 10kb parser; all other routes keep 10kb. Schema revision via migrations `007` (sections) and `008` (UPDATE grant). Full design: `agents-design.md`.
