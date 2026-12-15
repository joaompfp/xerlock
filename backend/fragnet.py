"""
A fragnet in the what-if sandbox: a small group of proposed activities, tied into the
network by relationships, rescheduled with the file's own engine and calendars.

A fragnet is the planner's own device for a change that is more than one edit: a
variation, a recovery sequence, a piece of scope added late. Its answer is the same as the
other proposals' (what would that do to the finish and to the critical path), so it lives
beside them in backend/whatif.py and returns what `_apply` needs from any operation.

What the proposed activities are, and are not, is part of the answer: they exist only in
the copy, they take the project's default calendar, they carry no constraint, no
resources and no progress, and every date the result gives for them is the engine's
under that assumption. Nothing is written back.

Pure Python, no web framework: it runs under Pyodide in the browser too.
"""

from opencpm import p6 as cpm

from backend.scenario import NotSupported

LINK_TYPES = ("PR_FS", "PR_SS", "PR_FF", "PR_SF")

# Both the form and an integration can send a fragnet; the limits keep either from handing the
# engine something no reviewer would call a fragnet.
MAX_ACTIVITIES = 200
MAX_LINKS = 1000


def _default_calendar(schedule: dict) -> tuple:
    """(clndr_id, working hours per day) of the project's default calendar, or refuse:
    a proposed activity needs a calendar, and guessing one would be a quiet assumption."""
    for c in schedule.get("calendars") or []:
        if c.get("default_flag"):
            return str(c.get("clndr_id")), float(c.get("day_hr_cnt") or 8.0)
    raise NotSupported("the project has no default calendar, so a proposed activity has none to take")


def _ref(value, where: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise NotSupported(f"{where}: every proposed activity needs an ID (a short text, such as F1)")
    ref = value.strip()
    if ref.isdigit():
        # A number names an activity of the file everywhere else; a proposed one must not look like it.
        raise NotSupported(f"{where}: '{ref}' is all digits; a number names an activity of the file, "
                           "so give the proposed activity an ID with a letter in it")
    return ref


def _days(value, where: str, what: str) -> float:
    try:
        days = float(value)
    except (TypeError, ValueError):
        raise NotSupported(f"{where}: {what} must be a number")
    if days != days or days in (float("inf"), float("-inf")):
        raise NotSupported(f"{where}: {what} must be a finite number")
    return days


def apply(schedule: dict, tasks: list, links: list, op: dict, where: str, taken_codes: set) -> tuple:
    """(tasks, links, new_activities, applied) with the fragnet added to the copy.

    `new_activities` are the served shape's dicts for the proposed activities, so the
    result can name them like any other. `taken_codes` holds every activity ID already in
    use (lower-cased), and is extended with this fragnet's. Raises NotSupported naming what
    is wrong with the fragnet."""
    acts, rels = op.get("activities"), op.get("links")
    if not isinstance(acts, list) or not acts:
        raise NotSupported(f"{where}: a fragnet needs at least one activity")
    if not isinstance(rels, list) or not rels:
        raise NotSupported(f"{where}: a fragnet needs at least one relationship; without one it "
                           "is not tied to the schedule and changes nothing")
    if len(acts) > MAX_ACTIVITIES or len(rels) > MAX_LINKS:
        raise NotSupported(f"{where}: a fragnet is limited to {MAX_ACTIVITIES} activities and {MAX_LINKS} relationships")
    clndr_id, per_day = _default_calendar(schedule)

    in_file = {int(a["task_id"]): a for a in schedule["activities"]}
    next_id = max([t.id for t in tasks] + [0]) + 1
    by_ref: dict = {}
    own_lower: set = set()      # IDs are compared without case, as the file's own and the page's are
    new_tasks, new_acts = [], []
    for n, a in enumerate(acts, 1):
        here = f"{where}, activity {n}"
        if not isinstance(a, dict):
            raise NotSupported(f"{here}: expected an object")
        ref = _ref(a.get("ref"), here)
        if ref.lower() in taken_codes or ref.lower() in own_lower:
            raise NotSupported(f"{here}: the ID {ref} is already used by another activity")
        days = _days(a.get("days"), here, "'days'")
        if days < 0:
            raise NotSupported(f"{here}: a duration cannot be negative")
        by_ref[ref] = next_id
        own_lower.add(ref.lower())
        # A zero duration is a milestone, as in P6; the engine places it like any other.
        ttype = "TT_Mile" if days == 0 else "TT_Task"
        new_tasks.append(cpm.Task(id=next_id, task_type=ttype, status="TK_NotStart", clndr_id=clndr_id,
                                  remaining_hrs=days * per_day))
        new_acts.append({
            "task_id": next_id, "task_code": ref, "task_name": str(a.get("name") or ref).strip() or ref,
            "task_type": ttype, "status": "TK_NotStart", "clndr_id": clndr_id,
            "remain_duration_hrs": days * per_day, "calendar_hrs_per_day": per_day, "predecessors": [],
        })
        next_id += 1

    def endpoint(value, here: str) -> tuple:
        """(task id, code, is_new) for a link end: a proposed activity by its ID, or an
        activity of the file by its number."""
        if isinstance(value, str) and value.strip() in by_ref:
            tid = by_ref[value.strip()]
            return tid, value.strip(), True
        try:
            tid = int(value)
        except (TypeError, ValueError):
            raise NotSupported(f"{here}: '{value}' is neither an activity of this fragnet nor of the file")
        if tid not in in_file:
            raise NotSupported(f"{here}: activity {value} is not in this schedule")
        return tid, in_file[tid].get("task_code"), False

    new_links, seen, tie_ins = [], set(), 0
    has_succ, has_pred = set(), set()
    for n, r in enumerate(rels, 1):
        here = f"{where}, relationship {n}"
        if not isinstance(r, dict):
            raise NotSupported(f"{here}: expected an object")
        pid, pcode, pnew = endpoint(r.get("pred"), here)
        sid, scode, snew = endpoint(r.get("succ"), here)
        if pid == sid:
            raise NotSupported(f"{here}: an activity cannot be linked to itself")
        if not (pnew or snew):
            raise NotSupported(f"{here}: {pcode} and {scode} are both in the file; add that "
                               "relationship as its own change, not inside a fragnet")
        if snew and not pnew:
            tie_ins += 1
        if pnew and not snew:
            tie_ins += 1
        ltype = r.get("type") or "PR_FS"
        if ltype not in LINK_TYPES:
            raise NotSupported(f"{here}: unknown relationship type '{ltype}'")
        lag_days = _days(r.get("lag_days") or 0.0, here, "'lag_days'")
        # A lag is measured in the successor's days, as add_link does; a proposed successor has the default calendar's.
        succ_per_day = per_day if snew else float(in_file[sid].get("calendar_hrs_per_day") or 8.0)
        if (pid, sid) in seen:
            raise NotSupported(f"{here}: {pcode} already links to {scode} in this fragnet")
        seen.add((pid, sid))
        has_succ.add(pid)
        has_pred.add(sid)
        new_links.append(cpm.Link(pid, sid, ltype, lag_days * succ_per_day))
    if not tie_ins:
        raise NotSupported(f"{where}: no relationship ties the fragnet to an activity of the file, "
                           "so it would change nothing")

    taken_codes.update(r.lower() for r in by_ref)
    # An activity nothing follows does not drive the finish; saying so keeps a reviewer from
    # reading "no change" as "no effect" when the fragnet was simply left open at its end.
    open_ended = sorted(ref for ref, tid in by_ref.items() if tid not in has_succ)
    unanchored = sorted(ref for ref, tid in by_ref.items() if tid not in has_pred)
    label = ", ".join(by_ref)
    detail = (f"fragnet of {len(new_tasks)} proposed {'activity' if len(new_tasks) == 1 else 'activities'} "
              f"({label}) and {len(new_links)} {'relationship' if len(new_links) == 1 else 'relationships'}; "
              "the proposed activities take the project's default calendar and carry no constraint or progress")
    if open_ended:
        detail += (f"; nothing follows {', '.join(open_ended)}, so it moves the finish only "
                   "if it ends after everything else")
    if unanchored:
        detail += f"; {', '.join(unanchored)} has no predecessor and starts at the data date"
    applied = {"op": "add_fragnet", "task_id": new_tasks[0].id, "task_code": next(iter(by_ref)), "detail": detail}
    return list(tasks) + new_tasks, list(links) + new_links, new_acts, applied
