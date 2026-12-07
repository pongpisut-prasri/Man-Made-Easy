# Lyfta Import Design (workout log per day + per-exercise progress)

Status: DESIGN only. Conventions as in `api-design.md` (base `/api/v1`, `{data}` / `{error}`, `authenticate`, zod `validate`, `AppError`). Auth design untouched. No scraping, no unofficial endpoints, no Lyfta credentials requested or created by the design work.

## 1. Research: what Lyfta officially offers

Researched 2026-12-06 with WebFetch/WebSearch of lyfta.app pages only.

| Source | What it says |
|--------|--------------|
| https://my.lyfta.app/community/api (official "API Access" page) | Personal API base `https://my.lyfta.app/api/v1/`; sandbox (no auth) `https://my.lyfta.app/api/sandbox/v1/`. Auth `Authorization: Bearer YOUR_API_KEY`. Key: sign in at my.lyfta.app, open community/api, generate; "shown once", "generating a new key revokes the previous one". `GET /api/v1/workouts` returns the signed-in user's workouts, optional `from`/`to` UTC dates `YYYY-MM-DD`. Free tier limit 60 req/min and 5,000 req/day. "Personal API keys are free for signed-in users"; no paid plan needed for read. OAuth endpoints (authorize/token/consent) exist; only scope `training:read` (read-only, completed workouts). MCP connector `https://api.lyftadev.com/v2/mcp` for AI agents (not for backend use). |
| https://my.lyfta.app/openapi.json (official OpenAPI spec) | `GET /api/v1/workouts` params `limit` (1-100, default 10), `page`, `from`/`to` (inclusive, "UTC calendar days on `timeline_time`", 400 if from > to), `client_id` (coach only). Schemas: WorkoutList `{status,count,total_records,total_pages,current_page,limit,sandbox,workouts[]}`; Workout `{id,title,body_weight,workout_perform_date,total_volume,totalLiftedWeight,user{username},exercises[]}`; WorkoutExercise `{exercise_id, excercise_name, exercise_type, sets[]}` (note: the spec says the double-c spelling `excercise_name` is the live field name and must be used as is); WorkoutSet `{id, weight, reps, set_type_id, is_completed}` (strings except `is_completed` boolean). Also lists `GET /workouts/summary` (limit up to 1000), `GET /exercises`, `/exercises/library`, `/exercises/progress` (no parameters or response schema defined), `/schedule`, `/me`, `/profile`, collections/templates (POST = API key only). |
| https://my.lyfta.app/api/sandbox/v1/workouts (official sample data) | Same shape; example set `{"id":"s1","weight":"80","reps":"5","rir":"2","duration":"","distance":"","set_type_id":"1","is_completed":true,"record_type":"","record_level":"","record_value":""}`; exercise has also `exercise_image`, `exercise_rest_time`; `workout_perform_date` like `2026-08-20T17:05:00.000Z`; example `exercise_type` `weight_reps`. |
| https://my.lyfta.app/community/mcp | Read-only MCP tools (`get_exercise_history` etc.), scope `training:read`; "Rate limits and a tool-call audit log are not yet implemented" (MCP side). Not used by this design. |
| Web search results (lyfta.app/whats-new pages) | Lyfta has in-app CSV export/import (import from Strong/Hevy); only a store listing/update note, no documented CSV format. Not used. |

**Conclusion: an official channel exists** = Personal API with a user-generated API key (or OAuth `training:read`). The repo already contains a pass-through implementation (`src/services/lyfta.service.ts`, `src/routes/lyfta.routes.ts`, `POST /api/v1/lyfta/workouts`) that uses exactly the documented fields; this design builds on it and does not require new tables for the core feature.

### Could not confirm
1. Formal Terms of Service / API terms: `lyfta.app/terms-of-service` returned 404; no ToS page found stating whether storing/caching API data or third-party apps are allowed. Only the API page's own rules were found. -> Owner should read Lyfta's terms before any persistent copy of data (see decision L2).
2. Weight unit (kg vs lb) is not stated for `weight`, `body_weight`, `total_volume`; the user's Lyfta unit setting may apply.
3. Meaning of `set_type_id` values (e.g. warm-up vs normal) and of `exercise_type` values other than `weight_reps`; `weight` / `reps` empty strings for duration/distance exercises.
4. Schemas of `/exercises` and `/exercises/progress` (spec has none) -> this design does NOT call them; progress is computed from `/workouts`.
5. Whether `exercise_id` is stable across users/renames (assumed stable; name used as fallback label).
6. Pagination details beyond `page/limit/total_pages`, error body format, key format/length, key expiry.
7. Rate-limit headers; behaviour of a 429.
8. Whether `workout_perform_date` is the true start time in UTC (assumed; filter is by `timeline_time`, which may differ slightly - the existing code pads +-1 day and re-filters by Bangkok date).

## 2. Design

### 2.1 Credential handling (decision L1)
Options for the API key:
- (a) **Per request in the POST body, never stored** (current behaviour). Pros: nothing sensitive at rest, no encryption design. Cons: client must hold the key and send it each time.
- (b) Single-owner key in env `LYFTA_API_KEY`. Pros: simplest for a personal app. Cons: one Lyfta account for all users; wrong if more than one user.
- (c) Stored per user encrypted (AES-256-GCM, key `LYFTA_KEY_ENCRYPTION_SECRET` from env, random 12-byte IV per row, key never returned after save). Pros: auto-sync possible. Cons: needs a table, key rotation, more attack surface.
Recommendation: keep (a) now; move to (b) if only the owner uses it; (c) only if background sync is wanted.
Always: key is a POST body field (never URL/query/header-logged); body is not logged (existing `errorHandler` logs only name/message); never echoed in responses/errors; outbound `Authorization: Bearer` only to the fixed base `https://my.lyfta.app/api/v1/` (no user-supplied URL, so no SSRF); redact `apiKey` if request logging is ever added; 10s timeout (existing).

**Decided 2026-12-07: option (c).** Table `lyfta_user_mapping(user_id PK, api_key)` holds the AES-256-GCM ciphertext (migrations 012/013, env `LYFTA_KEY_ENCRYPTION_SECRET`). `PUT|GET|DELETE /api/v1/lyfta/key` (GET returns only `{saved}`); `apiKey` is now optional on `/workouts`, `/days`, `/progress` (none saved -> 400 `LYFTA_NO_KEY`).

### 2.2 Data flow: live fetch, no storage (decision L2)
Request -> `authenticate` -> zod validate -> `lyfta.service` pages `GET /workouts?from&to&limit=100&page=n` -> map -> compute -> JSON. Nothing is written to the database. Day grouping and progress are computed in the service from the returned workouts.
- Dates: Lyfta filters by UTC day. The service pads from-1 / to+1 and re-filters by the `Asia/Bangkok` calendar date of `workout_perform_date` (already implemented), consistent with finance (D1 there).
- Budget: 100 workouts/page; limits 60/min and 5,000/day shared by the key. Keep the existing 92-day range cap and 10-page cap; add a per-user app rate limit on `/lyfta/*` (e.g. 10/min) so one client cannot burn the daily quota; map upstream 429 to 503 `LYFTA_RATE_LIMITED` (existing).
- Parsing is defensive: all set values are strings; `""`/missing -> `null`; `Number.isFinite` check; unknown fields ignored; unexpected shape of a workout -> skip that workout, not 500.

### 2.3 API

Existing (keep): `POST /api/v1/lyfta/workouts` body `{ "apiKey", "from", "to"? }` -> `{ data: { workouts: [{ id, title, date, performedAt, exercises:[{ name, sets:[{weight,reps,completed}] }] }] } }`. Suggest adding `exerciseId`, `type`, `bodyWeight` to the mapped output (documented fields `exercise_id`, `exercise_type`, `body_weight`).

Proposed additions (all POST so the key stays out of URLs; all auth required; errors: 401 `UNAUTHORIZED`, 422 `VALIDATION_ERROR`, 400 `LYFTA_INVALID_KEY`, 503 `LYFTA_RATE_LIMITED`, 502 `LYFTA_ERROR`):

1. `POST /api/v1/lyfta/days` body `{ apiKey, from, to? }` -> `{ data: { days: [ { date: "2026-12-05", workouts: [ ... as above ... ], totals: { exercises, completedSets, volume } } ] } }`, days ascending, only days with workouts. (Thin grouping over the existing call; may be done by the client instead - decision L4.)
2. `POST /api/v1/lyfta/progress` body `{ apiKey, from, to, exerciseId?: int, name?: string }` (one of them required; `from`/`to` required, max 92 days to respect quotas; optional later `range 1y` needs a stored copy, see 2.4) -> 
```json
{ "data": { "exercise": { "id": 2, "name": "Bench Press" },
  "points": [ { "date": "2026-12-05", "topWeight": 80, "bestSetReps": 5, "estimated1RM": 93.3, "volume": 1200, "sets": 3 } ],
  "best": { "date": "...", "topWeight": 85, "estimated1RM": 97.1 } } }
```
Computation: only `completed` sets with numeric weight and reps; `volume = sum(weight*reps)`; `estimated1RM = weight*(1+reps/30)` (Epley, display only, rounded 1 decimal); one point per Bangkok date (merge multiple workouts that day). Numbers are JSON numbers here because Lyfta weights are fractional training values, not money, and are derived from third-party strings (unit not confirmed, so response includes `"unit": null` until L3 is answered). Exercises with no numeric weight (duration/distance type) return empty `points` with a message in `meta`.

Validation: `apiKey` string 1-512 (no format assumption); `from`/`to` `z.iso.date()`, `to >= from`, range <= 92 days; `name` 1-100; `exerciseId` positive int.

### 2.4 Tables
**None needed for the recommended design. No Lyfta migration should be created now.** Persistence is only justified if the owner chooses to cache/sync (decision L2) AND Lyfta's terms permit storing the data. Provisional, DEFERRED sketch (do not migrate; revisit after L1/L2/L3 are answered; numbering would follow the finance migrations, e.g. 005):
```
lyfta_connections(user_id PK FK, api_key_enc BYTEA, key_iv BYTEA, key_tag BYTEA, created_at, last_sync_at)  -- only for option L1(c)
lyfta_workouts(id UUID PK, user_id FK, lyfta_workout_id BIGINT, local_date DATE, performed_at TIMESTAMPTZ, title VARCHAR(200), body_weight NUMERIC(7,2), UNIQUE(user_id, lyfta_workout_id), INDEX(user_id, local_date))
lyfta_sets(id UUID PK, workout_id FK ON DELETE CASCADE, user_id, exercise_id BIGINT, exercise_name VARCHAR(200), exercise_type VARCHAR(30), set_no SMALLINT, weight NUMERIC(8,2), reps INT, completed BOOLEAN, INDEX(user_id, exercise_id, workout_id))
```
Idempotent upsert keyed by `(user_id, lyfta_workout_id)`; grants would follow the `app_user` DML-only pattern.

### 2.5 Realistic options summary (decision L2)
| Option | Pros | Cons |
|--------|------|------|
| A. Live fetch via official API, no storage (recommended; already coded) | Official, no ToS storage question, no tables, always fresh | Quota 5,000/day; range cap; needs key per call (or env) |
| B. Official API + stored copy/sync | Long-range progress, offline, fast | ToS on storing unconfirmed; encrypted key storage; tables; sync job |
| C. In-app CSV export file upload | Works even without API key | Format undocumented (cannot design reliably); manual |
| D. Manual entry | No dependency | Defeats purpose |
| E. Ask Lyfta for confirmation | Settles ToS and unit/`set_type_id` questions | Waiting time |

## 3. Security
- API key: user secret; never logged, never in URL/query, not stored (L1 a), not returned. If stored (c): AES-256-GCM, secret from env, decrypt only in memory per call, deletion endpoint, `app_user` only.
- Authentication on every route; output is the caller's own Lyfta data only (the key identifies the account; never accept `client_id`, the coach feature, from users).
- No user-controlled URL (fixed base) -> no SSRF; response size bounded by 10 pages; timeouts; no redirect following to other hosts (`redirect: 'error'` recommended).
- Prefer revoking: tell the user a regenerated key invalidates the old one.
- Do not forward Lyfta error bodies to clients.

## 4. Test checklist
- 401 without token; 422 for missing/oversized key, bad dates, range > 92, to < from.
- Mocked Lyfta (inject fetch): 401/403 -> 400 `LYFTA_INVALID_KEY`; 429 -> 503; 500 -> 502; timeout -> 502; malformed JSON/shape -> no 500.
- Timezone: workout at `2026-12-05T18:30Z` (= Dec 6 Bangkok) lands on Dec 6; range edges padded and re-filtered.
- Pagination: `total_pages` 3 -> 3 calls; cap at 10 pages.
- Set parsing: `""`, `"80"`, `"7.5"`, `"abc"`, missing; incomplete sets excluded from progress; duration-only exercise gives empty points.
- Progress: multiple workouts same day merged; Epley/volume numbers; unknown exercise -> empty points (not 404).
- Key never appears in logs/response/error bodies (spy on console).
- Per-user rate limit returns 429.

## 5. Decisions needing user confirmation
| # | Decision | Recommendation |
|---|----------|----------------|
| L1 | Where the Lyfta API key lives | Per-request body, not stored (a); env var if single user (b); encrypted DB only if sync wanted (c) |
| L2 | Store Lyfta data in our DB? | No (live fetch). Needs the owner to read Lyfta's terms first; no tables/migrations now |
| L3 | Weight unit | Ask/confirm in Lyfta app settings; API response carries `unit: null` until known |
| L4 | `days` grouping server-side or client-side | Server (small), optional |
| L5 | Progress metrics | topWeight, volume, Epley 1RM from completed sets; range <= 92 days |
| L6 | Treat `set_type_id` (warm-up) | Unknown meaning; include all completed sets until confirmed |
| L7 | Ask Lyfta (support) to confirm ToS/commercial/personal use and `/exercises/progress` schema | Yes, low cost |

## Weight unit (L3, checked against a live response 2026-12-07)

- Workouts carry `weight_unit` (the account's unit; `kg` here). Exercises and sets carry no unit.
- Set `weight` is in the unit the exercise was logged in (cable stations here: lb), while `total_volume` is in the account unit, with dumbbell pairs counted twice.
- `lyfta.service.ts` (`toKg`) infers the pound exercises from `total_volume` for kg accounts. Unsolvable or ambiguous workouts keep the raw numbers.
