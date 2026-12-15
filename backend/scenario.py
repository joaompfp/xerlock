"""
Rebuilding the CPM engine's input from the schedule the API serves, so an analysis can
run after the file is gone (the what-if sandbox and the risk simulation, backend/qsra.py
and backend/whatif.py).

The served structure (analysis.build, frontend/src/types/schedule.ts) carries everything
the engine needs for a P6 file: remaining durations, the links with their lags, the
calendars and the scheduling options. `reproduce` reschedules from that structure and
compares the result with the dates the file stores for its unstarted activities; a
scenario is only offered when they match, because a simulation built on a schedule the
engine cannot rebuild would quietly answer a question about a different programme.

Microsoft Project files are not supported here. Their engine input needs the XML's own
fields — elapsed durations, levelling delays, summary logic expanded to its leaves — that
the served shape does not carry, so a rebuild would schedule something else. The refusal
says so instead of guessing.

Pure Python, no web framework: it runs under Pyodide in the browser too.
"""

from dataclasses import replace
from datetime import datetime
from typing import Optional

from opencpm import p6 as cpm
from opencpm.worktime import ALL_HOURS, WorkCalendar

# Formats whose scheduling rules can be rebuilt from the served structure (see module
# docstring). P6 XML is mapped onto the .xer tables before analysis, so it rebuilds
# exactly like a .xer.
REBUILDABLE = ("xer", "pmxml")

# Activities the engine does not place by logic; excluded from the finish and from
# duration sampling (cpm.SPANNING).
SPANNING = ("TT_LOE", "TT_WBS")

MILESTONES = ("TT_Mile", "TT_StartMile", "TT_FinMile")

# Date comparisons are minute-resolution, float to 0.01 h, as everywhere else.
_ONE_MINUTE_S = 60
_FLOAT_TOL = 0.01

MAX_ACTIVITIES = 20_000


class NotSupported(ValueError):
    """The schedule cannot carry this analysis; the message is written for the user."""


def _dt(v) -> Optional[datetime]:
    if v is None or isinstance(v, datetime):
        return v
    try:
        return datetime.fromisoformat(str(v).strip())
    except ValueError:
        return None


def _iso(v):
    return v.isoformat(sep=" ", timespec="minutes") if isinstance(v, datetime) else v


def calendars_of(schedule: dict):
    """({clndr_id: WorkCalendar}, default calendar or None) from the served calendars."""
    cals, default = {}, None
    for c in schedule.get("calendars") or []:
        cal = WorkCalendar(c.get("weekdays") or {}, c.get("exceptions") or [])
        cals[str(c.get("clndr_id"))] = cal
        if c.get("default_flag"):
            default = cal
    return cals, default


def options_of(schedule: dict) -> cpm.Options:
    """The P6 scheduling options the served project carries, as the engine's Options.
    The mapping mirrors backend/recalc.py's, which is where the options were read."""
    project = schedule["project"]
    o = project.get("schedule_options") or {}
    data_date = _dt(project.get("data_date"))
    if data_date is None:
        raise NotSupported("the project has no data date, so nothing can be rescheduled")
    if o.get("progress_override"):
        mode = "override"
    elif o.get("retained_logic") or not o.get("present"):
        mode = "retained"
    else:
        mode = "actual"
    # What the file did not state is named, as opencpm.xer.engine_input names it (the served options say what was read).
    assumed = []
    if not o.get("float_type"):
        assumed.append(("float type", "finish float"))
    if not o.get("lag_calendar"):
        assumed.append(("relationship lag calendar", "the predecessor's calendar (sources disagree on P6's own default)"))
    if not o.get("present"):
        assumed.append(("progress mode", "Retained Logic"))
    return cpm.Options(
        data_date=data_date,
        progress_mode=mode,
        use_project_end_for_float=o.get("float_to_project_finish"),
        assumed=tuple(assumed),
        float_type=o.get("float_type") or "FT_FF",
        lag_calendar=o.get("lag_calendar") or "rcal_Predecessor",
        open_ends_critical=bool(o.get("open_ends_critical")),
        use_expected_finish=bool(o.get("use_expected_finish")),
        must_finish=_dt(o.get("plan_end_date")),
        plan_start=_dt(o.get("plan_start_date")),
        ss_lag_from_actual_start=bool(o.get("ss_lag_from_actual_start")),
        # A file scheduled with multiple float paths is refused by the recalculation
        # before it reaches here, so the engine never runs with this set.
        multiple_float_paths=False,
    )


def tasks_of(schedule: dict) -> list:
    """The served activities as cpm.Tasks. Fields the reader did not carry (expected
    finish on an older snapshot) stay None, and the reproduction check then decides
    whether the file can still be rebuilt."""
    out = []
    for a in schedule["activities"]:
        out.append(cpm.Task(
            id=int(a["task_id"]),
            task_type=a.get("task_type") or "",
            status=a.get("status") or "",
            clndr_id=str(a.get("clndr_id") or ""),
            remaining_hrs=float(a.get("remain_duration_hrs") or 0.0),
            act_start=_dt(a.get("act_start")),
            act_end=_dt(a.get("act_end")),
            cstr_type=a.get("cstr_type") or "",
            cstr_date=_dt(a.get("cstr_date")),
            cstr_type2=a.get("cstr_type2") or "",
            cstr_date2=_dt(a.get("cstr_date2")),
            expect_end=_dt(a.get("expect_end")),
            suspend_date=_dt(a.get("suspend_date")),
            resume_date=_dt(a.get("resume_date")),
        ))
    return out


def links_of(schedule: dict) -> list:
    """The served predecessor lists as cpm.Links, one per relationship. The successor
    lists mirror the predecessor ones, so only predecessors are read."""
    ids = {int(a["task_id"]) for a in schedule["activities"]}
    out, seen = [], set()
    for a in schedule["activities"]:
        succ = int(a["task_id"])
        for p in a.get("predecessors") or []:
            try:
                pred = int(p["task_id"])
            except (KeyError, TypeError, ValueError):
                continue
            if pred not in ids or succ not in ids or pred == succ:
                continue
            key = (pred, succ, p.get("type") or "PR_FS", float(p.get("lag_hrs") or 0.0))
            if key in seen:
                continue
            seen.add(key)
            out.append(cpm.Link(pred, succ, key[2], key[3], bool(p.get("lag_elapsed"))))
    return out


def rebuild(schedule: dict):
    """(tasks, links, calendars, default_cal, options) rebuilt from the served structure, for a
    schedule the engine models; raises NotSupported with the reason when it does not. It does not
    ask whether the result matches the dates the file stores: a stale file does not, and
    recalculating it is exactly what backend/recalculated.py is for."""
    if len(schedule.get("activities") or []) > MAX_ACTIVITIES:
        raise NotSupported(f"this schedule has more than {MAX_ACTIVITIES:,} activities; the "
                           "scenario tools are limited to that size")
    fmt = schedule.get("project", {}).get("source_format")
    if fmt not in REBUILDABLE:
        raise NotSupported(
            "the what-if sandbox and the risk simulation run on Primavera P6 files (.xer or "
            "P6 XML). A Microsoft Project file is scheduled by rules the app rebuilds from "
            "the XML itself, not from the structure it serves, and rebuilding it here would "
            "describe a different programme."
        )
    recalc_report = schedule.get("project", {}).get("recalculation")
    if not recalc_report:
        raise NotSupported("this schedule was loaded before the recalculation engine; reload "
                           "the file to use the scenario tools")
    if not recalc_report.get("supported"):
        raise NotSupported(f"the schedule cannot be rescheduled: {recalc_report.get('reason') or 'the engine refused it'}")
    tasks = tasks_of(schedule)
    links = links_of(schedule)
    cals, default_cal = calendars_of(schedule)
    opts = options_of(schedule)
    return tasks, links, cals, default_cal, opts


def prepare(schedule: dict):
    """rebuild(), and only when the rebuilt schedule reproduces the file's own dates: a
    scenario built on a schedule that does not would answer a question about a different
    programme."""
    recalc_report = schedule.get("project", {}).get("recalculation") or {}
    built = rebuild(schedule)
    if recalc_report.get("differing"):
        n = recalc_report["differing"]
        raise NotSupported(
            f"the recalculation differs from the file on {n} activit{'y' if n == 1 else 'ies'}, "
            "so a scenario built on it would answer a question about a different programme"
        )
    return built


def reproduce(schedule: dict, tasks, links, cals, default_cal, opts):
    """Reschedule from the rebuilt input and check the result against the dates the file
    stores. Returns (dates, check).

    Only unstarted activities are compared: P6 writes an active activity's original
    early dates in early_start_date and its remaining ones in restart_date, and the
    served shape carries the former, so an active activity's early dates are not the
    quantity the engine computes. Unstarted work has no such split, and the
    recalculation has already shown the rest of the file reproduces exactly.
    """
    try:
        dates = cpm.schedule(tasks, links, cals, default_cal, opts)
    except cpm.LogicLoop as e:
        raise NotSupported(f"the logic cannot be scheduled: {e}")
    compared, differing = 0, 0
    examples: list = []
    for a in schedule["activities"]:
        if a.get("status") != "TK_NotStart" or a.get("task_type") == "TT_WBS":
            continue
        d = dates.get(int(a["task_id"]))
        if d is None or d.es is None:
            continue
        compared += 1
        bad = []
        for field, stored in (("es", a.get("early_start")), ("ef", a.get("early_end")),
                              ("ls", a.get("late_start")), ("lf", a.get("late_end"))):
            value, want = getattr(d, field), _dt(stored)
            if value is None or want is None:
                if value is not want:
                    bad.append(field)
                continue
            if abs((value - want).total_seconds()) > _ONE_MINUTE_S:
                bad.append(field)
        for field, stored in (("tf", a.get("total_float_hrs")), ("ff", a.get("free_float_hrs"))):
            value, want = getattr(d, field), stored
            if value is None or want is None:
                if value is not want:
                    bad.append(field)
                continue
            if abs(value - float(want)) > _FLOAT_TOL:
                bad.append(field)
        if bad:
            differing += 1
            if len(examples) < 5:
                examples.append(f"{a.get('task_code') or a['task_id']} ({', '.join(bad)})")
    if differing:
        raise NotSupported(
            f"the schedule could not be rebuilt from its own data: {differing} of {compared} "
            f"unstarted activities differ from the dates the file stores "
            f"({'; '.join(examples)}{', …' if differing > len(examples) else ''}), so an "
            "analysis of it would describe a different programme"
        )
    return dates, {"compared": compared, "differing": 0, "self_checked": compared > 0}


def cal_of(tasks_by_id, calendars, default_cal, tid):
    cal = calendars.get(tasks_by_id[tid].clndr_id) if tid in tasks_by_id else None
    return cal or default_cal or ALL_HOURS


def project_finish(dates, tasks) -> Optional[datetime]:
    """The latest early finish of the activities the engine places, as cpm's run defines
    the project finish (spanning activities are excluded; they follow their links)."""
    ends = [dates[t.id].ef for t in tasks
            if t.task_type not in SPANNING and t.id in dates and dates[t.id].ef is not None]
    return max(ends) if ends else None


def terminal_activities(dates, tasks, links) -> list:
    """The activities with no successor that finish latest, all of them when several
    tie: each one drives the project finish, as analysis.build seeds its trace."""
    has_succ = {l.pred for l in links}
    candidates = [t for t in tasks
                  if t.id not in has_succ and t.id in dates and dates[t.id].ef is not None
                  and t.task_type not in SPANNING]
    if not candidates:
        return []
    latest = max(dates[t.id].ef for t in candidates)
    return sorted((t for t in candidates if dates[t.id].ef == latest), key=lambda t: t.id)


def finish_activity(dates, tasks, links) -> Optional[int]:
    """The task the project finish is named after: the lowest id among the activities
    finishing last."""
    last = terminal_activities(dates, tasks, links)
    return last[0].id if last else None


def longest_path_ids(dates, tasks, links) -> list:
    """The driving chains from the project finish backwards, as analysis.build traces
    them (P6's Longest Path): from every activity finishing last, follow the links the
    forward pass recorded as driving."""
    out, stack = set(), [t.id for t in terminal_activities(dates, tasks, links)]
    while stack:
        tid = stack.pop()
        if tid in out:
            continue
        out.add(tid)
        stack.extend(p for p in dates[tid].driving_preds if p in dates)
    return sorted(out)


def critical_ids(schedule, dates, tasks, links) -> tuple:
    """(ids, basis) — the activities critical by the project's own definition, recomputed
    on the scenario: the Longest Path when the file asks for it, else total float at or
    below the project's threshold."""
    o = schedule.get("project", {}).get("schedule_options") or {}
    if o.get("critical_type") == "CT_DrivPath":
        return set(longest_path_ids(dates, tasks, links)), "Longest Path (recomputed)"
    threshold = float(o.get("critical_float_hrs") or 0)
    ids = {t.id for t in tasks if dates.get(t.id) and dates[t.id].tf is not None and dates[t.id].tf <= threshold}
    return ids, f"total float <= {threshold:g} h"


def activity_summary(schedule, dates, tasks, links) -> dict:
    finish = project_finish(dates, tasks)
    crit, basis = critical_ids(schedule, dates, tasks, links)
    fin = finish_activity(dates, tasks, links)
    codes = {int(a["task_id"]): a.get("task_code") for a in schedule["activities"]}
    return {
        "finish": _iso(finish),
        "finish_activity": codes.get(fin) if fin is not None else None,
        "critical_count": len(crit),
        "critical_basis": basis,
    }


def analyse(kind: str, schedule: dict, options: Optional[dict] = None) -> dict:
    """One entry point for both analyses, so the API route and the in-browser worker
    share the dispatch. The modules are imported here, not at module load: qsra and
    whatif both import this module."""
    if kind == "qsra":
        from backend import qsra
        return qsra.run(schedule, options or {})
    if kind == "whatif":
        from backend import whatif
        return whatif.run(schedule, (options or {}).get("operations") or [], (options or {}).get("basis") or "file")
    if kind == "recalculate":
        from backend import recalculated
        return recalculated.run(schedule, options or {})
    if kind == "activitystats":
        from backend import activitystats
        return activitystats.run(schedule, options or {})
    if kind == "redundantlogic":
        from backend import redundantlogic
        return redundantlogic.run(schedule, options or {})
    if kind == "halfstep":
        from backend import halfstepanalysis
        return halfstepanalysis.run(schedule, options or {})
    if kind == "halfstepseq":
        from backend import halfstepseq
        return halfstepseq.run(schedule, options or {})
    raise NotSupported(f"unknown analysis '{kind}' — expected 'qsra', 'whatif', 'recalculate', 'activitystats', 'redundantlogic', 'halfstep' or 'halfstepseq'")


def replace_remaining(tasks, factors: dict) -> list:
    """The task list with each sampled activity's remaining duration multiplied by its
    factor. Untouched tasks are the same objects, so a run costs one list per iteration."""
    return [replace(t, remaining_hrs=t.remaining_hrs * factors[t.id]) if t.id in factors else t
            for t in tasks]
