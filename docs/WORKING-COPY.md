# Working copies

A working copy is a derived `.xer`: the file you loaded, with a listed set of edits written into
it, plus a manifest that records what changed. The file you loaded is never modified.

The review path stays read-only. A working copy is a separate artefact you ask for, from a view
named for it, and it is produced whole or not at all.

## Why the file is edited rather than rebuilt

XERlock reads a schedule by rebuilding it: `backend/recalc.py` reschedules the network and the
result is compared with the dates the file stores. A review can be trusted because that
comparison passes.

Writing takes the opposite approach. The writer (`backend/xerwrite.py`) does not rebuild the
`.xer` from the parsed model, because the model carries what the views need and not all 61 TASK
columns, nor the 20 other tables a real export holds. A rebuild would silently drop every field
nobody modelled. So the writer edits the file's own text:

- every row is held as the bytes it arrived as, and only the cells an edit names are rewritten;
- an untouched line is re-emitted byte for byte, so a `cp1252` export stays `cp1252` and keeps
  its CRLF endings;
- a value that cannot be encoded in the file's encoding is refused, not written as `?`;
- the batch is transactional: one refused edit and no file is produced.

The manifest's `diff` is computed while writing, not by comparing two files afterwards, and the
writer checks its own promise before returning: the number of `-` lines equals the rows it
replaced or deleted, and the number of unchanged lines equals the source's count minus those.

## What a working copy changes, and what it does not

It changes data: `task_name`, `remain_drtn_hr_cnt` (and `target_drtn_hr_cnt` on an activity that
has not started), constraint fields, `TASKPRED` rows, and `TASKMEMO` notebook topics.

It does not reschedule, except in the one copy that exists to. The early dates, late dates and
floats in the file are P6's stored results; P6 recomputes them on open or on F9. Writing dates from
this app's engine into a copy that also carries edits would put two different programmes in one
file, so every copy of the kinds below keeps the source's dates and the manifest says so. Until
such a file is rescheduled, XERlock's own recalculation will report it as not reproducing its
stored dates: that is the edit showing, not a fault. The exception is the **rescheduled working
copy** (below), which does nothing else.

## Edits

`POST /api/working-copy` takes a `.xer` and a JSON array of edits. Ids are P6's `task_id`, not
activity codes, so the API contract does not depend on how activities are named.

```json
[
  {"op": "set_name", "task_id": 136820, "name": "DH117 - Vesda pipes on ceiling (rev A)"},
  {"op": "set_duration", "task_id": 136820, "days": 10},
  {"op": "remove_constraint", "task_id": 136821},
  {"op": "add_link", "pred": 136857, "succ": 136821, "type": "PR_SS", "lag_days": 2},
  {"op": "remove_link", "pred": 136857, "succ": 136821},
  {"op": "set_note", "task_id": 136820, "text": "Please confirm the load case before the pour."}
]
```

Refusals name the edit and the reason:

| Situation | Message |
|---|---|
| Activity id not in the file | `Edit 1 (set_name): activity 99 is not in this file.` |
| Duration on a milestone or completed work | `... is a milestone; it has no duration.` |
| Relationship that duplicates an existing one | `... already links to ...; remove that relationship first` |
| Relationship that would close a loop | `... would close a loop. P6 would reject the file.` |
| Note on an export with no notebook table | `This export has no TASKMEMO table, so there is nowhere to record that change.` |
| Text the file's encoding cannot store | `... has a character this file cannot store: it is cp1252 encoded` |
| Two activities in different projects | `... are in different projects; external relationships are not written here.` |

`set_duration` is working days on the activity's own calendar (`CALENDAR.day_hr_cnt`), the same
conversion the what-if sandbox uses. `set_note` writes the text as a P6 notebook topic, filed
under the export's task notebook type (preferring `General`), prefixed with the app version and
date so a topic that travels alone says where it came from.

## Progress edits

Five edits for the state of the work rather than its logic (issue #102, phase 3). Dates are
`YYYY-MM-DD HH:MM`, always in full: a date with no time of day would be a time the writer invented.

| Edit | Writes | Rules |
|---|---|---|
| `{"op": "set_data_date", "date": ...}` | `PROJECT.last_recalc_date` | A warning, not a refusal, if actual dates in the file are after it |
| `{"op": "set_actual_start", "task_id": n, "date": ...}` | `act_start_date`; `status_code` to `TK_Active` if it was not started | Not after the data date; not after a completed activity's own finish |
| `{"op": "set_actual_finish", "task_id": n, "date": ..., "start": ...}` | `act_end_date`, `status_code` to `TK_Complete`, `remain_drtn_hr_cnt` to 0, `phys_complete_pct` to 100 (not for percent by duration) | Needs an actual start (the edit's `start` gives one for work that has none); not before the start, not after the data date |
| `{"op": "set_percent_complete", "task_id": n, "pct": ...}` | By physical %: `phys_complete_pct`, remaining untouched. By duration %: `remain_drtn_hr_cnt` = original duration x (1 - pct) | Only on work in progress, strictly between 0 and 100 (the actual start is 0%, the actual finish 100%); **refused for percent by units**, which depend on resources the writer does not model |
| `{"op": "set_constraint", "task_id": n, "type": ..., "date": ...}` | `cstr_type`, `cstr_date` (the primary constraint) | The nine P6 types; every type but ALAP needs a date, ALAP takes none; not on completed work; a warning that P6 ignores a start constraint on started work |

None of these touches suspend and resume, expected finish or resource-driven progress. Each is
validated before anything is written, and one refusal aborts the whole batch.

**Edit, then recalculate.** `reschedule` may follow any of the above (and the older edits) in the
same copy, wherever it is listed: it runs last, reads the file as the edits leave it, and writes the
engine's dates, so the dates follow the progress. The copy then carries the same manifest block and
the same gate as a copy that only reschedules, and says its dates are XERlock's, not P6's. Without
`reschedule` the copy keeps the source's dates and the manifest says so.

## The rescheduled working copy

`{"op": "reschedule"}`, alone or last in a list of the edits above. For a file exported
without a recalculation in P6: the same .xer with the dates, float and longest-path flags of every
activity that is not complete rewritten from XERlock's engine, cell by cell, in the cells P6 fills:
`early_start_date`, `early_end_date`, `late_start_date`, `late_end_date`, `restart_date`,
`reend_date`, `rem_late_start_date`, `rem_late_end_date`, `total_float_hr_cnt`,
`free_float_hr_cnt`, `driving_path_flag`; and `PROJECT.scd_end_date`, the project finish. That
convention was read off a real P6 export: the remaining dates equal the early and late ones, and
the project finish equals the latest early finish. WBS summary activities, where the file has them,
are written as the span of their children (labelled unverified: no file checked has one). Only
cells whose value changes are written, so a file that is already current produces an identical copy.

What it does not write: completed activities (P6 gives them dates from the data date and the
backward pass; that has not been checked against more than one export, so it is not claimed), the
data date (`last_recalc_date` is the engine's input and stays), remaining durations, and anything
about resources.

**The gate.** Before a copy is handed over it is read back by the same reader the page uses, and
must reproduce its own dates with zero differences; otherwise no file is produced. The manifest
records that check (`rescheduled.round_trip`), the engine version, the settings used (progress mode,
float type, lag calendar, critical basis, data date), how many activities were rewritten, how many
stored dates were wrong, the warnings, and what was deliberately not written, and states in words
that the dates were recalculated by XERlock and not by Primavera P6.

**Refused**, by name, because XERlock would have to approximate: a file the engine does not model
(resource-dependent activities, cross-project relationships, a logic loop, no data date), a file
with float path numbers on its relationships, and a file that schedules with expected finish dates
(P6 would have rewritten remaining durations to meet them).

**Warned.** If many unconstrained activities not yet started are stored more than a day later than
their logic puts them, the file may have been resource-levelled, which the copy drops; this is a
heuristic and is labelled as one.

## The manifest

`schema: xerlock.workingcopy/1`. The app downloads it as `<name> - working copy.xerlock.json`;
the API returns it in the response body along with the file as base64.

```json
{
  "schema": "xerlock.workingcopy/1",
  "generated_by": {"app": "XERlock", "version": "1.19.0"},
  "generated_at": "2026-12-09T12:00:00Z",
  "source": {"filename": "LIS10-Draft 53 - TP.xer", "sha256": "...", "size_bytes": 404007,
             "encoding": "cp1252", "project": {"proj_id": 4648, "short_name": "LIS10-Draft 53 - TP"}},
  "result": {"filename": "LIS10-Draft 53 - TP - working copy.xer", "sha256": "...", "size_bytes": 404379},
  "edits": [{"n": 1, "op": "set_duration", "task_code": "CON-L1-DH117-040",
             "detail": "remaining 64 h -> 80 h (10 d at 8 h/day)",
             "cells": [{"table": "TASK", "field": "remain_drtn_hr_cnt", "before": "64", "after": "80"}]}],
  "diff": {"lines_replaced": 1, "lines_added": 1, "lines_removed": 0, "lines_changed": 2,
           "truncated": false, "text": "--- source (...)\n+++ working copy (...)\n@@ ...@@"},
  "verification": {"method": "...", "unchanged_line_share": 0.99963},
  "notes": ["Dates are the source's. P6 recalculates when the file is opened ..."],
  "warnings": ["..."]
}
```

## Answering "was this schedule changed?"

Two hashes and a diff:

- `sha256 <file>` equal to `source.sha256` means the file is the one that was submitted.
- Equal to `result.sha256` means it is the working copy, unaltered.
- Neither, and you are looking at a third file. Compare it against the diff to see how.

The view does this check itself: drop a `.xer` on "Check a file against these hashes" and it
says which of the two it is, or neither. That is the whole answer, and it does not depend on
trusting the app that produced the file.

## Limits

- **P6 `.xer` only.** A Microsoft Project file or a P6 XML export is a different document with a
  different writer; the view says so instead of producing something that only looks right.
- **No new or deleted activities.** Adding a TASK row means inventing a WBS id, calendar,
  numbering and dates; a working copy is for the changes a review actually asks for.
- **No rescheduling** except by the rescheduled copy, below, which stands alone.
- **Comments need the export to carry notebook tables.** Most P6 exports do; a cut-down one does
  not, and the refusal says which table is missing. The view reads the file's raw tables, so the
  note option and "Carry review notes" are disabled with that reason before the batch is built,
  rather than refusing the whole write at the end.
- **The source's bytes must be in the page.** A schedule reopened from the browser's cache has no
  file behind it, so the view asks for the file again rather than editing a copy of a copy.

## In the app

Analysis → Working copy. Add changes, then "Write working copy". The view shows the journal, the
two hashes, the line diff, and downloads the file and the manifest. "Carry N review notes" turns
the open notes on activities into notebook topics in one action, which is the shortest path from
a review to a reply the contractor can read in P6.

Both directions run in the browser's Python worker (`frontend/src/workers/localParser.worker.ts`),
so the file never travels for an edit, on the hosted build and the standalone build alike.
`POST /api/working-copy` runs the same module for integrations.
