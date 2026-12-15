# Scenario tools: the risk simulation and the what-if sandbox

Two analyses reschedule a schedule in memory and report what would change. Neither writes
a schedule, and neither weakens the read-only promise: the file is still parsed in memory,
never stored, never modified. The what-if report is a comparison against the file; the risk
simulation is a distribution of finishes. Neither output can be mistaken for a programme.

Both run on the same CPM engine that reproduces the file's own dates (`opencpm/p6.py`), and
both refuse to run unless that engine has already reproduced the file exactly.

## Shared preconditions

`backend/scenario.py` rebuilds the engine's input from the structure the API serves — the
`POST /api/upload` response — and then reschedules from it. Before any analysis:

1. The file must be a **Primavera P6 file** (`.xer` or P6 XML). A Microsoft Project file is
   refused: its engine input needs the XML's own fields (elapsed durations, levelling
   delays, summary logic), which the served structure does not carry, and a rebuild would
   describe a different programme.
2. `project.recalculation.supported` must be true and `differing` zero. A file the engine
   refused, or one whose stored dates it cannot reproduce, has no trustworthy scenario.
3. The rebuild is **self-checked**: the engine reschedules from the served structure and
   compares its dates and float with the file's stored values for every unstarted activity.
   Any difference refuses the run and names the activities.

The self-check compares unstarted activities only: P6 writes an active activity's original
early dates in `early_start_date` and its remaining ones in `restart_date`, and the served
shape carries the former.

## API

```
POST /api/scenario
Content-Type: application/json

{ "kind": "qsra" | "whatif" | "recalculate", "schedule": <the POST /api/upload response>, "options": { ... } }
```

`schedule` is the full upload response object; only `project`, `activities` and `calendars`
are read. Nothing is stored. A refusal is `422` with the reason in `detail`; an unknown
`kind` is `400`.

The app itself never calls this route. It runs the same Python in the browser under Pyodide,
in the same worker that parses files, so a schedule the user never uploaded does not start
travelling because a simulation needs a CPU. The route exists for integrations (the p6 MCP,
CI, a review pipeline).

## Risk simulation (`kind: "qsra"`)

```
options: {
  iterations: 200,     // 50..2000
  seed: 1,             // same file + seed + factors = same figures
  low: 0.9,            // triangular factors on remaining duration
  mode: 1.0,
  high: 1.3,
  tornado_top: 12,     // 0..25 one-at-a-time activities
  target: "2026-09-30 17:00"   // optional; defaults to PROJECT.plan_end_date,
                               // else the latest target_end in the file
}
```

Each iteration samples every incomplete, non-LOE/WBS activity's remaining duration from a
triangular distribution (inverse CDF, `random.Random(seed)`), reschedules the network with
the forward pass alone (`cpm.ForwardPass`), and records the project finish. Durations are
**independent**: no common-cause factor is modelled, so the spread is understated where
several trades slip together. Figures are not comparable with P6's QSRA or with a risk
register.

Response (`schema: "xerlock.qsra/1"`):

| Field | Meaning |
|---|---|
| `baseline` | The deterministic finish (`finish`, `finish_activity`), critical count and the basis (`Longest Path (recomputed)` or `total float <= X h`) |
| `finish.p10/p50/p80/p90`, `mean`, `min`, `max` | The sampled finish distribution; percentiles by linear interpolation between order statistics |
| `finish.p50_delta_days`, `p80_delta_days`, `p90_delta_days` | Working days from the deterministic finish, on the default calendar |
| `finish.baseline_percentile` | Where the deterministic finish sits in the distribution (0.04 = 4% of runs finished earlier) |
| `target.date`, `target.source`, `target.probability` | The target date, where it came from, and the share of runs finishing on or before it |
| `histogram` | 20 bins between the earliest and latest sampled finish |
| `tornado` | One-at-a-time sensitivity: the largest activities on the baseline Longest Path, each at `low` and `high` with every other activity at `mode`; `span_hrs` / `span_days` |
| `self_check` | The rebuild check that ran before the first iteration |
| `iterations`, `seed`, `factors`, `sampled_activities`, `elapsed_ms` | Provenance |

## Recalculation (`kind: "recalculate"`)

No options. Returns `schema: "xerlock.recalculated/1"`: for every activity the engine places (not completed
work, not WBS summaries) its `es`, `ef`, `ls`, `lf`, `tf`, `ff`, `critical` (by the project's own definition),
`longest` (on the Longest Path as the parser traces it) and `driving` predecessors; `project`, the figures the
parser derives from the activities (range, counts, CPLI), recomputed; `options`, what the engine used (progress
mode, float type, lag calendar, critical basis, data date); `differing` and `differs` (per activity, the fields
where the file's own recalculation report found its stored value wrong); `warnings`. It works on a file whose
stored dates are out of date, which the other two kinds refuse. Nothing is replaced: the page that shows these
values marks every one as XERlock's (docs/METHODOLOGY.md, "Recalculated values").

## What-if sandbox (`kind: "whatif"`)

```
options: {
  operations: [
    { "op": "remove_constraint", "task_id": 123 },
    { "op": "set_duration", "task_id": 124, "days": 12 },
    { "op": "add_link", "pred": 101, "succ": 124, "type": "PR_FS", "lag_days": 0 },
    { "op": "remove_link", "pred": 102, "succ": 124 },
    { "op": "add_fragnet",
      "activities": [ { "ref": "VO-1", "name": "Variation works", "days": 10 } ],
      "links": [ { "pred": 118, "succ": "VO-1" },
                 { "pred": "VO-1", "succ": 119, "type": "PR_FS", "lag_days": 0 } ] }
  ],
  "basis": "file" | "recalculated"      // optional, default "file"
}
```

`basis: "file"` requires the engine to reproduce the dates the file stores, so the baseline is the file's own;
a file whose stored dates are out of date is refused. `basis: "recalculated"` is for such a file: the baseline
is XERlock's recalculation of it, nothing is checked against the stale dates (`self_check.self_checked` is
`false`, `differing` says how many activities the file stored wrongly), and the result says `basis:
"recalculated"` so no figure can be read as the file's own.

A **fragnet** (`add_fragnet`) proposes a few new activities and the relationships that tie them in. Each
activity has a `ref` (its ID: text with a letter in it, not already used by an activity of the file or of an
earlier fragnet), an optional `name` and `days` (working days; zero makes a milestone). A relationship end is a
`ref` of this fragnet or the number (`task_id`) of an activity of the file; at least one relationship must tie the
fragnet to the file, and a relationship between two activities of the file is not a fragnet's to add. The
proposed activities take the project's default calendar and carry no constraint, resource or progress; the
`applied` entry says so, and names an activity nothing follows (it moves the finish only if it ends after
everything else) or that has no predecessor (it starts at the data date). Loops through the file's logic are
refused like any other.

Operations are applied to the in-memory copy in order. `set_duration` sets remaining
duration in working days on the activity's own calendar; `add_link` measures a lag in the
successor's days. Each operation is validated and the first invalid one names the change
and the activity. A change that creates a logic loop is refused with the loop's activities.

Response (`schema: "xerlock.whatif/1"`):

| Field | Meaning |
|---|---|
| `applied` | What each operation did, in words (`CS_MEOB 2026-09-15 16:00 removed`) |
| `baseline`, `scenario` | Finish, finish activity, critical count and basis before and after |
| `finish_delta_hrs`, `finish_delta_days` | The finish movement in working time on the default calendar (positive = later) |
| `added` | The activities a fragnet proposed, with the engine's start, finish, total float and whether each is critical on the copy; `[]` when no change added any. They are not in the file and are never listed in `changed` |
| `changed` | Every activity whose start, finish or total float moved (or whose criticality changed), with before/after values and deltas; capped at 500, `truncated` says so |
| `changed_count`, `newly_critical`, `left_critical` | Counts and the activity codes that entered or left the critical set |
| `self_check` | The rebuild check that ran before the edits |
| `basis` | `file` or `recalculated`: whose dates the baseline is |

The comparison is exportable from the What-if view as an `.xlsx` (summary + changed
activities). No schedule file is produced, by design.

## Reproducing a figure

Both reports are deterministic given the same input, options and seed: the sampling uses
Python's `random.Random`, the lists have fixed orders, and the only time-dependent field is
`elapsed_ms`. The figures can be rebuilt from the JSON by posting the same `schedule` and
`options` to `/api/scenario`.
