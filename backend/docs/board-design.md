# Task Board ("ติดตามงาน") Backend Requirements

Status: REQUIREMENTS (no code or migrations are part of this document). It moves the task-board menu from the browser (`localStorage` keys `boards` / `board`, see `frontend/js/pages/board.js`) to the backend so data follows the account across devices. Engineer implements `src/*/board.*` and tests; dba applies migrations `020` / `021`.

Follows `api-design.md`, `table-design.md`, `goals` and `agents` conventions: base `/api/v1`, success `{ "data": ... }`, error `{ "error": { "code", "message", "details?" } }`, app-generated UUIDs (`randomUUID`), `created_at` / `updated_at` TIMESTAMPTZ (`updated_at` set by app), `authenticate` sets `req.userId`, zod strict schemas through `validate` -> 422 `VALIDATION_ERROR`, `uuidParam` (malformed id -> 404), plain-SQL repositories, `withTx` for multi-statement writes, per-user rate limit like goals (`perUser(600)` reads / `perUser(240)` writes, skipped when `limited=false`).

## 0. What the screen does (so the API fits it 1:1)

- A user has several **projects**. A project is a board.
- Each project has its own ordered **columns** (the UI calls them "ขั้นตอน" / steps; default `จะทำ`, `กำลังทำ`, `เสร็จแล้ว`), each with a name and an optional colour. **The last column of a project means "done"** (strike-through, never "overdue", counted in "เสร็จแล้ว X จาก Y").
- Each project has its own ordered **custom fields** (name + type `text | number | date | link`) that appear on every card of that project.
- A **card** has: title, description, priority, due date, colour, tags and one value per custom field. Cards are ordered inside a column and are **dragged** between columns / reordered (mouse, touch, keyboard Alt+arrows).
- "Project settings" is one dialog that edits name + all columns + all fields and saves once (atomic). That is why `PUT /projects/:id` replaces all three.

## 1. Decisions

| ID | Decision |
|----|----------|
| B1 | Persist per user. Four tables: `board_projects`, `board_columns`, `board_fields`, `board_cards`. Mounted at `/api/v1/board`. Layering: `routes/board.routes.ts` -> `controllers/board.controller.ts` -> `services/board.service.ts` -> `repositories/board.repo.ts`; pure helpers (field-value validation, position maths) in `services/board.logic.ts` (no I/O, unit-testable). |
| B2 | Ownership: every query is scoped by `board_projects.user_id = $userId` (children are reached through the project, never by their own id alone). Foreign id and malformed id -> 404 `NOT_FOUND`, identical body. Unknown body keys (`userId`, `id`, `position`, ...) -> 422 (zod `strictObject`). |
| B3 | Order is stored as `position INT` (0-based, dense) per parent: columns per project, fields per project, cards per column. The API never accepts raw positions on create/update; order comes from array order (settings) or the `move` endpoint. After any write the service renumbers the affected siblings to 0..n-1 inside the same transaction. |
| B4 | Writes that touch order (settings PUT, card create/move/delete, column removal) first lock the project row (`SELECT ... FROM board_projects WHERE id=$1 AND user_id=$2 FOR UPDATE`) inside `withTx`, so two tabs dragging at once cannot corrupt positions. Content edits are last-write-wins (no ETag). |
| B5 | "Done" is derived, not stored: the column with the highest `position` in the project. `progress` is computed on read. |
| B6 | `GET /board/projects/:id` returns the whole board (project + columns + fields + all cards) in one response. No pagination (caps in B9). |
| B7 | Colours: `null` = none, otherwise lower-case `#rrggbb` (the UI offers 6: `#ef4444 #f59e0b #22c55e #3b82f6 #a855f7 #ec4899`, but any hex is accepted; normalise to lower-case). Same for columns and cards. |
| B8 | Not encrypted (same as goals/agents). Content is plain text; the backend never interprets it as HTML (the frontend escapes on render). |
| B9 | Suggested caps (422 `LIMIT_REACHED`, checked on create/import, not race-proof, acceptable): 50 projects per user, 20 columns per project, 20 custom fields per project, 2000 cards per project. Owner may relax. |
| B10 | Column names have **no length limit** (owner decision). Store as `TEXT`, require only non-blank after trim. The only effective bound is the request body limit (B11) -> 413 via the existing errorHandler. |
| B11 | Body limit: `app.use('/api/v1/board', express.json({ limit: '128kb' }))` BEFORE the global 10kb parser (same trick as agents). Derivation, worst valid card: title 80 + description 500 + 8 tags x 120 + 20 field values x 500 = 11,540 UTF-16 units; at 6 bytes/unit (every char sent as `\uXXXX`) ~69kb. That already exceeds the default 10kb, so the raise is required, not optional. |
| B12 | The "currently open project" is a UI preference and stays in `localStorage` on the client. No endpoint. |
| B13 | Out of scope (do not build): sharing/collaboration, comments, attachments, activity log, search, pagination, realtime, reordering projects (order = creation order), recurring cards. |

## 2. API

All routes: `authenticate`, JSON, `Authorization: Bearer`. 401 `UNAUTHORIZED` and 429 `RATE_LIMITED` apply to all.

| # | Method | Path | Success | Purpose |
|---|--------|------|---------|---------|
| 1 | GET | /board/projects | 200 `{data: ProjectSummary[]}` | Project picker |
| 2 | POST | /board/projects | 201 `{data: Board}` | Create project (name + columns + fields) |
| 3 | GET | /board/projects/:id | 200 `{data: Board}` | Load a whole board |
| 4 | PUT | /board/projects/:id | 200 `{data: Board}` | Project settings: replace name + columns + fields |
| 5 | DELETE | /board/projects/:id | 204 | Delete project and everything in it |
| 6 | POST | /board/projects/:id/cards | 201 `{data: Card}` | Create card (appended to the end of its column) |
| 7 | PUT | /board/projects/:id/cards/:cardId | 200 `{data: Card}` | Edit card (full replace of editable fields) |
| 8 | POST | /board/projects/:id/cards/:cardId/move | 200 `{data: Card}` | Drag/drop and Alt+arrows |
| 9 | DELETE | /board/projects/:id/cards/:cardId | 204 | Delete card |
| 10 | POST | /board/import | 201 `{data: {projects: Board[]}}` | P2, one-time import of the old `localStorage` data |

`:cardId` that is not a UUID -> 404 (like `stepParam` in goals.routes). Declare literal routes (`/board/import`) before `/:id` ones.

### Objects (camelCase)

```json
ProjectSummary: { "id": "uuid", "name": "เปิดร้านกาแฟ", "cardCount": 12, "doneCount": 3, "createdAt": "ISO", "updatedAt": "ISO" }

Board: { "id": "uuid", "name": "เปิดร้านกาแฟ", "createdAt": "ISO", "updatedAt": "ISO",
         "columns": [ { "id": "uuid", "name": "ไอเดีย", "color": null, "position": 0 },
                      { "id": "uuid", "name": "เสร็จแล้ว", "color": "#22c55e", "position": 1 } ],
         "fields":  [ { "id": "uuid", "name": "ผู้รับผิดชอบ", "type": "text", "position": 0 },
                      { "id": "uuid", "name": "งบ", "type": "number", "position": 1 } ],
         "cards": [ Card, ... ],
         "progress": { "done": 3, "total": 12 } }

Card: { "id": "uuid", "columnId": "uuid", "position": 0,
        "title": "เลือกทำเลร้าน", "description": "ดู 3 ที่แถวสยาม",
        "priority": "high",                // null | "low" | "mid" | "high"
        "dueDate": "2026-12-01",           // null | "YYYY-MM-DD" (plain date, no time zone)
        "color": "#ef4444",                // null | "#rrggbb"
        "tags": ["ด่วน", "ทำเล"],
        "fieldValues": { "<fieldId>": "สมชาย" },   // only non-empty values; all values are strings
        "createdAt": "ISO", "updatedAt": "ISO" }
```
`Board.cards` is ordered by (column `position`, card `position`). `Board.columns` / `fields` ordered by `position`. `ProjectSummary[]` ordered by project creation (`position`). `doneCount` / `progress.done` = cards in the last column.

### 1. GET /board/projects
No body. 200 `{data: ProjectSummary[]}`. A new user gets `[]` (the client then calls POST to create the first project).

### 2. POST /board/projects and 4. PUT /board/projects/:id (same body)
```json
{ "name": "เปิดร้านกาแฟ",
  "columns": [ { "id": "uuid?", "name": "ไอเดีย", "color": null }, ... ],
  "fields":  [ { "id": "uuid?", "name": "งบ", "type": "number" }, ... ] }
```
- `columns` 1..20 items (never empty: a board needs at least one column). `fields` 0..20 items.
- POST: every `id` must be absent (422 if present); the server creates all rows. The client always sends columns (it prefills the 3 defaults), so the server needs no default set.
- PUT = full replace of the three lists in ONE transaction, array order = new order:
  - Item with `id` that belongs to this project -> updated (name, colour/type, position).
  - Item without `id` -> created.
  - Existing row whose id is absent from the request -> deleted.
  - An `id` that does not belong to this project, or a duplicate `id` in the list -> 422 (`details.field = "columns.<i>.id"`), not 404.
  - **Cards of a deleted column are moved, not deleted**: appended to the end of the new first column (`columns[0]`), keeping their relative order (old column order, then old position). (The UI already warned the user.)
  - **Deleting a field** removes its key from every card's `field_values` of the project (`field_values - '<fieldId>'`).
  - **Changing a field's `type`** keeps the field but removes stored values that do not satisfy the new type (rules in section 3), so no card is left with an invalid value.
- Response: full `Board`. **`columns` and `fields` in the response are in the same order as the request**, so the client can map newly created items to their server ids by index (the browser generates throw-away ids until then).
- Errors: 404 (foreign/malformed project, PUT), 422 `VALIDATION_ERROR`, 422 `LIMIT_REACHED` (POST: 50 projects).

### 6. POST /board/projects/:id/cards
```json
{ "columnId": "uuid", "title": "...", "description": "", "priority": null, "dueDate": null,
  "color": null, "tags": [], "fieldValues": {} }
```
Only `columnId` and `title` are required; the rest default as shown. `columnId` must belong to the project (else 422 `details.field = "columnId"`). The card is appended to the end of that column. 201 `Card`. 422 `LIMIT_REACHED` at 2000 cards.

### 7. PUT /board/projects/:id/cards/:cardId
Same body as create, all editable fields sent (full replace; the edit dialog always sends everything). If `columnId` equals the current column the card keeps its position; if it differs the card goes to the **end of the new column** (this is what the dialog's "ขั้นตอน" select does today). Sibling positions in the old column are renumbered. 200 `Card`. 404 if the card is not in this project.

### 8. POST /board/projects/:id/cards/:cardId/move
```json
{ "columnId": "uuid", "index": 2 }
```
`index` is the card's final 0-based position in the target column after the move (so for a move inside the same column it is the new position among all cards of that column). Valid range `0..n`, where n = number of cards in the target column excluding the moved card; out of range -> 422 (`details.field = "index"`). Moving to the same column and same index is a no-op that still returns 200. Positions of the other cards in both columns are renumbered in the same transaction. 200 `Card` (with the final `columnId` / `position`). Only these two keys are accepted.

### 5 / 9. DELETE
204, no body. Deleting a card renumbers the siblings. Deleting a project cascades to columns, fields and cards.

### 10. POST /board/import (P2, nice to have)
One-shot upload of what the browser currently keeps in `localStorage` so users keep their data. Body:
```json
{ "projects": [ { "name": "งานทั่วไป",
    "columns": [ { "clientId": "abc12de", "name": "จะทำ", "color": null }, ... ],
    "fields":  [ { "clientId": "x9", "name": "งบ", "type": "number" } ],
    "cards":   [ { "columnClientId": "abc12de", "title": "...", "description": "", "priority": null,
                   "dueDate": null, "color": null, "tags": [], "fieldValues": { "x9": "500" } } ] } ] }
```
Array order of `columns`, `fields`, `cards` (per column) is preserved. Same validation and caps as the normal endpoints; unknown `columnClientId` / field `clientId` -> 422. Atomic (one transaction): all or nothing. 201 `{data: {projects: Board[]}}` in request order. Not idempotent; the client deletes its local copy only after a 2xx. Body up to 128kb (B11); a larger local dataset is out of scope.

## 3. Validation rules (zod, all strict; trim strings before checking)

| Field | Rule |
|-------|------|
| project `name` | 1-40 chars after trim |
| column `name` | >= 1 char after trim, **no maximum** (B10) |
| field `name` | 1-30 chars |
| field `type` | `text` \| `number` \| `date` \| `link` |
| `color` | `null` or `^#[0-9a-fA-F]{6}$` (store lower-case) |
| card `title` | 1-80 chars |
| card `description` | 0-500 chars (`""` allowed; stored as `''`, never null) |
| `priority` | `null` \| `low` \| `mid` \| `high` |
| `dueDate` | `null` or a real calendar date `YYYY-MM-DD` (reject `2026-02-30`) |
| `tags` | array, max 8; each tag trimmed, leading `#` stripped, 1-120 chars, no comma; duplicates (case-sensitive) removed server-side keeping first; order preserved |
| `fieldValues` | object; keys must be field ids of THIS project (else 422 `details.field = "fieldValues.<id>"`); every value a string up to 500 chars (links can be long; the UI only caps text/number at 200); `""` is treated as "no value" and not stored. Per type: `number` = finite number written as digits with optional sign/decimals/exponent (kept as the string the user typed); `date` = real `YYYY-MM-DD`; `link` = parses as an absolute URL with scheme **`http:` or `https:` only** (reject `javascript:`, `data:`, etc. so no client can store a script URL); `text` = any text without NUL |
| all text | no NUL, no lone surrogates (JSONB would reject `\u0000` anyway) |
| ids | UUID |

Error `details` use dotted paths like the rest of the API (`columns.2.name`, `cards.0.tags.1`).

## 4. Tables (migrations `020_board_tables.sql`, `021_board_grants.sql`)

```sql
CREATE TABLE IF NOT EXISTS board_projects (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(40) NOT NULL CHECK (char_length(btrim(name)) >= 1),
  position INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_board_projects_user ON board_projects (user_id, position, id);

CREATE TABLE IF NOT EXISTS board_columns (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES board_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) >= 1),          -- no max length (B10)
  color VARCHAR(7) CHECK (color ~ '^#[0-9a-f]{6}$'),
  position INT NOT NULL,
  UNIQUE (id, project_id)                                           -- target of the composite FK below
);
CREATE INDEX IF NOT EXISTS ix_board_columns_project ON board_columns (project_id, position);

CREATE TABLE IF NOT EXISTS board_fields (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES board_projects(id) ON DELETE CASCADE,
  name VARCHAR(30) NOT NULL CHECK (char_length(btrim(name)) >= 1),
  type VARCHAR(6) NOT NULL CHECK (type IN ('text', 'number', 'date', 'link')),
  position INT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_board_fields_project ON board_fields (project_id, position);

CREATE TABLE IF NOT EXISTS board_cards (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES board_projects(id) ON DELETE CASCADE,
  column_id UUID NOT NULL,
  title VARCHAR(80) NOT NULL CHECK (char_length(btrim(title)) >= 1),
  description VARCHAR(500) NOT NULL DEFAULT '',
  priority VARCHAR(4) CHECK (priority IN ('low', 'mid', 'high')),
  due_date DATE,
  color VARCHAR(7) CHECK (color ~ '^#[0-9a-f]{6}$'),
  tags JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(tags) = 'array' AND jsonb_array_length(tags) <= 8),
  field_values JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(field_values) = 'object'),
  position INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (column_id, project_id) REFERENCES board_columns (id, project_id)   -- a card can only sit in a column of its own project
);
CREATE INDEX IF NOT EXISTS ix_board_cards_column ON board_cards (project_id, column_id, position, id);

-- down (manual, destroys data): DROP TABLE board_cards; DROP TABLE board_fields; DROP TABLE board_columns; DROP TABLE board_projects;
```
```sql
-- 021_board_grants.sql (role app_user is created out-of-band, never in repo)
GRANT SELECT, INSERT, UPDATE, DELETE ON board_projects, board_columns, board_fields, board_cards TO app_user;
-- down: REVOKE SELECT, INSERT, UPDATE, DELETE ON board_projects, board_columns, board_fields, board_cards FROM app_user;
```
Notes for the engineer:
- The composite FK uses the default `NO ACTION`, so deleting a column that still has cards fails: the service must move those cards first (settings PUT). Deleting a project still works through the `ON DELETE CASCADE` chain (cards and columns go in the same statement); add a test for it.
- Field values live in `field_values` JSONB keyed by field id (read/written together with the card, never queried across cards, <= 20 keys). No separate value table.
- The 40 / 30 / 80 / 500 caps are enforced in zod first; the DB `VARCHAR` is a safety net.

## 5. Files to add / change

- `src/schemas/board.schemas.ts` (zod: project settings, card create/update, move, import)
- `src/routes/board.routes.ts`, `src/controllers/board.controller.ts`, `src/services/board.service.ts`, `src/services/board.logic.ts`, `src/repositories/board.repo.ts`
- `src/app.ts`: body-limit line (B11) and `app.use('/api/v1/board', createBoardRouter(createBoardController(), deps.rateLimit ?? true))`
- `migrations/020_board_tables.sql`, `migrations/021_board_grants.sql`
- `docs/api-design.md` / `docs/table-design.md`: add a short pointer to this file

## 6. Tests

Integration (`tests/integration/board.test.ts`, same harness as `goals.test.ts`):
1. 401 without a token on every route; 404 for another user's project, card, and for malformed ids (identical body).
2. Create project with 3 columns + 2 fields -> `Board` has them in request order; POST with an `id` in a column -> 422; 0 columns -> 422.
3. Settings PUT: rename, reorder, add a column (no id), delete a column that has cards -> cards land at the end of the new first column in their old relative order; delete a field -> key removed from every card's `fieldValues`; change a field type `text -> number` -> non-numeric values dropped, numeric kept; foreign column id / duplicate id -> 422; response order equals request order.
4. Card create appends to the end; wrong `columnId` (another project's column) -> 422; `LIMIT_REACHED` paths (use a lowered cap or seed rows).
5. Card update: same column keeps position, different column goes to the end and the old column renumbers; unknown key -> 422; tag normalisation (`#a`, duplicates, > 8).
6. Move: within a column (up/down), across columns, index 0 and index n, out of range -> 422, same place -> 200 unchanged; positions stay dense (0..n-1) in both columns.
7. Field values: `javascript:alert(1)` on a link field -> 422; non-numeric on a number field -> 422; impossible date -> 422; key that is not a field of the project -> 422; empty string removes the value.
8. Delete card renumbers; delete project removes all child rows (count rows in all four tables).
9. Concurrency smoke test: fire N parallel `move` calls on one project, then assert positions are dense and unique per column.
10. A body between 10kb and 128kb on `/board` is accepted; > 128kb -> 413. A 5,000-character column name is accepted.
11. Import (P2): ids mapped, order preserved, atomic on a bad row (nothing created), unknown `columnClientId` -> 422.

Unit (`tests/unit/board.logic.test.ts`): field-value validators per type, tag normalisation, position renumbering / move maths (including no-op and boundaries), orphan-card relocation order.

## 7. Frontend integration (for the follow-up change, not part of this backend task)

| Frontend (`board.js`) | API |
|-----------------------|-----|
| `bd.projects[]` list / `bdProj` select | `GET /board/projects` (summaries); board of the selected one via `GET /board/projects/:id` |
| `cols[]` of a project | `columns[]` (`name`, `color`; `''` colour <-> `null`) |
| `fields[]` | `fields[]` (same `type` values) |
| card `col` | `columnId` |
| card `desc` / `pri` / `due` / `color` / `tags` / `f` | `description` / `priority` / `dueDate` / `color` / `tags` / `fieldValues` (`''` <-> `null` for priority, due, colour) |
| card order in the flat array | `position` inside the column |
| `bd.cur` (open project) | stays in `localStorage` (B12) |
| settings dialog "บันทึก" | `PUT /board/projects/:id` (or `POST` for a new project), then replace local state with the response |
| drag drop, Alt+arrows | `POST .../cards/:cardId/move`, applied optimistically; on error reload the board |
| "เสร็จแล้ว X จาก Y" | `progress` |

First run after the backend ships: if the browser still has `boards` / `board` data and the account has no projects, call `POST /board/import`, then remove the local keys only after success.

## 8. Open decisions for the owner

| ID | Question | Provisional answer |
|----|----------|--------------------|
| O1 | Caps (B9): 50 projects, 20 columns, 20 fields, 2000 cards | Keep; raise if needed |
| O2 | Column names unlimited (B10) means the 128kb body limit is the only bound | Accept |
| O3 | Encrypt card text like finance data? | No (B8) |
| O4 | Build `POST /board/import` now or later? | Now if the owner has real data in the browser, otherwise later |
| O5 | Allow reordering projects? | No (B13), add later if asked |
