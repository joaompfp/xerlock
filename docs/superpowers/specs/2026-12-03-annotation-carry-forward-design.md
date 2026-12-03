# Review notes carried forward across submissions

Status: awaiting approval · Size: a feature, one release (1.17.0)

## Intent

A planner reviews a contractor's programme month after month. Today the app keeps notes
per project name but keys them by P6 `task_id`, which can be renumbered between exports,
and a note has no status: nothing says what is still wrong versus what was fixed. Three
planner personas independently asked for the same thing: when a new draft is opened, last
time's notes come with it, each one open or closed, so "what did I raise, what did they fix,
what is still there" is one look. The reviewer closes a note by hand; the app never decides.

## Goals

- A note is tied to the activity's **code** (`task_code`), the identity that survives re-export.
- Each note has a **status**, open or closed, set by the reviewer with one click.
- Each note records the submission it was raised in and (once closed) the one it was closed in.
- A note whose code is not in the open file is never lost and never silent: it appears in an
  **Unmatched notes** list on the Review page, where the reviewer can close it or re-link it.
- Existing notes migrate with no loss.

## Non-goals

- No automatic closing or suggestions ("float recovered", "activity complete").
- No per-draft history of a note's text (see Approaches, B). Only raised-in and closed-in.
- No matching across a renamed project (notes load by `proj_short_name`, as today).
- No server storage; notes stay in this browser (`localStorage`), as SECURITY.md says.

## Anti-goals

Hidden review work (a note quietly detached or dropped); a new always-on layer on the Gantt
(new layers are off by default or muted); any control hidden in an overflow menu.

## Approaches

- **A. One living note set per programme.** (Chosen.) Notes stay in `localStorage` under the
  project short name; each gains `taskCode`, `status`, `raisedIn`, `closedIn`. Small, shows
  the current state of every note with its provenance; no per-draft text history.
- **B. Notes per snapshot in IndexedDB.** Full audit trail, but ties review work to the
  snapshot register (an unsaved file has nowhere to keep notes; deleting a snapshot could
  delete review work), needs callouts and markup treated the same, and the copies can drift.
  Not chosen; A's `raisedIn`/`closedIn` are the groundwork if it is wanted later.

## Design

**Storage** (`utils/annotations.ts` owns it; nothing else sees the format). The persisted
set is keyed by `taskCode` and versioned: `{ v: 2, notes: { [taskCode]: Note } }` under the
existing key. `Note` = `severity` (`query|risk|logic|null`), `note`, `status` (`open|closed`),
`updatedAt`, `raisedIn`, `closedIn?` (each `{ file, dataDate }`), `callout?`.

**In memory** the rest of the app keeps its current shape, `Annotations` keyed by `task_id`
of the open file, so no view changes how it looks a note up. `loadAnnotations` takes the
parsed schedule, resolves each stored code to that file's `task_id`, and returns both the
matched map and the list of unmatched notes; saving converts back to codes. The encapsulation
means the id-to-code translation lives in one module.

**Migration.** A stored object without `v` is the old format (keyed by `task_id`). It is
converted the first time a file opens, using that file's id-to-code map; ids not in the file
become unmatched notes rather than being dropped. Severity `resolved` becomes `status:
closed` with severity `null`; `resolved` is removed from `Severity` (its colour moves to the
closed status). `raisedIn` for migrated notes is the file that is open, marked as "migrated".

**Provenance.** On first save a note records `raisedIn` = the open file's name and data date;
closing records `closedIn`; reopening clears it. Re-linking an unmatched note rewrites its
code and keeps its provenance.

**UI** (controls on the bar, no menus). The note editor gets an Open/Closed toggle beside the
severity chips, and shows "Raised in X · closed in Y". Review gets an **Unmatched notes**
section at the top, shown only when there are any: each row has the code, the note text, and
Close / Re-link / Delete. The Gantt notes filter gains Open and Closed; closed notes draw as
a faint dot, off by default behind that filter. The Review report and export list status and
provenance.

## Constraints

- Notes never leave the browser; the lock promise and SECURITY.md wording stay true.
- Existing tests keep passing; the Gantt/print behaviour for open notes is unchanged.
- Multi-project `.xer`: notes are keyed by project short name, codes are unique within it.

## Left to the builder

Exact visuals of the toggle and the Unmatched list (follow the existing chips and Review
sections); the re-link picker's search (reuse the activity search); test layout. Tests must
cover migration (including `resolved` and ids missing from the file), code re-attachment
across two files whose `task_id`s differ, unmatched/re-link/close, and provenance.

## Docs

CHANGELOG, README (Review notes), METHODOLOGY if notes are mentioned, in-app text; keep
SECURITY.md's "kept in this browser" wording accurate.
