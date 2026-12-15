"""
The what-if sandbox: one or more proposed edits, rescheduled in memory with the same
engine that reproduces the file, and the delta against the schedule as submitted.

Read-only is the product's promise, and this keeps it: an edit exists only here, is
reported as a comparison, and no schedule is ever written. The operations are the ones a
reviewer actually proposes in a letter — drop an imposed date, compress a duration, add
missing logic — so the answer is "what would that change?" before anyone touches P6.

backend/scenario.py rebuilds the engine's input and checks it against the file; this
module only applies the edits and compares the two runs.
"""

from dataclasses import replace
from typing import Optional

from opencpm import p6 as cpm
from backend import fragnet, scenario
from backend.scenario import NotSupported, _dt, _iso
from opencpm.worktime import ALL_HOURS

LINK_TYPES = ("PR_FS", "PR_SS", "PR_FF", "PR_SF")

# The activities a duration edit cannot apply to.
NO_DURATION = ("TT_Mile", "TT_StartMile", "TT_FinMile")


def _activity(schedule, task_id) -> dict:
    try:
        tid = int(task_id)
    except (TypeError, ValueError):
        raise NotSupported(f"'{task_id}' is not an activity id")
    for a in schedule["activities"]:
        if int(a["task_id"]) == tid:
            return a
    raise NotSupported(f"activity {task_id} is not in this schedule")


def _task(tasks, tid):
    for t in tasks:
        if t.id == tid:
            return t
    raise NotSupported(f"activity {tid} is not in this schedule")


def _apply(schedule, tasks, links, operations):
    """(tasks, links, applied, added) with each operation validated; `added` are the
    activities a fragnet proposes, in the served shape. Raises NotSupported naming the
    operation that cannot be applied, so the message points at the proposal."""
    tasks, links = list(tasks), list(links)
    applied, added = [], []
    taken = {str(a.get("task_code") or "").lower() for a in schedule["activities"]}
    for n, op in enumerate(operations, 1):
        if not isinstance(op, dict):
            raise NotSupported(f"change {n}: expected an object with an 'op'")
        kind = op.get("op")
        where = f"change {n} ({kind})"
        if kind == "remove_constraint":
            a = _activity(schedule, op.get("task_id"))
            t = _task(tasks, int(a["task_id"]))
            if not t.cstr_type and not t.cstr_type2:
                raise NotSupported(f"{where}: {a.get('task_code')} carries no constraint")
            removed = [f"{t.cstr_type} {_iso(t.cstr_date)}".strip(),
                       f"{t.cstr_type2} {_iso(t.cstr_date2)}".strip()]
            tasks = [replace(x, cstr_type="", cstr_date=None, cstr_type2="", cstr_date2=None)
                     if x.id == t.id else x for x in tasks]
            applied.append({"op": kind, "task_id": t.id, "task_code": a.get("task_code"),
                            "detail": "removed " + " and ".join(r for r in removed if r.strip())})
        elif kind == "set_duration":
            a = _activity(schedule, op.get("task_id"))
            t = _task(tasks, int(a["task_id"]))
            if t.status == cpm.COMPLETE:
                raise NotSupported(f"{where}: {a.get('task_code')} is complete; it has no remaining duration")
            if t.task_type in NO_DURATION:
                raise NotSupported(f"{where}: {a.get('task_code')} is a milestone; it has no duration")
            try:
                days = float(op.get("days"))
            except (TypeError, ValueError):
                raise NotSupported(f"{where}: 'days' must be a number")
            if days < 0:
                raise NotSupported(f"{where}: a duration cannot be negative")
            per_day = float(a.get("calendar_hrs_per_day") or 8.0)
            hrs = days * per_day
            before = round(t.remaining_hrs / per_day, 2)
            tasks = [replace(x, remaining_hrs=hrs) if x.id == t.id else x for x in tasks]
            applied.append({"op": kind, "task_id": t.id, "task_code": a.get("task_code"),
                            "detail": f"remaining duration {before:g} d -> {days:g} d"})
        elif kind == "add_link":
            pred = _activity(schedule, op.get("pred"))
            succ = _activity(schedule, op.get("succ"))
            if int(pred["task_id"]) == int(succ["task_id"]):
                raise NotSupported(f"{where}: an activity cannot be linked to itself")
            ltype = op.get("type") or "PR_FS"
            if ltype not in LINK_TYPES:
                raise NotSupported(f"{where}: unknown relationship type '{ltype}'")
            try:
                lag_days = float(op.get("lag_days") or 0.0)
            except (TypeError, ValueError):
                raise NotSupported(f"{where}: 'lag_days' must be a number")
            per_day = float(succ.get("calendar_hrs_per_day") or 8.0)
            lag_hrs = lag_days * per_day
            pid, sid = int(pred["task_id"]), int(succ["task_id"])
            if any(l.pred == pid and l.succ == sid for l in links):
                raise NotSupported(
                    f"{where}: {pred.get('task_code')} already links to {succ.get('task_code')}; "
                    "remove that relationship first if it should be replaced"
                )
            links = links + [cpm.Link(pid, sid, ltype, lag_hrs)]
            applied.append({"op": kind, "task_id": sid, "task_code": succ.get("task_code"),
                            "detail": f"{pred.get('task_code')} -> {succ.get('task_code')} {ltype}"
                                      + (f" {lag_days:+g} d lag" if lag_days else "")})
        elif kind == "remove_link":
            pred = _activity(schedule, op.get("pred"))
            succ = _activity(schedule, op.get("succ"))
            pid, sid = int(pred["task_id"]), int(succ["task_id"])
            keep = [l for l in links if not (l.pred == pid and l.succ == sid)]
            if len(keep) == len(links):
                raise NotSupported(f"{where}: {pred.get('task_code')} does not link to {succ.get('task_code')}")
            links = keep
            applied.append({"op": kind, "task_id": sid, "task_code": succ.get("task_code"),
                            "detail": f"removed {pred.get('task_code')} -> {succ.get('task_code')}"})
        elif kind == "add_fragnet":
            tasks, links, new_acts, entry = fragnet.apply(schedule, tasks, links, op, where, taken)
            added += new_acts
            applied.append(entry)
        else:
            raise NotSupported(f"{where}: unknown operation; expected remove_constraint, "
                               "set_duration, add_link, remove_link or add_fragnet")
    return tasks, links, applied, added


def _delta_hrs(cal, before: Optional[str], after: Optional[str]) -> Optional[float]:
    """Working time between two dates on the activity's own calendar; None when either
    date is missing (a completed activity has none)."""
    if not before or not after:
        return None
    a, b = _dt(before), _dt(after)
    if a is None or b is None:
        return None
    return round(cal.working_hours_between(a, b), 2)


def run(schedule: dict, operations: list, basis: str = "file") -> dict:
    """Apply `operations`, reschedule, and report the delta from the schedule as submitted.
    Shape: the API's what-if response (docs/SCENARIOS.md).

    basis "file" (the default) requires the engine to reproduce the dates the file stores, so the
    baseline is the file's own. basis "recalculated" is for a file whose stored dates are out of date:
    the baseline is XERlock's recalculation of it, said so in the result (`basis`), and nothing is
    checked against the stale dates."""
    if not operations:
        raise NotSupported("no changes were proposed")
    based_on = basis    # `basis` is reused below for the critical-path basis
    if basis not in ("file", "recalculated"):
        raise NotSupported("basis must be 'file' or 'recalculated'")
    if basis == "recalculated":
        tasks, links, cals, default_cal, opts = scenario.rebuild(schedule)
        try:
            base_dates = cpm.schedule(tasks, links, cals, default_cal, opts)
        except cpm.LogicLoop as e:
            raise NotSupported(f"the logic cannot be scheduled: {e}")
        stale = int((schedule["project"].get("recalculation") or {}).get("differing") or 0)
        check = {"compared": 0, "differing": stale, "self_checked": False}
    else:
        tasks, links, cals, default_cal, opts = scenario.prepare(schedule)
        base_dates, check = scenario.reproduce(schedule, tasks, links, cals, default_cal, opts)
    base = scenario.activity_summary(schedule, base_dates, tasks, links)
    base_crit, _ = scenario.critical_ids(schedule, base_dates, tasks, links)

    changed_tasks, changed_links, applied, new_acts = _apply(schedule, tasks, links, operations)
    try:
        scen_dates = cpm.schedule(changed_tasks, changed_links, cals, default_cal, opts)
    except cpm.LogicLoop as e:
        raise NotSupported(f"the proposed changes create a logic loop: {e}")
    # The copy's own schedule: the file's activities plus the proposed ones, so a finish
    # activity or a critical one that is proposed is named like any other.
    scen_schedule = {**schedule, "activities": schedule["activities"] + new_acts}
    scen = scenario.activity_summary(scen_schedule, scen_dates, changed_tasks, changed_links)
    scen_crit, basis = scenario.critical_ids(scen_schedule, scen_dates, changed_tasks, changed_links)

    default_per_day = 8.0
    for c in schedule.get("calendars") or []:
        if c.get("default_flag"):
            default_per_day = float(c.get("day_hr_cnt") or 8.0)
            break
    finish_before, finish_after = _dt(base["finish"]), _dt(scen["finish"])
    delta_cal = default_cal or ALL_HOURS
    finish_delta = round(delta_cal.working_hours_between(finish_before, finish_after), 2) if finish_before and finish_after else None

    tasks_by_id = {t.id: t for t in changed_tasks}
    codes = {int(a["task_id"]): a for a in schedule["activities"]}
    proposed = {int(a["task_id"]): a for a in new_acts}
    changed = []
    for tid, a in codes.items():
        b, s = base_dates.get(tid), scen_dates.get(tid)
        if b is None or s is None:
            continue
        cal = scenario.cal_of(tasks_by_id, cals, default_cal, tid)
        es_delta = _delta_hrs(cal, _iso(b.es), _iso(s.es))
        ef_delta = _delta_hrs(cal, _iso(b.ef), _iso(s.ef))
        tf_delta = (round(s.tf - b.tf, 2) if b.tf is not None and s.tf is not None else None)
        moved = (es_delta is not None and abs(es_delta) > scenario._ONE_MINUTE_S / 3600) \
            or (ef_delta is not None and abs(ef_delta) > scenario._ONE_MINUTE_S / 3600) \
            or (tf_delta is not None and abs(tf_delta) > scenario._FLOAT_TOL)
        newly = s.tf is not None and tid in scen_crit and tid not in base_crit
        left = s.tf is not None and tid in base_crit and tid not in scen_crit
        if not (moved or newly or left):
            continue
        changed.append({
            "task_id": tid,
            "task_code": a.get("task_code"),
            "task_name": a.get("task_name"),
            "es_before": _iso(b.es), "es_after": _iso(s.es),
            "ef_before": _iso(b.ef), "ef_after": _iso(s.ef),
            "tf_before": b.tf, "tf_after": s.tf,
            "es_delta_hrs": es_delta, "ef_delta_hrs": ef_delta, "tf_delta_hrs": tf_delta,
            "newly_critical": newly, "left_critical": left,
        })
    added = []
    for tid, a in proposed.items():
        s = scen_dates.get(tid)
        if s is None:
            continue
        added.append({
            "task_id": tid, "task_code": a["task_code"], "task_name": a["task_name"],
            "es": _iso(s.es), "ef": _iso(s.ef), "tf": s.tf, "critical": tid in scen_crit,
        })
    changed.sort(key=lambda c: (-(abs(c["es_delta_hrs"] or 0)), -(abs(c["tf_delta_hrs"] or 0)), c["task_code"] or ""))
    newly_critical = [c["task_code"] for c in changed if c["newly_critical"]]
    left_critical = [c["task_code"] for c in changed if c["left_critical"]]

    return {
        "schema": "xerlock.whatif/1",
        "supported": True,
        "reason": None,
        "self_check": check,
        "basis": based_on,
        "applied": applied,
        "baseline": base,
        "scenario": {**scen, "critical_basis": basis},
        "finish_delta_hrs": finish_delta,
        "finish_delta_days": round(finish_delta / default_per_day, 2) if finish_delta is not None else None,
        "added": added,
        "changed_count": len(changed),
        "changed": changed[:500],
        "truncated": len(changed) > 500,
        "newly_critical": newly_critical[:100],
        "left_critical": left_critical[:100],
    }
