"""Half-step between two served snapshots of the sample."""

import copy

import pytest

from backend import halfstepanalysis, scenario


@pytest.fixture(scope="module")
def served(schedule):
    return schedule.model_dump()


def test_the_same_file_twice_moves_nothing(served):
    r = halfstepanalysis.run(served, {"earlier": served})
    assert (r["progress_days"], r["replanning_days"], r["total_days"]) == (0, 0, 0)
    assert r["stale"] == {"earlier": 0, "later": 0}


def test_a_longer_duration_in_the_later_file_is_replanning(served):
    later = copy.deepcopy(served)
    a = next(x for x in later["activities"] if x["status"] == "TK_NotStart" and x["is_longest_path"] and x["duration_hrs"] > 0)
    a["remain_duration_hrs"] = float(a["remain_duration_hrs"]) + 80
    r = halfstepanalysis.run(later, {"earlier": served})
    assert r["progress_days"] == 0
    assert r["replanning_days"] > 0 and r["replanning_days"] == r["total_days"]


def test_the_basis_names_the_order_of_the_steps(served):
    assert "progress applied first" in halfstepanalysis.run(served, {"earlier": served})["basis"]


def test_it_needs_an_earlier_file(served):
    with pytest.raises(scenario.NotSupported, match="earlier file"):
        halfstepanalysis.run(served, {})


def test_it_is_reachable_through_the_one_dispatch(served):
    assert scenario.analyse("halfstep", served, {"earlier": served})["schema"] == "xerlock.halfstep/1"


def _renumbered(served, offset=100000):
    """The same programme exported again: every internal id differs, the activity codes do not."""
    s = copy.deepcopy(served)
    for a in s["activities"]:
        a["task_id"] += offset
        for r in (a.get("predecessors") or []) + (a.get("successors") or []):
            r["task_id"] += offset
    return s


def test_files_that_number_their_activities_differently_are_matched_by_code(served):
    r = halfstepanalysis.run(served, {"earlier": _renumbered(served)})
    assert (r["progress_days"], r["replanning_days"], r["total_days"]) == (0, 0, 0)


def test_progress_reaches_the_same_activity_when_the_ids_differ_too(served):
    """MEP-020 is on the longest path. The later file has it completed: that is progress, and it must reach the
    same activity in the earlier file, not a stranger that happens to carry the id."""
    later = copy.deepcopy(served)
    a = next(x for x in later["activities"] if x["task_code"] == "MEP-020")
    a["status"], a["act_start"], a["act_end"] = "TK_Complete", "2026-03-02 08:00", "2026-03-02 16:00"
    a["remain_duration_hrs"] = 0
    same_ids = halfstepanalysis.run(later, {"earlier": served})
    assert same_ids["progress_days"] < 0                   # the completed work shortens the finish
    renumbered = halfstepanalysis.run(later, {"earlier": _renumbered(served)})
    assert (renumbered["progress_days"], renumbered["replanning_days"]) == (same_ids["progress_days"], same_ids["replanning_days"])


def test_a_code_on_two_activities_is_refused_by_name(served):
    dup = copy.deepcopy(served)
    dup["activities"][1]["task_code"] = dup["activities"][0]["task_code"]
    with pytest.raises(scenario.NotSupported, match="on two activities"):
        halfstepanalysis.run(served, {"earlier": dup})
