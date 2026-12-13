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

from backend import cpm, scenario
from backend.scenario import NotSupported

SCHEMA = "xerlock.recalculated/1"


def _iso(v):
    return v.isoformat(sep=" ", timespec="minutes") if v is not None else None


def run(schedule: dict, options: dict | None = None) -> dict:
    """Recalculate `schedule` (the structure POST /api/upload serves) from its logic and options.
    Raises NotSupported, with the reason in words, for a file the engine does not model."""
    tasks, links, cals, default_cal, opts = scenario.rebuild(schedule)
    try:
        dates = cpm.schedule(tasks, links, cals, default_cal, opts)
    except cpm.LogicLoop as e:
        raise NotSupported(f"the logic cannot be scheduled: {e}")
    crit, basis = scenario.critical_ids(schedule, dates, tasks, links)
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
            "driving": sorted(d.driving_preds),
        }
    report = schedule["project"].get("recalculation") or {}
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
        "differing": int(report.get("differing") or 0),
        "differs": differs,
        # The report lists at most this many differences; a count above it is still complete.
        "differs_truncated": bool(report.get("truncated")),
        "warnings": list(report.get("warnings") or []),
    }
