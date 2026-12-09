# API Design - Register / Login

Base path: `/api/v1`. JSON only. Status: DESIGN (no code yet). Stack: TypeScript, PostgreSQL (Supabase). Open decisions are settled provisionally by the team and await owner confirmation (see system-design section 8). See `system-design.md` for flows and `table-design.md` for schema.

## Conventions

- Success: `{ "data": ... }`. Error: `{ "error": { "code": "STRING_CODE", "message": "human text", "details": [{ "field": "email", "message": "..." }] } }`.
- Auth header for protected routes: `Authorization: Bearer <accessToken>`.
- Access token: JWT HS256 (D9), 15 min. Refresh token: opaque random string, 30 days, rotated on every use (see system-design).
- Email is lower-cased and trimmed before use. Password: 8-72 bytes (bcrypt limit, D12 = bcryptjs).
- Validation failures return 422. Every auth failure on login returns the same message (no user enumeration).

## User object (returned everywhere)

```json
{ "id": "uuid", "email": "a@b.com", "displayName": "Ann", "avatarUrl": null, "emailVerified": false, "createdAt": "ISO-8601" }
```
`passwordHash` and token hashes are never returned.

## Token response

```json
{ "data": { "user": { }, "accessToken": "jwt", "expiresIn": 900, "refreshToken": "opaque" } }
```
D3 (decided): refreshToken is returned in the JSON body and sent back in the JSON body; no cookie.

## Endpoints

| # | Method | Path | Auth | Purpose |
|---|--------|------|------|---------|
| 1 | POST | /auth/register | none | Create local account |
| 2 | POST | /auth/login | none | Email + password login |
| 3 | POST | /auth/google | none | Login/register with Google |
| 4 | POST | /auth/refresh | refresh token | Rotate refresh, issue new access |
| 5 | POST | /auth/logout | refresh token | Revoke the refresh token (this device) |
| 6 | GET | /me | Bearer | Current user |
| 7 | GET | /health | none | Liveness |
| 8 | GET | /me/theme | Bearer | Current user's theme name |
| 9 | PUT | /me/theme | Bearer | Set current user's theme name |

### 1. POST /auth/register
Request: `{ "email": "a@b.com", "password": "min8chars", "displayName": "Ann" }` (displayName optional).
- 201 Token response (auto-login; no email verification yet, D6). The new user has `emailVerified=false`, so it cannot be auto-linked to a Google identity (see endpoint 3).
- 409 `EMAIL_TAKEN` - email exists (any provider). Accepts the enumeration trade-off for UX; see D7.
- 422 `VALIDATION_ERROR`.
- 429 `RATE_LIMITED`.

### 2. POST /auth/login
Request: `{ "email": "a@b.com", "password": "..." }`
- 200 Token response.
- 401 `INVALID_CREDENTIALS` - unknown email, wrong password, or account has no password (Google-only). Same body/timing for all (dummy hash compare when user missing).
- 423 `ACCOUNT_DISABLED` - `status != active`.
- 429 `RATE_LIMITED` (per IP and per email).

### 3. POST /auth/google
Request: `{ "idToken": "<Google ID token from client>" }`
Server verifies signature, `aud == GOOGLE_CLIENT_ID` (read from env), `iss`, `exp` with `google-auth-library`, then:
1. Identity (google, `sub`) exists -> login that user (check `status`).
2. Else if Google `email_verified` is false -> 403 `GOOGLE_EMAIL_NOT_VERIFIED` (nothing created or linked).
3. Else if a user with that email exists:
   - local `email_verified_at IS NULL` -> 409 `ACCOUNT_LINK_CONFLICT`. No identity is linked, no tokens issued (closes pre-registration takeover).
   - local `email_verified_at IS NOT NULL` -> link identity to that user, login (200).
4. Else create user (no password, `email_verified_at = now()`) + identity, login (201).
- 200 (existing/linked) or 201 (new user) Token response.
- 401 `INVALID_GOOGLE_TOKEN`.
- 403 `GOOGLE_EMAIL_NOT_VERIFIED`; 423 `ACCOUNT_DISABLED`.
- 409 `ACCOUNT_LINK_CONFLICT` - a local account with the same email exists and is not email-verified. Message tells the user to sign in with email + password. Consequence for now: there is no verify flow, so every locally registered email is unverified and can never be linked to Google until a verify feature (D6) exists.
D4 (decided): ID-token flow only; no server redirect/code flow.

### 4. POST /auth/refresh
Request: `{ "refreshToken": "opaque" }`.
- 200 Token response with a NEW refresh token; old one marked revoked.
- 401 `INVALID_REFRESH_TOKEN` - unknown, expired, or revoked.
- 401 `REFRESH_TOKEN_REUSED` - a revoked token was presented: the whole token family is revoked (theft signal).

### 5. POST /auth/logout
Request: `{ "refreshToken": "opaque" }`. Revokes its family. 204 always (idempotent).

### 6. GET /me
- 200 `{ "data": { user } }`.
- 401 `UNAUTHORIZED` (missing/invalid/expired access token).

### 8. GET /me/theme
- 200 `{ "data": { "theme": "dark" } }`; `theme` is `null` if the user never set one (frontend picks its default).
- 401 `UNAUTHORIZED`.

### 9. PUT /me/theme
Request: `{ "theme": "dark" }`. Theme NAME only (no server-side list of themes). Trimmed, 1-50 chars, must match `^[A-Za-z0-9][A-Za-z0-9_-]*$`; unknown extra fields rejected.
- 200 `{ "data": { "theme": "dark" } }` (the stored value).
- 422 `VALIDATION_ERROR` - empty, too long, or bad characters.
- 401 `UNAUTHORIZED`.
There is no way to reset to `null` (not designed).

## Error code summary

`VALIDATION_ERROR`(422) `EMAIL_TAKEN`(409) `INVALID_CREDENTIALS`(401) `ACCOUNT_DISABLED`(423) `INVALID_GOOGLE_TOKEN`(401) `GOOGLE_EMAIL_NOT_VERIFIED`(403) `ACCOUNT_LINK_CONFLICT`(409, unverified local email vs verified Google email) `INVALID_REFRESH_TOKEN`(401) `REFRESH_TOKEN_REUSED`(401) `UNAUTHORIZED`(401) `RATE_LIMITED`(429) `INTERNAL`(500).

## Out of scope (not designed)

Email verification, forgot/reset password, change password, MFA, roles/RBAC, account deletion, other OAuth providers. Hooks exist in the schema where cheap (`email_verified_at`, `status`). See decisions D6, D8.

## Agents (SKILL.md generator)

Endpoints `POST /agents` (201), `GET /agents` (summary with `sectionTypes`), `GET /agents/:id` (full + `skillMd`), `PUT /agents/:id` (full replace, 200; 409 on name clash), `DELETE /agents/:id` (204), `GET /agents/:id/skill` (download, fixed filename `SKILL.md`) are specified in `agents-design.md` (v2: name + multi-line description + ordered `sections` of `{type, body}`; no instructions/tools). All require auth; foreign ids -> 404. The agents route has a 128kb body limit (others 10kb). New error code: `AGENT_NAME_TAKEN`(409); `LIMIT_REACHED`(422) reused from finance.

## Goals: steps

Storage: the existing `goal_steps` child table; a sub-step is a row with `parent_step_id` set (one level only), for both goal types (`todo`, `steps`). All require auth; foreign goal ids -> 404. Every endpoint below returns the goal view.

- `POST /goals/:id/steps` `{ title, parentStepId? }` (201). `title` trimmed 1-80. No limit on the number of steps or sub-steps.
- `PUT /goals/:id/steps/:stepId` `{ title?, done? }` (at least one).
- `DELETE /goals/:id/steps/:stepId` (200).
- `PUT /goals/:id/steps/order` `{ stepIds, parentStepId? }`. Without `parentStepId`: reorders main steps, `steps` goals only (`todo` -> 422). With it: reorders that main step's sub-steps, both types; done states unchanged. `stepIds` must list every sibling exactly once (422 on `stepIds`); `parentStepId` must be a main step of this goal (422 on `parentStepId`). This route alone accepts a 1mb body (others 10kb), so one reorder fits about 26,800 ids; a larger body -> 413 `PAYLOAD_TOO_LARGE`.

Completion rules: toggling a main step sets all its sub-steps; adding, toggling or deleting a sub-step recomputes the parent (done = all sub-steps done; a parent left with none keeps its state). Progress counts main steps only. A `todo` goal's period reset unchecks all steps and sub-steps.

`done` (`todo` goals only, derived, not stored): true when the goal has at least one main step and every main step is done; false with zero steps. It reverses automatically when a step or sub-step is unticked or a new one is added, and is false after a period reset. There is no manual goal-level done toggle (`done` on `PUT /goals/:id` -> 422).

## Lyfta history

`POST /api/v1/lyfta/workouts` also saves every exercise per Bangkok day (`lyfta_exercise_days`). Re-fetching a day overwrites it. Nothing is deleted, so a workout removed in Lyfta stays here. Only this endpoint saves; `/days` and `/progress` do not.

`GET /api/v1/lyfta/history?from&to&exerciseId&name` (all optional, Bearer) -> `{data:{exercises:[{exerciseId,name,days:[{date,topWeight,bestSetReps,estimated1RM,volume,sets,setList:[{weight,reps,completed}]}]}]}}`. A day with no completed numeric set has only `date` and `setList`.

## Task board

`/api/v1/board/*` (projects, columns, custom fields, cards, move, one-time import; 128kb body limit) is specified in `board-design.md`. All routes require auth; foreign ids -> 404. Reuses `LIMIT_REACHED`(422).
