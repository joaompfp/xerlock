"""
Redundant logic: finish-to-start relationships that another chain of finish-to-start relationships already
forces, whatever the durations (openCPM `redundant.logically_redundant`).

It needs no dates, so it runs on any schedule the engine can rebuild, stale file or not, and the answer
does not depend on the recalculation. Redundant logic hides the real path: a reviewer reading the
successors of an activity sees a link that constrains nothing. It is reported as a finding to look at,
not a defect: a planner may keep a redundant link deliberately.

Pure Python, no web framework: it runs under Pyodide in the browser too.
"""

from typing import Optional

from opencpm.redundant import logically_redundant
from backend import scenario


def run(schedule: dict, options: Optional[dict] = None) -> dict:
    tasks, links, _cals, _default, _opts = scenario.rebuild(schedule)
    codes = {int(a["task_id"]): a for a in schedule["activities"]}

    def label(tid: int) -> dict:
        a = codes.get(tid) or {}
        return {"task_id": tid, "task_code": a.get("task_code"), "task_name": a.get("task_name")}

    found = logically_redundant(tasks, links)
    return {
        "schema": "xerlock.redundantlogic/1",
        "links_checked": sum(1 for l in links if l.type == "PR_FS"),
        "links": [{"pred": label(r.link[0]), "succ": label(r.link[1]), "type": r.link[2],
                   "via": [label(i) for i in r.via]} for r in found],
        "basis": found[0].basis if found else "another chain of finish-to-start links through at least one other "
                 "activity already holds the successor back at least as long, for any durations",
    }
