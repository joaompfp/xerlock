"""A large synthetic .xer, built in memory, to prove the reader and the engine scale.

The sample is 24 activities; real submissions run to thousands. This builds a layered
network of N activities (a seeded random DAG: each activity depends on one to three from
the layer before) under a WBS of ~N/50 nodes, using the sample's calendar, project and
scheduling-option rows so the file is a valid P6 export. Run it directly to get a file:

    python -m tests.synthetic 8000 /tmp/large.xer
"""

import random
import sys
from datetime import datetime, timedelta
from pathlib import Path

SAMPLE = Path(__file__).resolve().parent.parent / "examples" / "sample-schedule.xer"


def _tables(text: str) -> dict:
    out, cur = {}, None
    for line in text.split("\n"):
        p = line.split("\t")
        if p[0] == "%T":
            cur = out.setdefault(p[1], {"f": [], "r": []})
        elif p[0] == "%F" and cur is not None:
            cur["f"] = p[1:]
        elif p[0] == "%R" and cur is not None:
            cur["r"].append(p[1:])
    return out


def _fmt(d: datetime) -> str:
    return d.strftime("%Y-%m-%d %H:%M")


def build_xer(activities: int = 8000, seed: int = 1, layer_width: int = 40, dates: dict | None = None) -> str:
    """The text of a synthetic .xer with `activities` activities. `dates` (task id -> the engine's
    Dates) replaces the placeholder dates and floats; see `consistent_xer`."""
    rng = random.Random(seed)
    t = _tables(SAMPLE.read_text(encoding="utf-8"))
    proj_id = t["PROJECT"]["r"][0][t["PROJECT"]["f"].index("proj_id")]
    lines = [SAMPLE.read_text(encoding="utf-8").split("\n")[0]]

    def emit(name, fields, rows):
        lines.append(f"%T\t{name}")
        lines.append("%F\t" + "\t".join(fields))
        lines.extend("%R\t" + "\t".join(r) for r in rows)

    for name in ("CALENDAR", "PROJECT"):
        emit(name, t[name]["f"], t[name]["r"])

    # WBS: a root and one node per ~50 activities.
    wf = t["PROJWBS"]["f"]
    n_wbs = max(1, activities // 50)
    wbs_rows = []
    for i in range(n_wbs + 1):
        row = {f: "" for f in wf}
        row.update(wbs_id=str(i + 1), proj_id=proj_id, obs_id="1", seq_num=str(i), proj_node_flag="Y" if i == 0 else "N",
                   status_code="WS_Open", wbs_short_name=f"W{i:03d}" if i else "ROOT", wbs_name=f"Package {i}" if i else "Synthetic programme",
                   parent_wbs_id="" if i == 0 else "1")
        wbs_rows.append([row[f] for f in wf])
    emit("PROJWBS", wf, wbs_rows)

    # Activities in layers; each depends on 1-3 of the previous layer, so every path is long.
    tf = t["TASK"]["f"]
    start = datetime(2026, 3, 2, 8, 0)
    task_rows, pred_rows, layers, tid = [], [], [], 0
    pf = t["TASKPRED"]["f"]
    while tid < activities:
        layer = []
        for _ in range(min(layer_width, activities - tid)):
            tid += 1
            depth = len(layers)
            es = start + timedelta(days=depth * 7)
            ef = es + timedelta(days=4, hours=8)
            d = dates[tid] if dates else None
            if d:
                es, ef = d.es, d.ef
            row = {f: "" for f in tf}
            row.update(task_id=str(tid), proj_id=proj_id, wbs_id=str(2 + (tid - 1) % n_wbs), clndr_id=t["CALENDAR"]["r"][0][0],
                       complete_pct_type="CP_Phys", task_type="TT_Task", duration_type="DT_FixedDUR2", status_code="TK_NotStart",
                       task_code=f"A{tid:06d}", task_name=f"Synthetic activity {tid}", total_float_hr_cnt=str(d.tf if d else 0), free_float_hr_cnt=str(d.ff if d else 0),
                       remain_drtn_hr_cnt="40", target_drtn_hr_cnt="40", early_start_date=_fmt(es), early_end_date=_fmt(ef),
                       late_start_date=_fmt(d.ls if d else es), late_end_date=_fmt(d.lf if d else ef), target_start_date=_fmt(es), target_end_date=_fmt(ef),
                       cstr_type="", driving_path_flag="N")
            task_rows.append([row[f] for f in tf])
            layer.append(tid)
            if layers:
                for pred in rng.sample(layers[-1], k=min(len(layers[-1]), rng.randint(1, 3))):
                    p = {f: "" for f in pf}
                    p.update(task_pred_id=str(len(pred_rows) + 1), task_id=str(tid), pred_task_id=str(pred), proj_id=proj_id,
                             pred_proj_id=proj_id, pred_type="PR_FS", lag_hr_cnt="0")
                    pred_rows.append([p[f] for f in pf])
        layers.append(layer)
    emit("TASK", tf, task_rows)
    emit("SCHEDOPTIONS", t["SCHEDOPTIONS"]["f"], t["SCHEDOPTIONS"]["r"])
    emit("TASKPRED", pf, pred_rows)
    lines.append("%E")
    return "\n".join(lines) + "\n"


def consistent_xer(activities: int = 8000, seed: int = 1) -> str:
    """The same network with dates and floats the engine reproduces exactly, so the scenario
    tools accept it (they refuse a file whose stored dates they cannot recompute)."""
    import tempfile

    from opencpm import p6 as cpm
    from backend import scenario
    from backend.main import parse_xer

    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "first.xer"
        path.write_text(build_xer(activities, seed), encoding="utf-8")
        served = parse_xer(str(path)).model_dump()
    cals, default_cal = scenario.calendars_of(served)
    dates = cpm.schedule(scenario.tasks_of(served), scenario.links_of(served), cals, default_cal,
                         scenario.options_of(served))
    return build_xer(activities, seed, dates=dates)


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    out = Path(sys.argv[2] if len(sys.argv) > 2 else "synthetic.xer")
    out.write_text(consistent_xer(n), encoding="utf-8")
    print(f"wrote {n} activities to {out}")
