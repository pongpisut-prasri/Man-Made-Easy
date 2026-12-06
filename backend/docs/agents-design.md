# Agents (SKILL.md generator) Design

Status: DESIGN v2 (revised after the "สร้าง Agent" UI mockup). v1 was implemented (`instructions` + `tools`, no edit); v2 replaces those with ordered `sections` and adds edit. No code or migrations are part of this document; dba applies `007`/`008`, engineer updates `src/*/agents.*` and tests. Follows `api-design.md`, `table-design.md`, `system-design.md` and the finance conventions: base `/api/v1`, success `{ "data": ... }`, error `{ "error": { "code", "message", "details?" } }`, app-generated UUIDs (`randomUUID`), `created_at/updated_at` TIMESTAMPTZ (updated_at set by app), `authenticate` sets `req.userId`, zod `validate` -> 422 `VALIDATION_ERROR`, `uuidParam` (malformed id -> 404), plain-SQL repositories, per-user rate limit like finance (`perUser(600)` reads / `perUser(120)` writes, skipped when `limited=false`).

A user stores the *inputs* of an agent (skill name, description, ordered sections); the backend renders a Claude Code `SKILL.md` on read. The rendered file is never stored. The UI form (name, multi-line description, add/remove/reorder sections from a fixed set, live preview, download) maps 1:1 to the payload.

## 1. Assumptions / decisions  (marker: NEW = new in v2, CHG = changed from v1, KEEP = unchanged)

| ID | Decision |
|----|----------|
| A1 KEEP | Persist per user in table `agents`; only input fields stored; `skillMd` rendered on every read. |
| A2 KEEP | Layering: `routes/agents.routes.ts` -> `controllers/agents.controller.ts` -> `services/agents.service.ts` -> `repositories/agents.repo.ts`; pure renderer `services/agents.render.ts` (no I/O, unit-testable). Mounted at `/api/v1/agents`. |
| A3 CHG | v1 "no PATCH, delete + create" is dropped. Edit is `PUT /agents/:id` (full replace; the form always sends everything). Still no preview endpoint (frontend renders its own preview; or uses the `skillMd` returned by POST/PUT/GET), sharing, pagination, search. |
| A4 CHG | Body limit raised from 100kb to **128kb** for the agents route only: `app.use('/api/v1/agents', express.json({ limit: '128kb' }))` BEFORE the global parser (body-parser skips already-parsed requests, so all other routes keep 10kb). Derivation, worst case valid payload: sections total 20000 UTF-16 units + description 1024 + name 64. Raw UTF-8: BMP char 3 bytes/unit, so 20000 x 3 = 60kb. Worst case if a client sends everything as `\uXXXX` JSON escapes: 6 bytes/unit -> 21024 x 6 = 126,144 + ~1kb envelope/keys < 131,072 (128kb). So every valid request fits; oversize -> 413 via the existing errorHandler. |
| A5 CHG | `name` (skill name): regex `^[a-z0-9-]+$`, length 1-64, exactly as the UI label says (lowercase letters, digits, `-`). Simplified: the v1 no-leading/trailing/double-hyphen rule is dropped. Rationale: the name is always emitted as a JSON-quoted scalar (3.2) so it needs no extra safety, and the filename is fixed. Not trimmed/lowercased: invalid input is rejected, not corrected. Unique per user. |
| A6 CHG | `description` may be multi-line. Trimmed, then 1-1024 chars (JS `.length`; DB `char_length` <= `.length`, so DB cap never stricter). Allowed control chars: TAB, LF, CR (so `\n` and `\r\n` allowed). Rejected: U+0000-U+0008, U+000B, U+000C, U+000E-U+001F, U+007F-U+009F (includes NEL U+0085), U+2028, U+2029, U+FEFF, lone surrogates. Emitted via `JSON.stringify` (3.2), which encodes newlines as `\n`, so it stays one YAML line. |
| A7 NEW | `sections`: array, **0 to 8 items allowed (empty array is valid** -> SKILL.md has frontmatter only; the mockup's `-` placeholder is a frontend preview artefact, never stored). Item = `{ "type": SectionType, "body": string }`, strict (unknown keys -> 422). |
| A8 NEW | `SectionType` is the closed, case-sensitive enum `Role, Purpose, Description, Rules, Verification, Steps, Examples, Notes`. Each type at most once per agent (dup -> 422, `details.field = "sections.<i>.type"`). Array order IS the render order; PUT replaces the whole array. |
| A9 NEW | `body` is Markdown, stored and emitted verbatim (no trim, no newline normalisation). Rules: non-blank (`trim().length >= 1`; a blank/whitespace body is rejected, the frontend should remove the section instead), length <= **5000** UTF-16 units per section, sum of all bodies <= **20000**, no NUL, no lone surrogates. Nothing else is rejected: headings (even `## x`), `---` lines, backticks etc. are the user's own Markdown and cannot affect the frontmatter because bodies come after the closing `---`. Accepted trade-off: a body may contain `## Rules`-style headings that look like another section. |
| A10 CHG | Dropped entirely: `instructions` and `tools` / `allowed-tools`. The UI has no tools; the frontmatter has only `name` and `description`. |
| A11 KEEP | Cap 100 agents per user -> 422 `LIMIT_REACHED` on POST only (PUT does not change the count). Not race-proof (acceptable). List needs no pagination. |
| A12 KEEP | Ownership: every query has `user_id = $userId`; foreign id and malformed id -> 404 `NOT_FOUND` (identical body). Unknown body keys (`userId`, `id`, `skillMd`, ...) -> 422 (zod `.strict()`). |
| A13 NEW | Storage of sections: one JSONB array column `sections` of `{type, body}`. Justification: sections are always read/written as one ordered unit with the agent, never queried across agents, max 8 elements; a child table would add ordering/position columns, joins and multi-statement transactions for no benefit. Array position is the order. Per-element shape and uniqueness are enforced in zod; DB checks only that it is an array of <= 8. JSONB also rejects `\u0000` natively. |
| A14 NEW | POST, PUT and GET `/:id` all return `AgentWithSkill` (frontend shows the preview/download without a second call). |
| A15 NEW | Download filename stays the fixed `SKILL.md` (Claude Code requires that exact file name inside a skill folder `<name>/SKILL.md`). Not `<name>.md`: that would be a file Claude Code does not recognise, and the user would have to rename it anyway. The frontend may place it as `<skill-name>/SKILL.md` when saving locally (e.g. File System Access API) or zip it; the backend does not. |
| A16 NEW | Existing `agents` rows are test data only; dropping `instructions`/`tools` (destroying their content) is acceptable. Migration 007 does not try to convert them (existing rows get `sections = []`). |
| A17 NEW | Concurrency: PUT is last-write-wins (no ETag/version). Acceptable for a personal single-user-per-agent tool. |

## 2. API

All routes: `authenticate`, JSON, `Authorization: Bearer`. 401 `UNAUTHORIZED` and 429 `RATE_LIMITED` apply to all.

| # | Method | Path | Success |
|---|--------|------|---------|
| 1 | POST | /agents | 201 `{data: AgentWithSkill}` |
| 2 | GET | /agents | 200 `{data: AgentSummary[]}` |
| 3 | GET | /agents/:id | 200 `{data: AgentWithSkill}` |
| 4 | PUT | /agents/:id | 200 `{data: AgentWithSkill}` |
| 5 | DELETE | /agents/:id | 204 no body |
| 6 | GET | /agents/:id/skill | 200 raw text download |

Objects (camelCase):
```json
Agent:          { "id": "uuid", "name": "weekly-report", "description": "สรุปรายจ่ายรายสัปดาห์\nใช้เมื่อผู้ใช้ขอรายงานการเงิน",
                  "sections": [ { "type": "Purpose", "body": "..." }, { "type": "Rules", "body": "- ..." } ],
                  "createdAt": "ISO-8601", "updatedAt": "ISO-8601" }
AgentWithSkill: Agent + { "skillMd": "---\nname: \"weekly-report\"\n..." }
AgentSummary:   { "id", "name", "description", "sectionTypes": ["Purpose","Rules"], "createdAt", "updatedAt" }   // no bodies, no skillMd
```
`sectionTypes` is derived in SQL from the JSONB (`SELECT coalesce(jsonb_agg(e->'type'), '[]') FROM jsonb_array_elements(sections) e`) so bodies are not transferred for the list.

### 2.1 Request body (POST and PUT, identical, strict)
```json
{ "name": "weekly-report",
  "description": "สรุปรายจ่ายรายสัปดาห์\nใช้เมื่อผู้ใช้ขอรายงานการเงิน",
  "sections": [ { "type": "Purpose", "body": "สรุปรายจ่าย" }, { "type": "Rules", "body": "- ใช้บาท\n- ห้ามเดา" } ] }
```
| Field | Required | Rule |
|-------|----------|------|
| name | yes | A5 |
| description | yes | A6 |
| sections | yes (may be `[]`) | A7, A8, A9 |

PUT is a full replace: omitted `sections` -> 422 (it is not "keep the old one"). `createdAt` is kept; `updatedAt` = now.

### 2.2 POST /agents
Errors: 422 `VALIDATION_ERROR` (`details:[{field,message}]`; field = JSON key path, e.g. `sections.1.body`, `sections.2.type`, `sections` for total-size/count), 409 `AGENT_NAME_TAKEN` (PG 23505 on `ux_agents_user_name`, covers the race), 422 `LIMIT_REACHED` (count >= 100), 413 body > 128kb, 401, 429.

### 2.3 GET /agents
Ordered `created_at DESC, id DESC`. Empty -> `{ "data": [] }`.

### 2.4 GET /agents/:id
200 `{ "data": AgentWithSkill }`. 404 `NOT_FOUND` (missing, foreign, malformed id).

### 2.5 PUT /agents/:id
`UPDATE agents SET name=$,description=$,sections=$::jsonb,updated_at=now() WHERE id=$ AND user_id=$ RETURNING ...`; 0 rows -> 404 `NOT_FOUND`. Renaming to the agent's own current name is fine (no clash with itself); renaming to another of the user's agents -> 409 `AGENT_NAME_TAKEN` (23505). Validation 422 as POST. Check order: auth -> validate body -> update (404 / 409). Does not count against the 100 cap.

### 2.6 DELETE /agents/:id
`DELETE ... WHERE id=$1 AND user_id=$2`; 0 rows -> 404; else 204. Deleting a user cascades agents.

### 2.7 GET /agents/:id/skill
200, body = exactly `skillMd` (not wrapped in `{data}`). Headers:
```
Content-Type: text/markdown; charset=utf-8
Content-Disposition: attachment; filename="SKILL.md"
```
Fixed filename, never derived from user input (A15). Errors are the normal JSON envelope (404, 401). `X-Content-Type-Options: nosniff` comes from helmet.

New error codes: `AGENT_NAME_TAKEN`(409), `LIMIT_REACHED`(422, already used by finance).

## 3. Renderer spec (`renderSkillMd(agent): string`)

Goal: user input can never add/alter frontmatter keys or close the frontmatter early.

### 3.1 Input pre-conditions (enforced by zod, re-assertable in renderer)
- `name`: A5 regex (no control chars possible).
- `description`: per A6. Reason for the extra rejections: `JSON.stringify` leaves U+007F-U+009F, U+2028, U+2029, U+FEFF raw, which YAML treats as line breaks / invalid characters, and emits `\udXXX` for lone surrogates, which YAML rejects. After these checks `JSON.stringify` output is always valid YAML. Suggested check: `/^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F  ﻿]+$/u` on the trimmed value (the `u` flag plus `String.prototype.isWellFormed()` on Node >= 20 covers lone surrogates; the regex alone does not).
- section `body`: reject U+0000 and lone surrogates only (`isWellFormed()`).

### 3.2 Serialization
- `name` and `description` values: `JSON.stringify(value)`. A JSON string is a valid YAML double-quoted scalar: `"`, `\` and all control characters (incl. LF/CR/TAB) are backslash-escaped, so the value cannot end its quote or span lines, and YAML typing is prevented (`true`, `null`, `123`, `yes`). Therefore `name` is always quoted, e.g. `name: "weekly-report"`. This deliberately differs from the unquoted placeholder in the mockup preview (`name: skill-name`): quoting is required for names like `true`/`123`, and any YAML parser reads both identically. The frontend should render its own preview by the same rule or use the returned `skillMd`.
- Keys are fixed literals `name`, `description`; user text is never a key.
- Line endings emitted by the renderer are `\n`; section bodies keep whatever they contain (verbatim).

### 3.3 Exact layout
```
skillMd = "---\n"
        + "name: "        + JSON.stringify(name)        + "\n"
        + "description: " + JSON.stringify(description) + "\n"
        + "---\n"
        + for each section s in array order:
              "\n"                       // one blank line
            + "## " + s.type + "\n"
            + "\n"                       // one blank line
            + s.body + (s.body ends with "\n" ? "" : "\n")
```
- Zero sections -> output ends right after the closing `---\n` (no blank line).
- Every non-empty output ends with exactly one `\n` added by the renderer unless the last body already ends with `\n` (bodies are verbatim, so `"x\n\n"` yields two trailing newlines; no trimming, no CRLF conversion).
- Heading text is the enum value as-is (`Role`, `Purpose`, ...), never user text.
- Matches the mockup: `---`, `name`, `description`, `---`, blank, `## Purpose`, blank, body, blank, `## Rules`, blank, body.

### 3.4 Example
Input: name `weekly-report`, description `สรุปรายจ่าย "รายสัปดาห์"\nใช้เมื่อขอรายงาน` (contains a real newline), sections `[{Purpose, "Summarise spending."}, {Rules, "- Use THB\n---\nkey: not frontmatter"}]`.
```
---
name: "weekly-report"
description: "สรุปรายจ่าย \"รายสัปดาห์\"\nใช้เมื่อขอรายงาน"
---

## Purpose

Summarise spending.

## Rules

- Use THB
---
key: not frontmatter
```
The description line is a single physical line (the `\n` is the two characters backslash-n). Bytes: `---\nname: "weekly-report"\ndescription: "...\n---\n\n## Purpose\n\nSummarise spending.\n\n## Rules\n\n- Use THB\n---\nkey: not frontmatter\n`.
With `sections: []`: `---\nname: "weekly-report"\ndescription: "..."\n---\n`.

## 4. Test cases

Renderer (unit):
1. Section example 3.4 byte for byte (including the single trailing `\n`); `sections: []` -> frontmatter only; section order follows the array (Rules before Purpose renders Rules first).
2. Body ending with `\n` gets no extra newline; body ending without gets exactly one; `\r\n` inside body preserved; body starting with `---` or `## Role` is emitted verbatim after the closing frontmatter.
3. Description with `"`, `\`, `: `, `#`, `---`, leading `-`/`!`/`&`/`*`, Thai/emoji, `\n` and `\r\n`: `JSON.parse` of the emitted value equals the input; the emitted line contains no raw newline. Name `true`, `null`, `123`, `-` is emitted quoted.
4. Description injection attempt `x\nadmin: true` is one physical line with an escaped `\n`; frontmatter has exactly the keys `name`, `description` (string-level assertion).

API (integration, finance test style, rate limit off):
5. POST valid -> 201, `AgentWithSkill` (sections echoed in order, `skillMd` equals renderer output, ids/dates present); POST with `sections: []` -> 201; Thai multi-line description round-trips.
6. POST 422: name uppercase / underscore / space / empty / 65 chars / (`-` and `a--b` ARE valid); description empty / blank / 1025 / with NUL, U+0001, U+2028, U+2029, U+0085, lone surrogate (CR, LF, TAB are valid); `sections` missing / not array / 9 items; item with unknown type (`role` lowercase, `Tools`), duplicate type, empty or blank body, body 5001, bodies summing > 20000 (e.g. 5 x 4001), body with NUL or lone surrogate, extra key in item; unknown top-level key (`userId`, `instructions`, `tools`); wrong types.
7. POST boundaries OK: name 64 chars; description 1024; 8 sections (all types); one body 5000; bodies summing exactly 20000 Thai chars (body > 10kb succeeds thanks to A4).
8. POST same name twice -> 409 `AGENT_NAME_TAKEN`; same name for another user -> 201; concurrent duplicate -> exactly one 201, one 409.
9. 101st agent -> 422 `LIMIT_REACHED`; PUT at 100 agents still works.
10. GET list: only own agents, newest first, items have `sectionTypes` (ordered) and no `sections`/`skillMd` keys; empty -> `[]`; agent with zero sections -> `sectionTypes: []`.
11. GET /:id returns `skillMd` equal to the renderer output; foreign id, random uuid, malformed id -> 404 identical body.
12. PUT own: full replace (sections reordered/removed/added, name changed), 200, `updatedAt` > before, `createdAt` and `id` unchanged, `skillMd` updated; PUT same name as itself -> 200; PUT to name of another own agent -> 409; PUT with invalid body -> 422 and the row is unchanged; PUT omitting `sections` -> 422; PUT foreign/unknown/malformed id -> 404 and the foreign row is unchanged.
13. GET /:id/skill: 200, `Content-Type` starts with `text/markdown; charset=utf-8`, `Content-Disposition` is `attachment; filename="SKILL.md"`, body equals `skillMd`; foreign -> 404 JSON.
14. DELETE own -> 204 then GET -> 404; DELETE foreign -> 404 and row still exists; DELETE twice -> 404.
15. No/invalid token on every route (incl. PUT) -> 401. Body over 128kb -> 413 on `/agents`; other routes keep the 10kb limit (regression: a 20kb body to another route still -> 413).
16. Deleting the user cascades its agents (DB test). DB constraints (DB test, bypassing zod): `sections` as object/string -> CHECK violation; 9 elements -> CHECK violation; name `Abc` or empty -> CHECK violation.
17. Rate limit: 121st write (POST/PUT/DELETE combined) in a minute -> 429 (with `limited=true`).

## 5. Migrations (summary; exact DDL in `table-design.md`)
Existing and already applied, do not edit: `005_agents_tables.sql`, `006_agents_grants.sql`.
New: `007_agents_sections.sql` (drop `instructions`, `tools`; add `sections` JSONB; replace name CHECK) and `008_agents_grant_update.sql` (`GRANT UPDATE ON agents TO app_user`; needed because PUT now updates).

## 6. Changes from v1 (checklist for engineer)
- Remove `instructions`, `tools`, `allowed-tools`, tool dedupe, tool regex, single-line description rule from schema, repo, renderer, types and tests.
- Add `sections` schema (enum, unique types, 0-8, body rules/caps), `sectionTypes` in list, `PUT /agents/:id`, `AgentWithSkill` from POST/PUT.
- Name regex `^[a-z0-9-]+$`; description multi-line with the A6 character set.
- Body limit 100kb -> 128kb; `app_user` gains UPDATE.
- Rewrite renderer and tests per sections 3 and 4.
