"""Recalculation as the authority: the engine's dates, float and critical flags for every
activity, for a file whose stored dates are stale as well as for one that is current. The result
never replaces anything by itself; the page marks every value it shows from here
(docs/METHODOLOGY.md, "Recalculated values"). Runs on the synthetic sample only."""

import copy
from datetime import datetime, timedelta

import pytest

from backend import recalculated, scenario


@pytest.fixture(scope="module")
def served(schedule):
    return schedule.model_dump()


def stale(served, code="EW-030", days=3):
    """The sample as a file whose stored dates were never recalculated: one activity's stored dates
    and float are wrong, and the file's own recalculation report says so, as the parser would."""
    s = copy.deepcopy(served)
    a = next(x for x in s["activities"] if x["task_code"] == code)
    for f in ("early_start", "early_end"):
        a[f] = (datetime.fromisoformat(a[f]) + timedelta(days=days)).isoformat(sep=" ", timespec="minutes")
    a["total_float_hrs"] = (a["total_float_hrs"] or 0) + 8 * days
    r = s["project"]["recalculation"]
    r["differing"] = 1
    r["by_field"]["es"] = r["by_field"]["ef"] = r["by_field"]["tf"] = 1
    r["differences"] = [
        {"task_id": a["task_id"], "field": "es", "computed": "x", "stored": "y", "delta_hrs": -24.0},
        {"task_id": a["task_id"], "field": "ef", "computed": "x", "stored": "y", "delta_hrs": -24.0},
        {"task_id": a["task_id"], "field": "tf", "computed": 0, "stored": 24, "delta_hrs": -24.0},
    ]
    return s, a["task_id"]


def test_a_current_file_is_recalculated_to_its_own_values(served):
    out = recalculated.run(served)
    assert out["schema"] == "xerlock.recalculated/1"
    assert out["differing"] == 0 and out["differs"] == {}
    by_id = {a["task_id"]: a for a in served["activities"]}
    for tid, r in out["activities"].items():
        a = by_id[int(tid)]
        assert (r["es"], r["ef"]) == (a["early_start"][:16], a["early_end"][:16])
        assert r["tf"] == pytest.approx(a["total_float_hrs"])


def test_a_stale_file_is_recalculated_from_its_logic_not_from_what_it_stores(served):
    s, tid = stale(served)
    out = recalculated.run(s)
    fresh = recalculated.run(served)
    assert out["activities"] == fresh["activities"]            # the stale numbers play no part in the result
    assert out["differing"] == 1
    assert out["differs"] == {str(tid): ["es", "ef", "tf"]}    # which fields the file got wrong, from its own report


def test_every_value_says_what_the_engine_used(served):
    out = recalculated.run(served)
    assert set(out["options"]) >= {"progress_mode", "float_type", "lag_calendar", "critical_basis", "data_date"}
    assert out["options"]["data_date"] == served["project"]["data_date"][:16]


def test_completed_work_and_wbs_summaries_get_no_recalculated_dates(served):
    ids = {int(t) for t in recalculated.run(served)["activities"]}
    for a in served["activities"]:
        if a["status"] == "TK_Complete" or a["task_type"] == "TT_WBS":
            assert a["task_id"] not in ids
        else:
            assert a["task_id"] in ids


def test_critical_flags_follow_the_projects_own_definition(served):
    out = recalculated.run(served)
    by_id = {a["task_id"]: a for a in served["activities"]}
    assert {int(t) for t, r in out["activities"].items() if r["critical"]} == \
           {tid for tid in map(int, out["activities"]) if by_id[tid]["is_critical"]}


def test_driving_predecessors_are_reported(served):
    out = recalculated.run(served)
    assert any(r["driving"] for r in out["activities"].values())
    ids = {int(t) for t in out["activities"]}
    assert all(set(r["driving"]) <= ids | {a["task_id"] for a in served["activities"]} for r in out["activities"].values())


@pytest.mark.parametrize("break_it, match", [
    (lambda s: s["project"].update(source_format="mspdi"), "Primavera P6"),
    (lambda s: s["project"]["recalculation"].update(supported=False, reason="2 TT_Rsrc"), "TT_Rsrc"),
    (lambda s: s["project"].update(recalculation=None), "before the recalculation engine"),
])
def test_files_the_engine_does_not_model_are_refused_by_name(served, break_it, match):
    s = copy.deepcopy(served)
    break_it(s)
    with pytest.raises(scenario.NotSupported, match=match):
        recalculated.run(s)


def test_the_scenario_tools_still_refuse_a_stale_file(served):
    """A what-if on a stale file is only offered where the page shows it is built on recalculated values."""
    s, _ = stale(served)
    with pytest.raises(scenario.NotSupported, match="differs from the file"):
        scenario.prepare(s)


def test_the_shared_entry_point_knows_the_new_kind(served):
    assert scenario.analyse("recalculate", served)["schema"] == "xerlock.recalculated/1"


def test_a_current_file_recalculates_to_its_own_project_figures(served):
    """The figures the parser derives from the activities (the range, the counts, the CPLI), recomputed the
    same way from the recalculated ones: for a current file they are the file's own."""
    out = recalculated.run(served)["project"]
    p = served["project"]
    assert out["earliest_start"][:16] == p["earliest_start"][:16] and out["latest_end"][:16] == p["latest_end"][:16]
    assert (out["total_critical"], out["total_longest_path"], out["total_negative_float"]) == \
           (p["total_critical"], p["total_longest_path"], p["total_negative_float"])
    assert out["cpli"]["value"] == pytest.approx(p["cpli"]["value"], abs=1e-3)
    assert out["cpli"]["finish_task_id"] == p["cpli"]["finish_task_id"]


def test_the_longest_path_is_flagged_per_activity_as_the_parser_traces_it(served):
    out = recalculated.run(served)
    by_id = {a["task_id"]: a for a in served["activities"]}
    assert {int(t) for t, r in out["activities"].items() if r["longest"]} == \
           {int(t) for t in out["activities"] if by_id[int(t)]["is_longest_path"]}


def test_a_stale_files_project_figures_follow_the_recalculation_not_what_it_stores(served):
    """The project range and the finish come from the dates the engine places: a file whose stored dates
    put the last activity three days late has a latest end the recalculation brings back."""
    s = copy.deepcopy(served)
    last = max((a for a in s["activities"] if a["early_end"]), key=lambda a: a["early_end"])
    last["early_end"] = (datetime.fromisoformat(last["early_end"]) + timedelta(days=9)).isoformat(sep=" ", timespec="minutes")
    s["project"]["latest_end"] = last["early_end"]
    assert recalculated.run(s)["project"]["latest_end"][:16] == served["project"]["latest_end"][:16]


# ── What-if on the recalculated baseline ──────────────────────────────────────

from backend import whatif  # noqa: E402

_EDIT = lambda s: [{"op": "set_duration", "task_id": next(a["task_id"] for a in s["activities"] if a["task_code"] == "EW-030"), "days": 12}]  # noqa: E731


def test_a_what_if_on_a_stale_file_is_refused_unless_it_is_asked_to_use_the_recalculation(served):
    s, _ = stale(served)
    with pytest.raises(scenario.NotSupported, match="differs from the file"):
        whatif.run(s, _EDIT(s))
    with pytest.raises(scenario.NotSupported, match="basis"):
        whatif.run(s, _EDIT(s), "nonsense")


def test_the_recalculated_baseline_is_the_engines_not_the_stale_files(served):
    s, _ = stale(served)
    r = whatif.run(s, _EDIT(s), "recalculated")
    reference = whatif.run(served, _EDIT(served))           # the same edit on the file that is current
    assert r["basis"] == "recalculated"
    assert r["baseline"] == reference["baseline"] and r["scenario"] == reference["scenario"]
    assert r["finish_delta_hrs"] == reference["finish_delta_hrs"]


def test_the_result_says_nothing_was_checked_against_the_stale_dates(served):
    s, _ = stale(served)
    check = whatif.run(s, _EDIT(s), "recalculated")["self_check"]
    assert check == {"compared": 0, "differing": 1, "self_checked": False}


def test_a_file_the_engine_does_not_model_is_still_refused_on_the_recalculated_basis(served):
    s = copy.deepcopy(served)
    s["project"]["recalculation"].update(supported=False, reason="2 TT_Rsrc")
    with pytest.raises(scenario.NotSupported, match="TT_Rsrc"):
        whatif.run(s, _EDIT(s), "recalculated")


def test_the_default_basis_is_the_files_and_says_so(served):
    assert whatif.run(served, _EDIT(served))["basis"] == "file"


def test_the_recalculated_result_numbers_the_float_paths_and_says_what_the_numbering_rests_on(served):
    from backend import recalculated
    r = recalculated.run(served)
    fp = r["float_paths"]
    assert fp["paths"] and fp["paths"][0]["number"] == 1
    assert "not verified" in fp["basis"]
    numbered = [a["float_path"] for a in r["activities"].values() if "float_path" in a]
    assert numbered and min(numbered) == 1


def test_the_result_says_whether_the_file_carries_float_paths_of_its_own(served):
    from backend import recalculated
    assert recalculated.run(served)["float_paths"]["stored_in_file"] is False


def test_a_file_that_stores_float_paths_is_said_to_on_the_real_upload_path(tmp_path):
    """The flag comes from the file as read, through the served structure and the rebuild; the Path
    tooltip must not claim the file stores none when it does."""
    from pathlib import Path
    from backend import recalculated
    from backend.schedule import parse_schedule
    text = (Path(__file__).resolve().parent.parent / "examples" / "sample-schedule.xer").read_text(encoding="cp1252")
    out, table = [], ""
    for line in text.split("\n"):
        p = line.rstrip("\r").split("\t")
        if p[0] == "%T":
            table = p[1]
        if table == "TASK" and p[0] == "%F":
            p.append("float_path")
        elif table == "TASK" and p[0] == "%R":
            p.append("1")
        out.append("\t".join(p))
    f = tmp_path / "paths.xer"
    f.write_text("\n".join(out), encoding="cp1252")
    served = parse_schedule(str(f))
    assert served["project"]["schedule_options"]["float_path_stored"] is True
    assert recalculated.run(served)["float_paths"]["stored_in_file"] is True
