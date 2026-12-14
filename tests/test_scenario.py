"""The scenario tools: rebuilding a schedule from what the API serves, the risk
simulation and the what-if sandbox. Every test runs on the synthetic sample; the
simulation is seeded, so its figures are asserted, not just its shape."""

import copy

import pytest
from fastapi.testclient import TestClient

from opencpm import p6 as cpm
from backend import qsra, scenario, whatif
from backend.main import app

client = TestClient(app)


@pytest.fixture(scope="module")
def served(schedule):
    return schedule.model_dump()


def prepared(s):
    return scenario.prepare(s)


# ── Rebuilding the engine's input ─────────────────────────────────────────────


def test_the_sample_rebuilds_and_reproduces_its_own_dates(served):
    tasks, links, cals, default_cal, opts = prepared(served)
    assert len(tasks) == 24 and len(links) == 29
    dates, check = scenario.reproduce(served, tasks, links, cals, default_cal, opts)
    assert check["self_checked"] is True
    assert check["differing"] == 0
    assert scenario.project_finish(dates, tasks) is not None


def test_forward_only_finish_equals_the_full_schedule_finish(served):
    tasks, links, cals, default_cal, opts = prepared(served)
    dates = cpm.schedule(tasks, links, cals, default_cal, opts)
    assert cpm.project_finish(tasks, links, cals, default_cal, opts) == scenario.project_finish(dates, tasks)


def test_a_microsoft_project_file_is_refused_by_name(served):
    s = copy.deepcopy(served)
    s["project"]["source_format"] = "mspdi"
    with pytest.raises(scenario.NotSupported, match="Primavera P6"):
        prepared(s)


def test_a_file_the_engine_refused_is_refused_here(served):
    s = copy.deepcopy(served)
    s["project"]["recalculation"] = {"supported": False, "reason": "3 resource-dependent activities", "differing": 0}
    with pytest.raises(scenario.NotSupported, match="resource-dependent"):
        prepared(s)


def test_a_file_that_did_not_reproduce_is_refused_here(served):
    s = copy.deepcopy(served)
    s["project"]["recalculation"] = {"supported": True, "reason": None, "differing": 2}
    with pytest.raises(scenario.NotSupported, match="differs from the file"):
        prepared(s)


def test_a_rebuilt_schedule_that_does_not_match_is_refused(served):
    """The guard: if the rebuild loses something (here, a lag), the reproduction check
    refuses rather than simulating a different programme."""
    s = copy.deepcopy(served)
    for a in s["activities"]:
        for p in a["predecessors"]:
            p["lag_hrs"] = 0
    tasks, links, cals, default_cal, opts = prepared(s)
    with pytest.raises(scenario.NotSupported, match="could not be rebuilt"):
        scenario.reproduce(s, tasks, links, cals, default_cal, opts)


# ── Risk simulation ───────────────────────────────────────────────────────────


def test_the_simulation_is_reproducible_under_its_seed(served):
    a = qsra.run(served, {"iterations": 80, "seed": 42})
    b = qsra.run(served, {"iterations": 80, "seed": 42})
    assert a["finish"] == b["finish"]
    assert a["histogram"] == b["histogram"]
    assert a["tornado"] == b["tornado"]


def test_a_stale_file_is_simulated_from_its_recalculation_and_says_so(served):
    """A file whose stored dates are out of date is refused on the file's basis and runs on the recalculated one,
    whose baseline is the engine's own and which does not check itself against the stale dates."""
    stale = copy.deepcopy(served)
    stale["project"]["recalculation"] = {"supported": True, "reason": None, "differing": 7}
    with pytest.raises(scenario.NotSupported, match="differs from the file"):
        qsra.run(stale, {"iterations": 60, "seed": 1})
    r = qsra.run(stale, {"iterations": 60, "seed": 1, "basis": "recalculated"})
    assert r["basis"] == "recalculated"
    assert r["self_check"] == {"compared": 0, "differing": 7, "self_checked": False}
    # the same network as the file's own run, so the same plan
    assert r["baseline"]["finish"] == qsra.run(served, {"iterations": 60, "seed": 1})["baseline"]["finish"]


def test_the_simulation_basis_is_validated(served):
    with pytest.raises(scenario.NotSupported, match="basis"):
        qsra.run(served, {"iterations": 60, "basis": "nonsense"})


def test_a_different_seed_draws_a_different_sample(served):
    a = qsra.run(served, {"iterations": 80, "seed": 1})
    b = qsra.run(served, {"iterations": 80, "seed": 2})
    assert a["finish"]["p50"] != b["finish"]["p50"]


def test_percentiles_are_ordered_and_the_baseline_is_in_the_distribution(served):
    r = qsra.run(served, {"iterations": 100, "seed": 3})
    p = [r["finish"][k] for k in ("p10", "p50", "p80", "p90")]
    assert p == sorted(p)
    assert 0 <= r["finish"]["baseline_percentile"] <= 1
    assert r["finish"]["min"] <= r["finish"]["p50"] <= r["finish"]["max"]
    assert sum(b["count"] for b in r["histogram"]) == r["iterations"]


def test_the_simulation_reports_its_target_and_a_tornado(served):
    r = qsra.run(served, {"iterations": 60, "seed": 5})
    assert r["target"]["date"] and r["target"]["source"]
    assert 0.0 <= r["target"]["probability"] <= 1.0
    assert r["tornado"], "the sample's longest path has activities with remaining duration"
    spans = [t["span_hrs"] for t in r["tornado"]]
    assert spans == sorted(spans, reverse=True)
    assert all(t["span_hrs"] > 0 for t in r["tornado"])


def test_simulation_settings_are_validated(served):
    with pytest.raises(scenario.NotSupported, match="optimistic"):
        qsra.run(served, {"low": 1.2, "high": 1.1})
    with pytest.raises(scenario.NotSupported, match="iterations"):
        qsra.run(served, {"iterations": 5})
    with pytest.raises(scenario.NotSupported, match="numbers"):
        qsra.run(served, {"iterations": "many"})


# ── What-if sandbox ───────────────────────────────────────────────────────────


def by_code(s, code):
    return next(a for a in s["activities"] if a["task_code"] == code)


def test_compressing_an_activity_pulls_the_finish_forward(served):
    a = by_code(served, "MEP-020")
    r = whatif.run(served, [{"op": "set_duration", "task_id": a["task_id"], "days": 12}])
    assert r["applied"][0]["detail"].startswith("remaining duration")
    assert r["finish_delta_hrs"] is not None and r["finish_delta_hrs"] < 0
    assert r["changed_count"] > 0
    assert r["scenario"]["finish"] < r["baseline"]["finish"]
    assert r["newly_critical"] or r["left_critical"]


def test_a_change_that_moves_nothing_says_so(served):
    """Removing the sample's Finish-On-Or-Before dates changes no date: the schedule is
    already earlier than both. The report must show a zero delta, not invent one."""
    a = by_code(served, "MS-030")
    r = whatif.run(served, [{"op": "remove_constraint", "task_id": a["task_id"]}])
    assert r["finish_delta_days"] == 0
    assert r["changed_count"] == 0


def test_removing_a_constraint_requires_one(served):
    a = by_code(served, "MS-010")
    with pytest.raises(scenario.NotSupported, match="carries no constraint"):
        whatif.run(served, [{"op": "remove_constraint", "task_id": a["task_id"]}])


def test_a_link_can_be_added_and_removed(served):
    pred, succ = by_code(served, "ST-010"), by_code(served, "CX-010")
    r = whatif.run(served, [
        {"op": "add_link", "pred": pred["task_id"], "succ": succ["task_id"], "type": "PR_FS"},
        {"op": "remove_link", "pred": pred["task_id"], "succ": succ["task_id"]},
    ])
    assert r["applied"][0]["detail"].startswith("ST-010 -> CX-010")
    assert r["applied"][1]["detail"].startswith("removed ST-010 -> CX-010")
    assert r["finish_delta_days"] == 0


def test_a_change_that_creates_a_loop_is_refused(served):
    pred, succ = by_code(served, "CX-010"), by_code(served, "MEP-020")
    with pytest.raises(scenario.NotSupported, match="logic loop"):
        whatif.run(served, [{"op": "add_link", "pred": pred["task_id"], "succ": succ["task_id"], "type": "PR_FS"}])


def test_an_unknown_activity_is_named(served):
    with pytest.raises(scenario.NotSupported, match="not in this schedule"):
        whatif.run(served, [{"op": "set_duration", "task_id": 999999, "days": 1}])


def test_an_unknown_operation_is_refused(served):
    with pytest.raises(scenario.NotSupported, match="unknown operation"):
        whatif.run(served, [{"op": "delete_everything", "task_id": 1}])


def test_no_changes_is_refused(served):
    with pytest.raises(scenario.NotSupported, match="no changes"):
        whatif.run(served, [])


# ── The API route (for integrations; the app runs the same code in the browser) ──


def test_the_scenario_route_runs_a_simulation(served):
    r = client.post("/api/scenario", json={"kind": "qsra", "schedule": served, "options": {"iterations": 50, "seed": 9}})
    assert r.status_code == 200
    body = r.json()
    assert body["schema"] == "xerlock.qsra/1" and body["finish"]["p50"]


def test_the_scenario_route_reports_a_refusal_as_422(served):
    s = copy.deepcopy(served)
    s["project"]["source_format"] = "mspdi"
    op = {"op": "remove_constraint", "task_id": s["activities"][0]["task_id"]}
    r = client.post("/api/scenario", json={"kind": "whatif", "schedule": s, "options": {"operations": [op]}})
    assert r.status_code == 422
    assert "Primavera P6" in r.json()["detail"]


def test_the_scenario_route_rejects_an_unknown_kind(served):
    r = client.post("/api/scenario", json={"kind": "levitate", "schedule": served})
    assert r.status_code == 400


def test_the_longest_path_includes_every_activity_finishing_last():
    # Two independent 8-hour activities end together: both drive the finish, whichever
    # has the lower id. Tracing from one alone would call the other newly critical when
    # the first is shortened.
    from datetime import datetime as dt
    from opencpm.p6 import Options, Task, schedule
    from opencpm.worktime import WorkCalendar
    week = {str(d): [] for d in range(1, 8)}
    for d in "23456":
        week[d] = [{"start": "08:00", "finish": "16:00"}]
    cal = WorkCalendar(week, [])
    tasks = [Task(id=1, remaining_hrs=8.0, clndr_id="5d"), Task(id=2, remaining_hrs=8.0, clndr_id="5d")]
    dates = schedule(tasks, [], {"5d": cal}, cal, Options(data_date=dt(2026, 3, 2, 8)))
    assert dates[1].ef == dates[2].ef
    assert scenario.longest_path_ids(dates, tasks, []) == [1, 2]
