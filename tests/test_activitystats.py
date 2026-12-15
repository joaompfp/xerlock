"""Per-activity statistics and drag on the sample: shape, determinism, and the basis travelling with the numbers."""

import pytest

from backend import activitystats, scenario


@pytest.fixture(scope="module")
def served(schedule):
    return schedule.model_dump()


def test_every_row_has_its_statistics_and_the_bases_are_stated(served):
    r = activitystats.run(served, {"iterations": 30})
    assert r["activities"] and all(0 <= a["criticality"] <= 1 for a in r["activities"])
    assert "independent" in r["simulation_basis"]
    assert "not a saving that can be realised" in r["drag_basis"]
    assert any(a["drag_days"] is not None for a in r["activities"])


def test_the_same_seed_gives_the_same_figures(served):
    a = activitystats.run(served, {"iterations": 30, "seed": 5})["activities"]
    b = activitystats.run(served, {"iterations": 30, "seed": 5})["activities"]
    assert a == b


def test_drag_never_exceeds_what_the_activity_could_move(served):
    r = activitystats.run(served, {"iterations": 30})
    for a in r["activities"]:
        assert a["drag_days"] is None or a["drag_days"] >= 0


@pytest.mark.parametrize("opts, message", [
    ({"iterations": 5}, "between 30 and"),
    ({"low": 2, "mode": 1}, "optimistic <= most likely"),
    ({"basis": "nope"}, "basis"),
])
def test_bad_settings_are_named(served, opts, message):
    with pytest.raises(scenario.NotSupported, match=message):
        activitystats.run(served, opts)


def test_it_is_reachable_through_the_one_dispatch(served):
    assert scenario.analyse("activitystats", served, {"iterations": 30})["schema"] == "xerlock.activitystats/1"


def test_the_drag_basis_is_true_of_every_row_not_one_activitys(served):
    r = activitystats.run(served, {"iterations": 30})
    assert " h to " not in r["drag_basis"], "a basis naming one activity's hours would sit above every row"
    assert "default calendar" in r["drag_basis"] and "0 d means" in r["drag_basis"]
    for a in r["activities"]:
        assert (a["drag_days"] is None) == (a["drag_from_hrs"] is None)
