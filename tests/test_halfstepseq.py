"""The half-step along a sequence of updates: each step is the two-file split, and the sum is said to be a sum."""

import copy

import pytest

from backend import halfstepanalysis, halfstepseq, scenario


@pytest.fixture(scope="module")
def served(schedule):
    return schedule.model_dump()


def _longer(served, hrs, data_date=None):
    """The same programme one update later: a longest-path activity needs `hrs` more hours of work."""
    s = copy.deepcopy(served)
    a = next(x for x in s["activities"] if x["status"] == "TK_NotStart" and x["is_longest_path"] and x["duration_hrs"] > 0)
    a["remain_duration_hrs"] = float(a["remain_duration_hrs"]) + hrs
    if data_date:
        s["project"]["data_date"] = data_date
    return s


@pytest.fixture(scope="module")
def chain(served):
    """Three updates with one data date, so the whole movement is replanning: the sample, +80 h, then +40 h more."""
    b = _longer(served, 80)
    c = _longer(b, 40)
    return served, b, c


def test_a_sequence_has_one_step_per_pair_and_each_is_the_two_file_split(chain):
    a, b, c = chain
    r = halfstepseq.run(c, {"updates": [a, b]})
    first = halfstepanalysis.run(b, {"earlier": a})
    assert r["steps"][0]["replanning_days"] == first["replanning_days"] > 0
    assert r["steps"][0]["progress_days"] == 0


def test_each_step_reports_the_data_dates_of_its_two_files(chain):
    a, b, c = chain
    b2, c2 = copy.deepcopy(b), copy.deepcopy(c)
    b2["project"]["data_date"], c2["project"]["data_date"] = "2026-02-01 08:00", "2026-03-01 08:00"
    r = halfstepseq.run(c2, {"updates": [a, b2]})
    assert [(s["earlier_data_date"], s["later_data_date"]) for s in r["steps"]][1] == ("2026-02-01", "2026-03-01")
    assert r["steps"][0]["earlier_data_date"] == a["project"]["data_date"][:10]


def test_the_totals_are_the_sum_of_the_steps_and_telescope_to_the_finish_movement(chain):
    a, b, c = chain
    r = halfstepseq.run(c, {"updates": [a, b]})
    assert r["totals"]["total_days"] == round(sum(s["total_days"] for s in r["steps"]), 2)
    # one calendar here, so the steps' finishes chain and their sum is the whole movement
    assert r["totals"]["total_days"] == halfstepanalysis.run(c, {"earlier": a})["total_days"]


def test_the_basis_says_the_sum_is_not_the_split_of_first_against_last(chain):
    a, b, c = chain
    basis = halfstepseq.run(c, {"updates": [a, b]})["basis"]
    assert "progress applied first" in basis
    assert "not the split of the first file against the last" in basis


def test_it_needs_an_earlier_update(served):
    with pytest.raises(scenario.NotSupported, match="earlier update"):
        halfstepseq.run(served, {})


def test_a_step_that_cannot_be_rescheduled_is_named_with_its_dates(chain):
    a, b, c = chain
    broken = copy.deepcopy(b)
    broken["project"]["source_format"] = "mspdi"
    broken["project"]["data_date"] = "2026-02-01 08:00"
    with pytest.raises(scenario.NotSupported, match=r"step 1 \(data date .* to 2026-02-01\)"):
        halfstepseq.run(c, {"updates": [a, broken]})


def test_a_sequence_is_capped(served):
    with pytest.raises(scenario.NotSupported, match="limited to"):
        halfstepseq.run(served, {"updates": [served] * halfstepseq.MAX_FILES})


def test_stale_counts_are_carried_per_step(chain):
    a, b, c = chain
    stale = copy.deepcopy(b)
    stale["project"]["recalculation"] = {**stale["project"]["recalculation"], "differing": 3}
    r = halfstepseq.run(c, {"updates": [a, stale]})
    assert r["steps"][0]["stale"]["later"] == 3 and r["steps"][1]["stale"]["earlier"] == 3


def test_it_is_reachable_through_the_one_dispatch(chain):
    a, b, c = chain
    assert scenario.analyse("halfstepseq", c, {"updates": [a, b]})["schema"] == "xerlock.halfstepseq/1"
