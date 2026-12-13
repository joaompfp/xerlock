"""
What a rescheduled working copy writes: the engine's dates, float and longest-path flags for
the activities it places, as the cells P6 itself fills, plus the project finish.

This module only plans. It reads the structure the API serves (the same one the page shows
recalculated, backend/recalculated.py) and returns {field: value} per TASK row; backend/xerwrite.py
writes the cells into the file's own lines and proves, by reading the copy back, that every
date in it is the engine's. The convention being followed is P6's own, read off a real export:
an activity that is not complete has its remaining early dates (restart_date, reend_date) equal to
its early dates, its remaining late dates equal to its late dates, a float and a driving-path
flag; a completed one has none of the remaining dates and no float.

Completed activities are not written. P6 gives them early dates equal to the data date and late
dates from the backward pass, but nothing here has been checked against that on a real export
beyond the one it was read from, and the recalculation does not compare them, so a rewrite would
be a claim without a test. The manifest says so.

Pure Python, no web framework: it runs under Pyodide in the browser too.
"""

from backend import recalculated
from backend.cpm_core import round_hours
from backend.scenario import NotSupported

# Below this many activities, or share of those not started, a stale-late pattern is not called levelling.
LEVELLING_MIN_ACTIVITIES = 3
LEVELLING_MIN_SHARE = 0.25
# A stored start must be later than the engine's by more than this many hours to count as "later".
LEVELLING_GAP_HRS = 24.0


def _fmt_hours(h: float) -> str:
    s = f"{h:.6f}".rstrip("0").rstrip(".")
    return s or "0"


def _flag(on: bool) -> str:
    return "Y" if on else "N"


def _subtree(node: dict, into: set) -> None:
    into.add(node["wbs_id"])
    for child in node.get("children") or []:
        _subtree(child, into)


def _find(nodes, wbs_id):
    for n in nodes:
        if n["wbs_id"] == wbs_id:
            return n
        hit = _find(n.get("children") or [], wbs_id)
        if hit:
            return hit
    return None


def task_cells(r: dict) -> dict:
    """The cells P6 fills for one incomplete activity, from its recalculated values."""
    return {
        "early_start_date": r["es"], "early_end_date": r["ef"],
        "late_start_date": r["ls"], "late_end_date": r["lf"],
        # P6 holds the remaining dates equal to the early/late ones for work not complete.
        "restart_date": r["es"], "reend_date": r["ef"],
        "rem_late_start_date": r["ls"], "rem_late_end_date": r["lf"],
        "total_float_hr_cnt": _fmt_hours(r["tf"]) if r["tf"] is not None else "",
        "free_float_hr_cnt": _fmt_hours(r["ff"]) if r["ff"] is not None else "",
        "driving_path_flag": _flag(r["longest"]),
    }


def wbs_summary_cells(schedule: dict, placed: dict) -> dict:
    """{task_id: cells} for each WBS summary activity: the span of what is under it, early and late, and
    the least float. Unverified against a real export (the one checked has none), and said so."""
    out = {}
    tree = schedule.get("wbs_tree") or []
    acts = schedule["activities"]
    for a in acts:
        if a.get("task_type") != "TT_WBS":
            continue
        node = _find(tree, a.get("wbs_id"))
        if node is None:
            continue
        ids: set = set()
        _subtree(node, ids)
        kids = [k for k in acts if k.get("task_type") != "TT_WBS" and k.get("wbs_id") in ids]
        es, ef, ls, lf, tf = [], [], [], [], []
        for k in kids:
            r = placed.get(str(k["task_id"]))
            es.append(r["es"] if r else k.get("early_start"))
            ef.append(r["ef"] if r else k.get("early_end"))
            ls.append(r["ls"] if r else k.get("late_start"))
            lf.append(r["lf"] if r else k.get("late_end"))
            if r and r["tf"] is not None:
                tf.append(r["tf"])
        es, ef, ls, lf = ([v[:16] for v in col if v] for col in (es, ef, ls, lf))
        if not (es and ef):
            continue
        cells = {"early_start_date": min(es), "early_end_date": max(ef)}
        if ls and lf:
            cells.update(late_start_date=min(ls), late_end_date=max(lf))
        if tf:
            cells["total_float_hr_cnt"] = _fmt_hours(round_hours(min(tf)))
        out[a["task_id"]] = cells
    return out


def levelling_warning(schedule: dict, placed: dict) -> str | None:
    """A heuristic, labelled as one: when many unconstrained, not-started activities are stored well later
    than the logic puts them, the file may have been resource-levelled, which the engine cannot reproduce
    and a rescheduled copy would silently drop."""
    from datetime import datetime
    eligible = later = 0
    for a in schedule["activities"]:
        r = placed.get(str(a["task_id"]))
        if not r or a.get("status") != "TK_NotStart" or a.get("cstr_type") or a.get("cstr_type2"):
            continue
        if a.get("task_type") in ("TT_LOE", "TT_WBS") or not a.get("early_start"):
            continue
        eligible += 1
        gap = (datetime.fromisoformat(a["early_start"]) - datetime.fromisoformat(r["es"])).total_seconds() / 3600
        if gap > LEVELLING_GAP_HRS:
            later += 1
    if later >= LEVELLING_MIN_ACTIVITIES and eligible and later / eligible >= LEVELLING_MIN_SHARE:
        return (f"{later} of {eligible} unconstrained activities not yet started are stored more than a day later than "
                "their logic puts them, with nothing constraining them. That pattern suggests the file was "
                "resource-levelled in P6; this copy drops the levelling, because the engine cannot reproduce it "
                "(a heuristic: it cannot tell levelling from an unrecalculated edit)")
    return None


def plan(schedule: dict, engine_version: str) -> dict:
    """Everything a rescheduled working copy writes, from the served `schedule`.
    Raises NotSupported (the reason, in words) for a file the engine does not model."""
    result = recalculated.run(schedule)
    placed = result["activities"]
    status = {str(a["task_id"]): a.get("status") for a in schedule["activities"]}
    tasks = {int(tid): task_cells(r) for tid, r in placed.items() if status.get(tid) != "TK_Complete"}
    if not tasks:
        raise NotSupported("there is no activity left to schedule: every one is complete")
    scd_end = max(r["ef"] for tid, r in placed.items() if status.get(tid) != "TK_Complete" and r["ef"])
    warnings = list(result["warnings"])
    lw = levelling_warning(schedule, placed)
    if lw:
        warnings.append(lw)
    wbs = wbs_summary_cells(schedule, placed)
    if wbs:
        warnings.append(f"{len(wbs)} WBS summary activities were rewritten as the span of their children; that rule is "
                        "unverified against a real export (none of the files checked has one)")
    completed = sum(1 for s in status.values() if s == "TK_Complete")
    not_written = []
    if completed:
        not_written.append(f"{completed} completed activities were left exactly as the file has them: their early and late dates "
                           "and driving-path flags are not rewritten (unverified against P6 beyond one export)")
    return {
        "tasks": tasks,
        "wbs": wbs,
        "scd_end_date": scd_end,
        "warnings": warnings,
        "not_written": not_written,
        "options": result["options"],
        "stored_dates_that_differed": result["differing"],
        "engine_version": engine_version,
    }
