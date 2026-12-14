# The native document

XERlock#139, section 2. A .xer names things by keys that belong to the file and by codes a person typed; both repeat across files and sometimes inside one. openCPM's document gives every project, WBS element, activity, relationship and calendar a UUID of its own that lasts as long as the document, and keeps what the file called it as provenance (`source`). The file's own row stays on each object verbatim (`fields`), so reading a file in loses nothing it held in those six tables (CALENDAR, PROJECT, PROJWBS, TASK, SCHEDOPTIONS, TASKPRED). Everything else the file had is declared as dropped.

The Document view (sidebar, Analysis) is the same document in the browser: it runs these functions in the page worker and uploads nothing. The rules are openCPM's (`opencpm.model`, `store`, `ops`, `translate`); these routes only carry them. They exist for integrations, like `/api/working-copy`: nothing is stored, and the app itself does not call them.

## Routes

| Route | In | Out |
| --- | --- | --- |
| `POST /api/document` | a `.xer` (form `file`, optional `project`) | `{document, loss, activities, relationships}`: the canonical JSON text and the tables of the file the document does not hold |
| `POST /api/document/ops` | `{document, operations}` | `{document, applied}`: all operations or none; a refusal is a 422 naming the operation (`operation 2: no such activity: …`) |
| `POST /api/document/xer` | `{document}` | `{xer, loss}`: the document written as a .xer, with what that file does not carry |

## Operations

Each is a JSON object with an `op`; ids are the document's UUIDs.

- `set`: `{activity, field, value}`, a column of the activity's row. Identity columns (`task_id`, `proj_id`, `wbs_id`, `clndr_id`, …) are refused. The log records the value replaced.
- `add_activity`: `{code, name, duration_hrs, wbs?, calendar?}`. WBS and calendar default to the project's first element and its default calendar.
- `delete_activity`: `{activity}`; its relationships go with it.
- `link`: `{pred, succ, type?, lag_hrs?}`. Refused: itself, a repeat, an unknown type, and a link that would close a logic loop.
- `unlink`: `{relationship}`.
- `set_setting`: `{field, value}` on the schedule options.

The applied operations come back as recorded (with the ids minted and the values replaced). Replaying them onto the document they started from gives the same document.

## What a .xer written from a document does not claim

The `loss` says, in words: the tables the source had and the document never held (resources, codes, user fields, baselines), calendars whose text had to be generated from a working pattern (P6 XML keeps the pattern apart), activities created here whose other columns are empty, and values whose tab or line break had to become a space. A file read in and written out keeps every column of the six tables, and recalculates to the same dates.

The cell-edit writer (`/api/working-copy`) stays the way to edit a file you were sent: it keeps every byte it was not told to change. The document is for what the file cannot carry on its own.
