# Review Notes Carried Forward — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Review notes follow an activity across submissions by activity code, carry an open/closed status and raised/closed provenance, and notes whose activity is gone are listed on Review as "Unmatched notes".

**Architecture:** `frontend/src/utils/annotations.ts` becomes the only owner of the note store: persisted keyed by activity code (versioned, `{ v: 2, notes }`), exposed to the rest of the app keyed by the open file's `task_id` (the shape every view already reads). A `NoteSession` (built when a file opens) carries the id↔code maps and the file's name and data date; every mutator returns a fresh `NotesView`.

**Tech Stack:** Vue 3 Options API, strict TypeScript, vitest, Playwright for browser checks.

**Spec:** `docs/superpowers/specs/2026-12-03-annotation-carry-forward-design.md`

## Global Constraints

- Notes never leave the browser (`localStorage`); SECURITY.md's "kept in this browser" wording stays true.
- No automatic closing; status changes only by the reviewer's click.
- Controls on the bar or in the editor, never in overflow menus or dialogs; new layers off by default or muted.
- Semantic colours only from the design tokens in `App.vue` (`--ok` for closed); no hex in components.
- `resolved` is removed from `Severity`; closed is a status. `Severity = 'query' | 'risk' | 'logic'`.
- A CSS class used by more than one component lives in `App.vue`'s global block (a scoped copy renders unstyled elsewhere).
- Run browser tests one at a time under `systemd-run --user --scope -p MemoryMax=1500M`; never use real client files for screenshots (`examples/sample-schedule.xer` only).
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01UoNs2TKPTMsGW8dQnzKTBh`.
- Release is 1.17.0 (frontend/package.json via `npm version 1.17.0 --no-git-tag-version`, `backend/main.py`, CHANGELOG).

## Review Focus

- Activities with an empty or duplicate `task_code` (Project files can have them): such a note is keyed `#<task_id>` and re-matches only while that id exists; it must not collide with another note or throw.
- Opening the same file twice (or reloading) must not migrate twice, duplicate notes, or lose an unmatched one.
- Corrupt or foreign `localStorage` JSON for the key loads as no notes, without throwing.
- Re-linking an unmatched note to an activity that already has a note is refused with a message; nothing is overwritten.
- An unmatched note re-attaches by itself when a later file contains its code again.
- Switching project inside a multi-project `.xer` loads that project's notes (session rebuilt per project), never the previous project's.

---

### Task 1: The note store (`annotations.ts`)

**Files:**
- Modify: `frontend/src/utils/annotations.ts`
- Modify: `frontend/src/utils/annotations.test.ts`

**Interfaces:**
- Produces (all exported from `utils/annotations.ts`):
  - `type NoteStatus = 'open' | 'closed'`; `Severity = 'query' | 'risk' | 'logic'`; `SEVERITIES`, `SEVERITY_LABELS` updated; `NOTE_STATUS_LABELS: Record<NoteStatus, string>`.
  - `interface Provenance { file: string; dataDate: string | null; migrated?: boolean }`
  - `interface Annotation { severity: Severity | null; note: string; status: NoteStatus; updatedAt: number; raisedIn: Provenance; closedIn?: Provenance; callout?: CalloutOffset }`
  - `type Annotations = Record<string, Annotation>` (key = open file's `task_id`)
  - `interface UnmatchedNote extends Annotation { code: string }`
  - `interface NotesView { annotations: Annotations; unmatched: UnmatchedNote[] }`
  - `interface NoteSession { projectKey: string | null; file: string; dataDate: string | null; codeById: Record<number, string>; idByCode: Record<string, number> }`
  - `openNotes(schedule: Schedule, file: string): { session: NoteSession } & NotesView` (migrates a pre-1.17 store on first call)
  - `saveAnnotation(s: NoteSession, taskId: number, patch: { severity: Severity | null; note: string }): NotesView` (new note: `status 'open'`, `raisedIn` = this file; editing keeps status, provenance and callout)
  - `removeAnnotation(s, taskId): NotesView`; `setCallout(s, taskId, callout: CalloutOffset | null): NotesView`
  - `setStatus(s, taskId: number, status: NoteStatus): NotesView` (closing sets `closedIn` = this file; reopening deletes it)
  - `setUnmatchedStatus(s, code: string, status: NoteStatus): NotesView`; `deleteUnmatched(s, code): NotesView`
  - `relinkUnmatched(s, code: string, taskId: number): NotesView | { error: string }` (error when the target already has a note)
  - `NoteFilter = '' | 'any' | 'open' | 'closed' | 'unflagged' | Severity`; `matchesNoteFilter(a, f)`; `NOTE_FILTER_LABELS` (existing semantics; `open`/`closed` match on status; `any` matches both).
- Consumes: `Schedule` from `types/schedule` (`activities[].task_id`, `.task_code`; `project.proj_short_name`, `project.data_date`).

- [ ] **Step 1: Write the failing tests** in `annotations.test.ts` (install a `localStorage` stub as the existing test does). Names and key assertions:
  - `matches a note to the same code under a different task_id`: save on file A (`CODE-1` → id 5); `openNotes` file B (`CODE-1` → id 99); `annotations[99].note` equals the saved text, `unmatched` is `[]`.
  - `a note whose code is missing becomes unmatched, not lost`: open a file without `CODE-1`; `unmatched[0].code === 'CODE-1'`; reopen file A → it is matched again and `unmatched` is `[]`.
  - `closing records closedIn, reopening clears it`: `setStatus(..., 'closed').annotations[id].closedIn.file === 'B.xer'`; `setStatus(..., 'open')` → `closedIn` undefined.
  - `editing keeps status, provenance and callout`.
  - `migrates the pre-1.17 format once`: store `{ "5": { severity: 'resolved', note: 'x', updatedAt: 1 } }` under the old key, schedule with id 5 = `CODE-1` and ids absent for `"7"`; after `openNotes`: note 5 has `status 'closed'`, `severity null`, `raisedIn.migrated === true`; note 7 is in `unmatched` with code `#7`; a second `openNotes` returns identical results and `localStorage` holds `v: 2`.
  - `activities without a unique code are keyed #<task_id>`: two activities share `task_code 'DUP'`, one has `''`; saving a note on each yields three distinct stored keys and no throw.
  - `corrupt storage loads as no notes`: `localStorage` value `'{not json'` → `annotations` `{}`.
  - `relink moves an unmatched note onto an activity, keeps provenance`; `relink onto an activity with a note returns { error }` and changes nothing.
  - `matchesNoteFilter`: `open`/`closed`/`any`/`unflagged`/severity cases.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/utils/annotations.test.ts` — expect FAIL (missing exports).
- [ ] **Step 3: Implement** the interface above. Persist `{ v: 2, notes }` under the existing key `schedule-app:annotations:<projectKey || 'default'>`; stored keys are `task_code`, or `#<task_id>` when the code is empty or shared by another activity. Build `codeById`/`idByCode` in `openNotes` from the activities with that rule. Detect the old format by the absence of `v` and convert with `codeById` (old `resolved` → `status 'closed'`, `severity null`; others `status 'open'`; `raisedIn = { file, dataDate, migrated: true }`; ids not in the file keep key `#<id>`). Never throw on bad JSON or full storage (as today).
- [ ] **Step 4: Run** the same command — expect PASS; then `npx vitest run` — expect all pass.
- [ ] **Step 5: Commit** `git add frontend/src/utils/annotations*.ts && git commit` (`Notes: store by activity code with status and provenance`).

---

### Task 2: Wire the store into the app and the editor

**Files:**
- Modify: `frontend/src/App.vue` (import at ~425; `annotations` data ~497; `loadAnnotations` call ~778; methods ~885-893; `annotationCount` ~637; `.annotation-dot.sev-resolved` ~1226)
- Modify: `frontend/src/components/AnnotationEditor.vue`, `ActivityDetailDrawer.vue` (event pass-through only), `GanttChart.vue`/`CriticalPathGraph.vue` (`sev-resolved` styles → closed)

**Interfaces:**
- Consumes: everything from Task 1.
- Produces: App data `noteSession: NoteSession | null` and `unmatched: UnmatchedNote[]`; methods `setAnnotation(taskId, patch)`, `removeAnnotationFor`, `setCalloutFor` (unchanged signatures), new `setNoteStatus(taskId: number, status: NoteStatus)`; AnnotationEditor emits `status` (`NoteStatus`).

- [ ] **Step 1: Write a failing component-free test** is not practical here; instead pin behaviour with the browser script in Step 5. Make the changes first.
- [ ] **Step 2: App.vue** — where a file is parsed (the `loadAnnotations(...)` line) call `openNotes(parsed, this.currentFilename)` and store `noteSession`, `annotations`, `unmatched`; every mutator passes `noteSession` and assigns the returned `NotesView` to `annotations` and `unmatched`. `projectKey` stays for unrelated callers. Keep `annotationCount` counting matched notes.
- [ ] **Step 3: AnnotationEditor.vue** — remove the `resolved` chip (follows `SEVERITIES`); add an Open/Closed toggle button (class `status-toggle`, `aria-pressed`) shown only for a saved note, emitting `status`; under the head show `Raised in <file> (<DD-MMM-YY>)` and, when closed, `· closed in <file> (<date>)` using `formatDate` from `utils/format`; a `migrated` provenance reads `Raised before 1.17 (<file>)`. Closed state styles with `--ok`. Replace the `sev-resolved` rules in `App.vue`, `GanttChart.vue`, `CriticalPathGraph.vue`, `ReviewView.vue`, `AnnotationEditor.vue` with `.is-closed` equivalents (same colour tokens).
- [ ] **Step 4: Build and unit tests** — `cd frontend && npm run build && npx vitest run`; expect no type errors, all pass.
- [ ] **Step 5: Browser check** (scratchpad script, sample file, memory-capped): add a note, close it (editor shows "closed in sample-schedule.xer"), reload the page and reopen the file → note still closed; load a copy of the sample whose `task_id`s are all shifted (edit the `task_id` column of `TASK` and the `TASKPRED` references in a scratchpad copy) → the note is on the same activity code.
- [ ] **Step 6: Commit** (`Notes: open/closed toggle and provenance in the editor`).

---

### Task 3: Gantt filter and closed-note dots

**Files:**
- Modify: `frontend/src/utils/ganttFilter.ts` (`noteOptions`), `frontend/src/components/GanttFilterBar.vue`, `GanttChart.vue` (note dot rendering, `.g-note-dot`, label `annotation-flag`)
- Test: `frontend/src/utils/ganttFilter.test.ts` (extend if present, else `annotations.test.ts`)

**Interfaces:**
- Consumes: `NoteFilter`, `matchesNoteFilter`, `NOTE_FILTER_LABELS` (Task 1).
- Produces: `noteOptions(activities, annotations)` returns options for `any`, `open`, `closed`, `unflagged` and each severity present, with counts.

- [ ] **Step 1: Failing test** `noteOptions counts open and closed notes separately`: two open, one closed → `open` count 2, `closed` count 1, `any` 3.
- [ ] **Step 2: Run** `npx vitest run src/utils` — FAIL.
- [ ] **Step 3: Implement** `noteOptions`; in `GanttChart.vue` a closed note's dot and label flag render only when the Notes filter is `any` or `closed`, faint (opacity ≈ 0.45, `--ok`); open notes unchanged. Print output unchanged for open notes.
- [ ] **Step 4: Run** `npx vitest run` and `npm run build` — PASS.
- [ ] **Step 5: Commit** (`Gantt: Open and Closed in the notes filter; closed dots off by default`).

---

### Task 4: Review page — Unmatched notes, status, report

**Files:**
- Modify: `frontend/src/utils/review.ts` (`ReviewNote` gains `status`, `provenance`; open first), `frontend/src/components/ReviewView.vue`, `frontend/src/App.vue` (props/events), `frontend/src/utils/export.ts` (`exportReviewReport`, `formatNoteText`), `frontend/src/utils/exportHtml.ts` only if it needs the new section
- Test: `frontend/src/utils/review.test.ts` (create if absent)

**Interfaces:**
- Consumes: `UnmatchedNote`, `setUnmatchedStatus`, `deleteUnmatched`, `relinkUnmatched` (Task 1) via App methods `closeUnmatched(code)`, `deleteUnmatchedNote(code)`, `relinkUnmatchedNote(code, taskId)`.
- Produces: `ReviewNote { code; name; severity; note; status: NoteStatus; raisedIn: string; closedIn?: string }`; `buildReview` signature unchanged.

- [ ] **Step 1: Failing test** `review lists open notes before closed ones and carries status`: two notes, one closed → `r.notes[0].status === 'open'`.
- [ ] **Step 2: Run** `npx vitest run src/utils/review.test.ts` — FAIL.
- [ ] **Step 3: Implement** `review.ts`. In `ReviewView.vue` add, above Review notes and only when `unmatched.length`, a section "Unmatched notes" `<h3>Unmatched notes <em>{n}</em></h3>` with a one-line explanation ("These notes are on activity codes that are not in this file."); each row: code, note text, raised-in, buttons **Close**/**Reopen**, **Re-link** (an inline activity search reusing the app's existing activity search, picking one calls `relinkUnmatchedNote`; on `{ error }` show it inline), **Delete** (confirm). Review notes list shows status and `Raised in … · closed in …`. `exportReviewReport` and `formatNoteText` add Status and Raised/Closed lines and an "Unmatched" sheet/section when any. Closed styling uses `--ok`.
- [ ] **Step 4: Run** `npx vitest run`, `npm run build` — PASS.
- [ ] **Step 5: Browser check**: sample file, add a note, open a scratchpad copy of the sample with that activity removed → Review shows it under Unmatched notes; Re-link to another activity moves it; refused when the target already has a note.
- [ ] **Step 6: Commit** (`Review: Unmatched notes, note status and provenance`).

---

### Task 5: Docs, audit, release 1.17.0

**Files:**
- Modify: `CHANGELOG.md`, `README.md` (review-notes paragraph), `docs/METHODOLOGY.md` (only if it mentions notes), `backend/main.py`, `frontend/package.json`

- [ ] **Step 1: Docs** — CHANGELOG `[1.17.0]` (Added: status, provenance, code-keyed matching, Unmatched notes, Gantt filter; Changed: `Resolved` severity is now the Closed status, existing notes migrate on first open; storage format v2); README says what carries forward and that notes stay in this browser; confirm SECURITY.md still accurate.
- [ ] **Step 2: Verify** `cd frontend && npm run build && npx vitest run`; `cd .. && .venv/bin/python -m pytest -q` (expect exit 0); start the backend, run `npm run audit:ui -- http://localhost:8000/` under the memory cap — "no findings".
- [ ] **Step 3: Commit, push, deploy and release** with the established recipe (`npm run build`, sync the whole image dir to f0nix, `dc-web-rec schedule-app`, check `/openapi.json` version is 1.17.0, commit `~/docker` on f0nix, `npm run build:standalone`, tag `v1.17.0`, `gh release create` with the standalone zip).
