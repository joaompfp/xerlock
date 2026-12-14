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

from dataclasses import replace
from typing import Optional

from opencpm import p6 as cpm
from opencpm.halfstep import Snapshot, half_step
from backend import scenario
from backend.scenario import NotSupported, _iso


def _codes(schedule: dict, which: str) -> dict:
    """{task_id: task_code}, refusing a file where one code names two activities: matching by code would
    then be a guess, and the half-step would split the movement on it."""
    out: dict = {}
    seen: dict = {}
    for a in schedule["activities"]:
        code = a.get("task_code")
        if code in seen:
            raise NotSupported(f"the {which} file has the activity code {code!r} on two activities, so the two files "
                               "cannot be matched by code")
        seen[code] = a["task_id"]
        out[int(a["task_id"])] = code
    return out


def _snapshot(schedule: dict, which: str, ids: Optional[dict] = None, spare_from: int = 0) -> tuple:
    """The engine's input for one file. `ids` maps this file's task ids to the ids both snapshots share (the
    later file's); an activity with no counterpart gets a fresh id from `spare_from` up, so it matches nothing."""
    try:
        tasks, links, cals, default_cal, opts = scenario.rebuild(schedule)
    except NotSupported as e:
        raise NotSupported(f"the {which} file cannot be rescheduled: {e}")
    if ids is not None:
        fresh = iter(range(spare_from, spare_from + len(tasks)))
        ids = {t.id: ids.get(t.id) if ids.get(t.id) is not None else next(fresh) for t in tasks}
        tasks = [replace(t, id=ids[t.id]) for t in tasks]
        links = [replace(l, pred=ids[l.pred], succ=ids[l.succ]) for l in links if l.pred in ids and l.succ in ids]
    return Snapshot(tuple(tasks), tuple(links), cals, default_cal, opts), tasks


def run(schedule: dict, options: Optional[dict] = None) -> dict:
    """`schedule` is the later file; options["earlier"] is the earlier one (the structure the page keeps)."""
    earlier = (options or {}).get("earlier")
    if not earlier:
        raise NotSupported("the earlier file is needed: load one in Compare first")
    # The two files number their activities independently (an export renumbers), so the later file's ids are the
    # shared ones and the earlier file's activities are matched to them by activity code, as Compare matches them.
    earlier_codes, later_codes = _codes(earlier, "earlier"), _codes(schedule, "later")
    by_code = {code: tid for tid, code in later_codes.items()}
    ids = {tid: by_code.get(code) for tid, code in earlier_codes.items()}
    a, _ = _snapshot(earlier, "earlier", ids, spare_from=max(later_codes, default=0) + 1)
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
