"""
Per-activity risk statistics and critical path drag, on the same CPM engine that reproduces the file.

Two things the risk view does not give per activity:

* Simulation statistics (openCPM `montecarlo`): criticality index, sensitivity and a P10-P90 finish
  band, from independent triangular duration factors. Statistics under stated assumptions, not
  forecasts and not P6's QSRA.
* Critical path drag (openCPM `drag`): how far the project finish moves when one activity's remaining
  duration is set to zero and nothing else changes. A theoretical counterfactual with unlimited
  resources, **not a saving that can be realised**: the result carries that basis and the page shows it
  beside every number.

Pure Python, no web framework: it runs under Pyodide in the browser too.
"""

import time
from typing import Optional

from opencpm import drag as drag_mod, montecarlo, p6 as cpm
from backend import scenario
from backend.scenario import NotSupported, _iso
from opencpm.worktime import ALL_HOURS

DEFAULT_ITERATIONS = 100
MAX_ITERATIONS = 300
# Drag costs one forward pass per activity, so it is computed for the largest activities on the longest path.
DRAG_TOP = 25


def _drag_basis(drags: dict, day_hrs: float) -> Optional[str]:
    """One sentence true of every row. The library's own basis names one activity's hours, so it is
    stated here without them; each row carries its own remaining duration."""
    if not drags:
        return None
    return ("theoretical CPM drag: each activity's remaining duration set to zero, one at a time, with unlimited "
            "resources; not a saving that can be realised. Days are the project default calendar's "
            f"({day_hrs:g} h per day). 0 d means the finish does not move because a parallel path of equal length "
            "holds it; a blank cell was not computed")


def run(schedule: dict, options: Optional[dict] = None) -> dict:
    o = options or {}
    try:
        iterations = int(o.get("iterations") or DEFAULT_ITERATIONS)
        seed = int(o["seed"]) if o.get("seed") is not None else 1
        low, mode, high = (float(o.get(k) or d) for k, d in (("low", 0.9), ("mode", 1.0), ("high", 1.3)))
    except (TypeError, ValueError):
        raise NotSupported("the settings must be numbers")
    if not (0.0 < low <= mode <= high):
        raise NotSupported("the duration factors must satisfy 0 < optimistic <= most likely <= pessimistic")
    if not (30 <= iterations <= MAX_ITERATIONS):
        raise NotSupported(f"iterations must be between 30 and {MAX_ITERATIONS}")
    basis = o.get("basis") or "file"
    if basis not in ("file", "recalculated"):
        raise NotSupported("basis must be 'file' or 'recalculated'")

    started = time.perf_counter()
    if basis == "recalculated":
        tasks, links, cals, default_cal, opts = scenario.rebuild(schedule)
    else:
        tasks, links, cals, default_cal, opts = scenario.prepare(schedule)
        scenario.reproduce(schedule, tasks, links, cals, default_cal, opts)
    try:
        base_dates = cpm.schedule(tasks, links, cals, default_cal, opts)
    except cpm.LogicLoop as e:
        raise NotSupported(f"the logic cannot be scheduled: {e}")
    if scenario.project_finish(base_dates, tasks) is None:
        raise NotSupported("the schedule has no computable finish")
    live = [t for t in tasks if t.status != cpm.COMPLETE and t.task_type not in scenario.SPANNING and t.remaining_hrs > 0]
    if not live:
        raise NotSupported("no incomplete activity has remaining duration, so there is nothing to analyse")

    ranges = {t.id: (low, mode, high) for t in live}
    sim = montecarlo.simulate(tasks, links, cals, default_cal, opts, cpm.schedule, iterations, seed, ranges)
    if sim is None:
        raise NotSupported("an iteration produced no finish date, so the network cannot be simulated")

    path = set(scenario.longest_path_ids(base_dates, tasks, links))
    candidates = sorted((t for t in live if t.id in path), key=lambda t: -t.remaining_hrs)[:DRAG_TOP]
    drags = {d.task_id: d for d in drag_mod.drag(tasks, links, cals, default_cal, opts, cpm.project_finish,
                                                  ids={t.id for t in candidates})}
    day_hrs = 8.0
    for c in schedule.get("calendars") or []:
        if c.get("default_flag"):
            day_hrs = float(c.get("day_hr_cnt") or 8.0)
            break
    codes = {int(a["task_id"]): a for a in schedule["activities"]}
    rows = []
    for t in live:
        s = sim.activities[t.id]
        a = codes.get(t.id) or {}
        d = drags.get(t.id)
        rows.append({
            "task_id": t.id, "task_code": a.get("task_code"), "task_name": a.get("task_name"),
            "criticality": round(s.criticality, 3),
            "sensitivity": None if s.sensitivity is None else round(s.sensitivity, 3),
            "finish_p10": _iso(s.finish_p10), "finish_p90": _iso(s.finish_p90),
            "drag_days": None if d is None else round(d.hours / day_hrs, 2),
            "drag_from_hrs": None if d is None else d.from_hrs,
        })
    rows.sort(key=lambda r: (-r["criticality"], -(r["sensitivity"] or 0), r["task_code"] or ""))
    return {
        "schema": "xerlock.activitystats/1",
        "basis": basis,
        "iterations": iterations, "seed": seed,
        "factors": {"low": low, "mode": mode, "high": high},
        "simulation_basis": sim.basis,
        "drag_basis": _drag_basis(drags, day_hrs),
        "drag_screen": f"the {len(candidates)} largest activities on the baseline longest path",
        "activities": rows,
        "elapsed_ms": round((time.perf_counter() - started) * 1000),
    }
