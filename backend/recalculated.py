"""
The engine's own dates, float and critical flags for every activity it places, as a result the
page can show beside what the file stored. It is how a schedule exported without a recalculation
in P6 is read: the dates come from the logic, never from the stale values, and every value is
marked as XERlock's on the page (docs/METHODOLOGY.md, "Recalculated values").

Nothing here replaces anything. The file's stored values stay in the served schedule, and
`differs` names, per activity, the fields where the file's recalculation report found the stored
value wrong, so the page can show stored and recalculated side by side.

Pure Python, no web framework: it runs under Pyodide in the browser too.
"""

from opencpm import p6 as cpm
from opencpm.paths import float_paths
from backend import scenario
from backend.scenario import NotSupported

SCHEMA = "xerlock.recalculated/1"
# P6 shows up to 20 float paths.
FLOAT_PATH_LIMIT = 20


def _iso(v):
    return v.isoformat(sep=" ", timespec="minutes") if v is not None else None


def project_figures(schedule, dates, tasks, links, cals, default_cal, placed: dict) -> dict:
    """The project-level figures the parser derives from the activities (analysis.build), recomputed from
    the recalculated ones: the range, the counts and the Critical Path Length Index. A view that shows
    recalculated activities beside the file's own project figures would contradict itself, and a chart
    drawn on the file's range would clip recalculated dates that moved beyond it."""
    starts: list = []
    ends: list = []
    for a in schedule["activities"]:
        r = placed.get(str(a["task_id"]))
        # The display-date convention: actual once started or finished, the engine's early date otherwise.
        start = scenario._dt(a.get("act_start")) or scenario._dt(r["es"] if r else a.get("early_start"))
        end = scenario._dt(a.get("act_end")) or scenario._dt(r["ef"] if r else a.get("early_end"))
        if start:
            starts.append(start)
        if end:
            ends.append(end)
    in_scope = [r for r in placed.values()]
    cpli = None
    fin = scenario.finish_activity(dates, tasks, links)
    dd = scenario._dt(schedule["project"].get("data_date"))
    if fin is not None and dd and dates[fin].tf is not None:
        cal = scenario.cal_of({t.id: t for t in tasks}, cals, default_cal, fin)
        cpl = cal.working_hours_between(dd, dates[fin].ef)
        if cpl > 0:
            cpli = {"value": round((cpl + dates[fin].tf) / cpl, 3), "cpl_hrs": round(cpl, 1),
                    "tf_hrs": dates[fin].tf, "finish_task_id": fin}
    # Completed work keeps the file's own flags: it has no recalculated float to flag.
    done = {a["task_id"]: a for a in schedule["activities"] if str(a["task_id"]) not in placed}
    return {
        "earliest_start": _iso(min(starts)) if starts else None,
        "latest_end": _iso(max(ends)) if ends else None,
        "total_critical": sum(1 for r in in_scope if r["critical"]) + sum(1 for a in done.values() if a.get("is_critical")),
        "total_longest_path": sum(1 for r in in_scope if r["longest"]) + sum(1 for a in done.values() if a.get("is_longest_path")),
        "total_negative_float": sum(1 for r in in_scope if r["tf"] is not None and r["tf"] < 0)
        + sum(1 for a in done.values() if a.get("is_negative_float")),
        "cpli": cpli,
    }


def run(schedule: dict, options: dict | None = None) -> dict:
    """Recalculate `schedule` (the structure POST /api/upload serves) from its logic and options.
    Raises NotSupported, with the reason in words, for a file the engine does not model."""
    tasks, links, cals, default_cal, opts = scenario.rebuild(schedule)
    try:
        dates = cpm.schedule(tasks, links, cals, default_cal, opts)
    except cpm.LogicLoop as e:
        raise NotSupported(f"the logic cannot be scheduled: {e}")
    crit, basis = scenario.critical_ids(schedule, dates, tasks, links)
    longest = set(scenario.longest_path_ids(dates, tasks, links))
    by_id = {t.id: t for t in tasks}
    out = {}
    for tid, d in dates.items():
        t = by_id[tid]
        # The engine gives completed work an early date to carry logic through, but P6 stores none
        # for it, and a WBS summary is a span of its children, not an activity it places.
        if t.status == cpm.COMPLETE or t.task_type == "TT_WBS" or d.es is None:
            continue
        out[str(tid)] = {
            "es": _iso(d.es), "ef": _iso(d.ef), "ls": _iso(d.ls), "lf": _iso(d.lf),
            "tf": d.tf, "ff": d.ff,
            "critical": tid in crit,
            # The Longest Path as the parser traces it from the project finish (analysis.build).
            "longest": tid in longest,
            "driving": sorted(d.driving_preds),
        }
    paths = float_paths(tasks, dates, limit=FLOAT_PATH_LIMIT)
    for fp in paths.paths:
        for tid in fp.activities:
            if str(tid) in out:
                out[str(tid)]["float_path"] = fp.number
    report = schedule["project"].get("recalculation") or {}
    project = project_figures(schedule, dates, tasks, links, cals, default_cal, out)
    differs: dict = {}
    for diff in report.get("differences") or []:
        differs.setdefault(str(diff["task_id"]), []).append(diff["field"])
    return {
        "schema": SCHEMA,
        "options": {
            "progress_mode": opts.progress_mode,
            "float_type": opts.float_type,
            "lag_calendar": opts.lag_calendar,
            "critical_basis": basis,
            "data_date": _iso(opts.data_date),
        },
        "activities": out,
        # Driving chains numbered by proximity to critical (path 1 is the longest path), with the basis
        # the numbering rests on: shown beside the number, never without it.
        "float_paths": {
            "basis": paths.basis,
            # Whether the file carries float path numbers of its own. XERlock does not read them, so where it
            # does they are not compared with ours; the page says so instead of claiming the file has none.
            "stored_in_file": bool((schedule["project"].get("schedule_options") or {}).get("float_path_stored")),
            "unassigned": paths.unassigned,
            "paths": [{"number": fp.number, "ends_at": fp.ends_at, "activities": len(fp.activities),
                       "total_float_hrs": fp.total_float} for fp in paths.paths],
        },
        "project": project,
        "differing": int(report.get("differing") or 0),
        "differs": differs,
        # The report lists at most this many differences; a count above it is still complete.
        "differs_truncated": bool(report.get("truncated")),
        "warnings": list(report.get("warnings") or []),
    }
