"""
Half-step decomposition of the finish movement between two updates of one programme (openCPM `halfstep`):
how much of it is progress and how much is replanning, by the AACE half-step method with progress
applied first.

Both snapshots are rescheduled by the engine from their own logic, so the figures are the engine's, not
the dates either file stored; the result carries, for each snapshot, how many activities the file's stored
dates disagree with the recalculation on, so a stale file is visible, not hidden. The split depends on the
order of the two steps, and the result says so (`basis`): it is a method's answer, not a measurement of cause.

Pure Python, no web framework: it runs under Pyodide in the browser too.
"""

from typing import Optional

from opencpm import p6 as cpm
from opencpm.halfstep import Snapshot, half_step
from backend import scenario
from backend.scenario import NotSupported, _iso


def _snapshot(schedule: dict, which: str) -> tuple:
    try:
        tasks, links, cals, default_cal, opts = scenario.rebuild(schedule)
    except NotSupported as e:
        raise NotSupported(f"the {which} file cannot be rescheduled: {e}")
    return Snapshot(tuple(tasks), tuple(links), cals, default_cal, opts), tasks


def run(schedule: dict, options: Optional[dict] = None) -> dict:
    """`schedule` is the later file; options["earlier"] is the earlier one (the structure the page keeps)."""
    earlier = (options or {}).get("earlier")
    if not earlier:
        raise NotSupported("the earlier file is needed: load one in Compare first")
    a, _ = _snapshot(earlier, "earlier")
    b, tasks = _snapshot(schedule, "later")
    r = half_step(a, b, cpm.project_finish)
    if r is None:
        raise NotSupported("one of the schedules has no computable finish")
    day_hrs = 8.0
    for c in schedule.get("calendars") or []:
        if c.get("default_flag"):
            day_hrs = float(c.get("day_hr_cnt") or 8.0)
            break

    def stale(s: dict) -> int:
        return int((s["project"].get("recalculation") or {}).get("differing") or 0)

    def days(h: float) -> float:
        return round(h / day_hrs, 2)

    return {
        "schema": "xerlock.halfstep/1",
        "earlier_finish": _iso(r.earlier_finish),
        "intermediate_finish": _iso(r.intermediate_finish),
        "later_finish": _iso(r.later_finish),
        "progress_days": days(r.progress_hrs),
        "replanning_days": days(r.replanning_hrs),
        "total_days": days(r.total_hrs),
        # Activities in each file whose stored dates differ from the engine's recalculation: nonzero means
        # the figures above are the engine's, and the file's own dates would give another split.
        "stale": {"earlier": stale(earlier), "later": stale(schedule)},
        "basis": r.basis,
    }
