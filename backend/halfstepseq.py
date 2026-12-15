"""
The half-step decomposition along a sequence of updates of one programme: for each consecutive pair, how much of
the finish movement is progress and how much is replanning, and the same split added up over the whole run.

It is backend/halfstepanalysis.py applied to each step, nothing more: every figure is the engine's rescheduling of
the two files of that step, and the stale counts say where a file's stored dates disagree with it. What the
sequence adds is the question a reviewer actually asks of a contractor's updates ("over the last six months, how
much of the slip was real progress and how much was the plan being rewritten?"), and the one thing that must not be
read into the answer: each step is split on its own, in the order the method fixes (progress first), so the sum is
the sum of those splits and is NOT the split of the first file against the last. The two differ whenever
progress and replanning interact, and the result says so.

Pure Python, no web framework: it runs under Pyodide in the browser too.
"""

from typing import Optional

from backend import halfstepanalysis
from backend.scenario import NotSupported

# A sequence is a handful of monthly updates; the cap keeps a run, which reschedules every file three times,
# from becoming a wait nobody asked for.
MAX_FILES = 13


def _when(s: dict) -> Optional[str]:
    d = (s.get("project") or {}).get("data_date")
    return str(d)[:10] if d else None


def run(schedule: dict, options: Optional[dict] = None) -> dict:
    """`schedule` is the latest update; options["updates"] holds the earlier ones, oldest first (the structure the
    page keeps). The caller orders them: the data dates are reported, never used to reorder."""
    earlier = (options or {}).get("updates") or []
    if not earlier:
        raise NotSupported("at least one earlier update is needed: save a snapshot of each update in Compare first")
    chain = list(earlier) + [schedule]
    if len(chain) > MAX_FILES:
        raise NotSupported(f"a sequence is limited to {MAX_FILES} updates; this one has {len(chain)}")
    steps = []
    for n, (a, b) in enumerate(zip(chain, chain[1:]), 1):
        try:
            r = halfstepanalysis.run(b, {"earlier": a})
        except NotSupported as e:
            raise NotSupported(f"step {n} (data date {_when(a) or 'none'} to {_when(b) or 'none'}): {e}")
        steps.append({
            "earlier_data_date": _when(a), "later_data_date": _when(b),
            "earlier_finish": r["earlier_finish"], "intermediate_finish": r["intermediate_finish"],
            "later_finish": r["later_finish"],
            "progress_days": r["progress_days"], "replanning_days": r["replanning_days"],
            "total_days": r["total_days"], "stale": r["stale"],
        })
    totals = {k: round(sum(s[k] for s in steps), 2) for k in ("progress_days", "replanning_days", "total_days")}
    return {
        "schema": "xerlock.halfstepseq/1",
        "steps": steps,
        "totals": totals,
        "basis": r["basis"] + ". Each step is split on its own and the steps are added: the totals are the sum of "
                 "those splits, not the split of the first file against the last, which can differ when progress "
                 "and replanning interact",
    }
