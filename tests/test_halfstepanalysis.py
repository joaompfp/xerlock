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
