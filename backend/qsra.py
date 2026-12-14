"""
Quantitative schedule risk analysis on the same CPM engine that reproduces the file.

Each iteration samples a duration factor for every incomplete activity with remaining
work, reschedules the whole network, and records the project finish. The report is the
distribution of finishes: percentiles (P10/P50/P80/P90 and where the deterministic
finish sits among them), the probability of meeting the project's target date, a
histogram, and a one-at-a-time tornado over the largest activities on the baseline
Longest Path.

It is XERlock's own simulation, not P6's QSRA: P6 samples with its own distributions and
correlations and reports through its own risk register, so the figures are not
interchangeable. The method, the distribution and the independence assumption are stated
in docs/METHODOLOGY.md ("Risk simulation"); the seed makes every run reproducible.

Pure Python, no web framework: it runs under Pyodide in the browser too.
"""

import math
import random
import time
from datetime import datetime, timedelta
from typing import Optional

from opencpm import p6 as cpm
from backend import scenario
from backend.scenario import NotSupported, _dt, _iso
from opencpm.worktime import ALL_HOURS

DEFAULT_ITERATIONS = 200
MAX_ITERATIONS = 2000
DEFAULT_SEED = 1
# Triangular factors on remaining duration: optimistic, most likely, pessimistic. Ten
# percent early on the optimistic side and 30 percent late on the pessimistic one is a
# deliberately plain default; a risk register with activity-specific ranges replaces it.
DEFAULT_LOW = 0.9
DEFAULT_MODE = 1.0
DEFAULT_HIGH = 1.3
DEFAULT_TORNADO_TOP = 12
HISTOGRAM_BINS = 20


def _triangular(rng: random.Random, low: float, mode: float, high: float) -> float:
    """Inverse-CDF sample from a triangular distribution, deterministic under the seed."""
    if high <= low:
        return low
    u = rng.random()
    c = (mode - low) / (high - low)
    if u < c:
        return low + math.sqrt(u * (high - low) * (mode - low))
    return high - math.sqrt((1 - u) * (high - low) * (high - mode))


def _percentile(values: list[datetime], p: float) -> datetime:
    """Linear interpolation between order statistics (the R-7 / numpy default), on the
    timestamps' own clock. With 200 iterations the difference between conventions is
    smaller than the precision a reviewer should read into them. Needs at least one value (a run
    has at least 50 iterations)."""
    ordered = sorted(values)
    k = (len(ordered) - 1) * p
    lo, hi = math.floor(k), math.ceil(k)
    if lo == hi:
        return ordered[int(k)]
    return ordered[lo] + (ordered[hi] - ordered[lo]) * (k - lo)


def _share_at_or_before(values: list, target: datetime) -> float:
    if not values:
        return 0.0
    return round(sum(1 for v in values if v <= target) / len(values), 3)


def _histogram(values: list) -> list:
    if not values:
        return []
    lo, hi = min(values), max(values)
    if lo == hi:
        return [{"from": _iso(lo), "to": _iso(hi), "count": len(values)}]
    width = (hi - lo) / HISTOGRAM_BINS
    counts = [0] * HISTOGRAM_BINS
    for v in values:
        i = int((v - lo) / width) if width.total_seconds() else 0
        counts[min(HISTOGRAM_BINS - 1, max(0, i))] += 1
    return [{"from": _iso(lo + width * i), "to": _iso(lo + width * (i + 1)), "count": n}
            for i, n in enumerate(counts)]


def _target(schedule: dict, options: dict) -> tuple:
    """(date or None, where it came from). The project's must-finish date when the file
    has one, else the latest planned finish (P6's target_end) across the activities."""
    explicit = _dt(options.get("target")) or _dt((schedule.get("project", {}).get("schedule_options") or {}).get("plan_end_date"))
    if explicit:
        return explicit, "the project's must-finish date"
    plans = [p for p in (_dt(a.get("target_end")) for a in schedule["activities"]) if p]
    if plans:
        return max(plans), "the latest planned finish in the file"
    return None, "no target date in the file"


def _get(o: dict, key: str, default):
    v = o.get(key)
    return default if v is None else v


def run(schedule: dict, options: Optional[dict] = None) -> dict:
    """The simulation report (docs/SCENARIOS.md, 'Risk simulation')."""
    o = options or {}
    try:
        iterations = int(_get(o, "iterations", DEFAULT_ITERATIONS))
        seed = int(_get(o, "seed", DEFAULT_SEED))
        low = float(_get(o, "low", DEFAULT_LOW))
        mode = float(_get(o, "mode", DEFAULT_MODE))
        high = float(_get(o, "high", DEFAULT_HIGH))
        tornado_top = int(_get(o, "tornado_top", DEFAULT_TORNADO_TOP))
    except (TypeError, ValueError):
        raise NotSupported("the simulation settings must be numbers")
    if not (0.0 < low <= mode <= high):
        raise NotSupported("the duration factors must satisfy 0 < optimistic <= most likely <= pessimistic")
    if not (50 <= iterations <= MAX_ITERATIONS):
        raise NotSupported(f"iterations must be between 50 and {MAX_ITERATIONS}")
    tornado_top = max(0, min(tornado_top, 25))

    basis = o.get("basis") or "file"
    if basis not in ("file", "recalculated"):
        raise NotSupported("basis must be 'file' or 'recalculated'")

    started = time.perf_counter()
    if basis == "recalculated":
        # For a file whose stored dates are out of date: the baseline is XERlock's recalculation of it, and
        # nothing is checked against the stale dates (the result says so, as the what-if's does).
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
    cal = default_cal or ALL_HOURS
    baseline = scenario.project_finish(base_dates, tasks)
    if baseline is None:
        raise NotSupported("the schedule has no computable finish")
    baseline_info = scenario.activity_summary(schedule, base_dates, tasks, links)
    by_id = {t.id: t for t in tasks}
    codes = {int(a["task_id"]): a for a in schedule["activities"]}

    sampled = [t for t in tasks
               if t.status != cpm.COMPLETE and t.task_type not in scenario.SPANNING and t.remaining_hrs > 0]
    if not sampled:
        raise NotSupported("no incomplete activity has remaining duration, so there is nothing to sample")

    rng = random.Random(seed)
    pass_ = cpm.ForwardPass(tasks, links, cals, default_cal, opts)
    finishes: list[datetime] = []
    for _ in range(iterations):
        factors = {t.id: _triangular(rng, low, mode, high) for t in sampled}
        batch = scenario.replace_remaining(tasks, factors)
        finish = pass_.finish(batch)
        if finish is None:
            raise NotSupported("an iteration produced no finish date, so the network cannot be simulated")
        finishes.append(finish)

    p_points = {10: 0.10, 50: 0.50, 80: 0.80, 90: 0.90}
    percentiles = {f"p{p}": _percentile(finishes, q) for p, q in p_points.items()}
    mean = sum((f - baseline).total_seconds() for f in finishes) / len(finishes)
    mean_date = baseline + timedelta(seconds=mean)
    variance = sum(((f - mean_date).total_seconds()) ** 2 for f in finishes) / len(finishes)
    spread = [f for f in finishes if f is not None]
    day_hrs = 8.0
    for c in schedule.get("calendars") or []:
        if c.get("default_flag"):
            day_hrs = float(c.get("day_hr_cnt") or 8.0)
            break

    def days(d: Optional[datetime]) -> Optional[float]:
        if d is None:
            return None
        return round(cal.working_hours_between(baseline, d) / day_hrs, 2)

    target, target_source = _target(schedule, o)
    probability = _share_at_or_before(spread, target) if target else None
    baseline_rank = _share_at_or_before(spread, baseline) if spread else None

    # Tornado: one at a time, the largest activities on the baseline Longest Path. A
    # delay only reaches the finish through the driving chain, so candidates off it
    # would mostly draw a flat line; the path is where the runs carry information.
    path = set(scenario.longest_path_ids(base_dates, tasks, links))
    def size(t):
        return -t.remaining_hrs
    candidates = sorted([t for t in sampled if t.id in path], key=size)[:tornado_top]
    if len(candidates) < tornado_top:
        chosen = {t.id for t in candidates}
        candidates += sorted([t for t in sampled if t.id not in chosen], key=size)[:tornado_top - len(candidates)]
    tornado = []
    for t in candidates:
        rows = []
        for factor in (low, high):
            batch = [scenario.replace(t2, remaining_hrs=t2.remaining_hrs * factor) if t2.id == t.id else t2
                     for t2 in tasks]
            rows.append(pass_.finish(batch))
        if rows[0] is None or rows[1] is None:
            continue
        span_hrs = cal.working_hours_between(rows[0], rows[1])
        a = codes.get(t.id) or {}
        tornado.append({
            "task_id": t.id, "task_code": a.get("task_code"), "task_name": a.get("task_name"),
            "remaining_hrs": round(t.remaining_hrs, 2),
            "finish_low": _iso(rows[0]), "finish_high": _iso(rows[1]),
            "span_hrs": round(span_hrs, 2), "span_days": round(span_hrs / day_hrs, 2),
        })
    tornado.sort(key=lambda r: -r["span_hrs"])
    tornado = [r for r in tornado if r["span_hrs"] > scenario._ONE_MINUTE_S / 3600][:tornado_top]

    return {
        "schema": "xerlock.qsra/1",
        "supported": True,
        "reason": None,
        "self_check": check,
        "basis": basis,
        "iterations": iterations,
        "seed": seed,
        "factors": {"low": low, "mode": mode, "high": high},
        "sampled_activities": len(sampled),
        "baseline": {**baseline_info, "finish": _iso(baseline)},
        "finish": {
            "p10": _iso(percentiles["p10"]), "p50": _iso(percentiles["p50"]),
            "p80": _iso(percentiles["p80"]), "p90": _iso(percentiles["p90"]),
            "mean": _iso(mean_date),
            "min": _iso(min(spread)) if spread else None,
            "max": _iso(max(spread)) if spread else None,
            "std_dev_hrs": round(math.sqrt(variance) / 3600, 1),
            "std_dev_days": round(math.sqrt(variance) / 3600 / day_hrs, 1),
            "p50_delta_hrs": round(cal.working_hours_between(baseline, percentiles["p50"]), 1),
            "p50_delta_days": days(percentiles["p50"]),
            "p80_delta_days": days(percentiles["p80"]),
            "p90_delta_days": days(percentiles["p90"]),
            "baseline_percentile": baseline_rank,
        },
        "target": {
            "date": _iso(target),
            "source": target_source,
            "probability": probability,
        },
        "histogram": _histogram(spread),
        "tornado": tornado,
        "tornado_screen": "The largest activities on the baseline Longest Path, one at a time "
                          "at the optimistic and pessimistic factor; other activities held most likely",
        "independent_durations": True,
        "elapsed_ms": round((time.perf_counter() - started) * 1000),
    }
