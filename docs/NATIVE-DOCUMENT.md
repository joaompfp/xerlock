# The native document

XERlock#139, section 2. A .xer names things by keys that belong to the file and by codes a person typed; both repeat across files and sometimes inside one. openCPM's document gives every project, WBS element, activity, relationship and calendar a UUID of its own that lasts as long as the document, and keeps what the file called it as provenance (`source`). The file's own row stays on each object verbatim (`fields`), so reading a file in loses nothing it held in those six tables (CALENDAR, PROJECT, PROJWBS, TASK, SCHEDOPTIONS, TASKPRED). Everything else the file had is declared as dropped.

The Document view (sidebar, Analysis) is the same document in the browser: it runs these functions in the page worker and uploads nothing. The rules are openCPM's (`opencpm.model`, `store`, `ops`, `translate`); these routes only carry them. They exist for integrations, like `/api/working-copy`: nothing is stored, and the app itself does not call them.

## Routes

| Route | In | Out |
| --- | --- | --- |
| `POST /api/document` | a `.xer` (form `file`, optional `project`) | `{document, loss, activities, relationships}`: the canonical JSON text and the tables of the file the document does not hold |
| `POST /api/document/ops` | `{document, operations}` | `{document, applied}`: all operations or none; a refusal is a 422 naming the operation (`operation 2: no such activity: …`) |
| `POST /api/document/xer` | `{document}` | `{xer, loss}`: the document written as a .xer, with what that file does not carry |
| `POST /api/document/mspdi` | `{document}` | `{mspdi, loss}`: the document as MSPDI, the XML Microsoft Project opens. **No calculated dates are written** (Project calculates them when it opens the file, under its own rules) and nothing here has been opened in Microsoft Project; checked by reading it back with this app's MSPDI reader |
| `POST /api/document/diff` | `{base, document}` | what changed between two states of one document, by identity, in activity codes; a 422 when they share no project id (there is no identity to compare by) |
| `POST /api/document/csv-in` | `{activities, relationships, data_date, hours_per_day?, name?}` | `{document}` from two CSV tables. A CSV carries no calendar, data date or settings: the document gets Monday to Friday of exactly `hours_per_day` (up to 12) and the data date given |
| `POST /api/document/mspdi-in` | `{xml, data_date?}` | `{document, loss}` from an MS Project XML (MSPDI) file. Reads calendars (derived ones inherit their base; dated exceptions from the Exceptions list), the outline as WBS, durations, remaining work, actual dates, constraints and links. Refuses by name what it cannot read (finish-scheduled project, elapsed or percent units, recurring exceptions, a summary task with logic, a working day with no times, a file with no status date and none given). Inactive tasks are left out with their links. The `loss` says the document schedules under P6's rules, not Project's, that the file carries none of P6's scheduling options, and that Project's calculated dates are not read |
| `POST /api/document/csv-out` | `{document}` | `{activities, relationships, loss}`: two tables and what they cannot hold (constraints, calendars, WBS, settings, other columns) |
| `POST /api/document/library` | `{document, library_id, version, names?}` | `{library}`: the document's calendars (or the named ones) as a shared library, to adopt with `adopt_library` |

## Operations

Each is a JSON object with an `op`; ids are the document's UUIDs.

- `set`: `{activity, field, value}`, a column of the activity's row. Identity columns (`task_id`, `proj_id`, `wbs_id`, `clndr_id`, …) are refused. The log records the value replaced.
- `add_activity`: `{code, name, duration_hrs, wbs?, calendar?}`. WBS and calendar default to the project's first element and its default calendar.
- `delete_activity`: `{activity}`; its relationships go with it.
- `link`: `{pred, succ, type?, lag_hrs?}`. Refused: itself, a repeat, an unknown type, and a link that would close a logic loop.
- `unlink`: `{relationship}`.
- `set_setting`: `{field, value}` on the schedule options.
- Progress, with P6's rules: `set_data_date {date}` (refused when an actual date would lie after it), `set_actual_start {activity, date}` (puts not-started work in progress), `set_actual_finish {activity, date, start?}` (completes it; needs a start), `set_percent_complete {activity, pct}` (between 0 and 100, exclusive; refused for work without an actual start and for percent by units, which depends on resources the document does not model), `set_constraint {activity, type, date?}` (a start constraint on started work is allowed and the log marks it `ignored_by_p6`). Dates are `YYYY-MM-DD HH:MM`; a date with no time is refused rather than given one.
- Structure: `add_wbs {code, name?, parent?}`, `move_activity {activity, wbs}`.
- Calendars: `add_exception {calendar, date, periods?}` (no periods is a holiday), `remove_exception {calendar, date}`, `set_weekday {calendar, weekday, periods}` (P6's numbering, 1 Sunday to 7 Saturday; a period that runs to midnight finishes at `00:00`). An edited calendar's stored text is emptied and written again from the pattern, and the loss says so.
- `adopt_library {library}`: calendars published once with an id and a version, adopted by UUID. A newer version replaces a calendar's pattern and never the calendar, so what uses it keeps using it; nothing is deleted, the default does not move, and a version the document already holds is refused.

The applied operations come back as recorded (with the ids minted and the values replaced). Replaying them onto the document they started from gives the same document.

## What a .xer written from a document does not claim

The `loss` says, in words: the tables the source had and the document never held (resources, codes, user fields, baselines), calendars whose text had to be generated from a working pattern (P6 XML keeps the pattern apart), activities created here whose other columns are empty, and values whose tab or line break had to become a space. A file read in and written out keeps every column of the six tables, and recalculates to the same dates.

The cell-edit writer (`/api/working-copy`) stays the way to edit a file you were sent: it keeps every byte it was not told to change. The document is for what the file cannot carry on its own.
