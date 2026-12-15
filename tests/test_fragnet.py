"""The what-if fragnet: proposed activities tied into the network, rescheduled by the same
engine. On the synthetic sample, FIT-030 (id 18) has 46 working days of float into CX-010
(id 19), which is critical, so a fragnet between them either fits in that float or pushes the
finish, and the test says which and by how much."""

import copy

import pytest

from backend import whatif
from backend.scenario import NotSupported

FIT_030, CX_010, MEP_060 = 18, 19, 13


@pytest.fixture(scope="module")
def served(schedule):
    return schedule.model_dump()


def fragnet(days, extra_links=(), **over):
    op = {
        "op": "add_fragnet",
        "activities": [{"ref": "VO-1", "name": "Variation order works", "days": days}],
        "links": [{"pred": FIT_030, "succ": "VO-1"}, {"pred": "VO-1", "succ": CX_010}, *extra_links],
    }
    op.update(over)
    return op


def test_a_fragnet_inside_the_float_leaves_the_finish_and_uses_the_float(served):
    result = whatif.run(served, [fragnet(10)])
    assert result["finish_delta_hrs"] == 0
    row = next(c for c in result["changed"] if c["task_code"] == "FIT-030")
    assert row["tf_delta_hrs"] == -80.0       # 10 working days of the activity's 368 h of float
    [added] = result["added"]
    assert added["task_code"] == "VO-1" and added["tf"] is not None and added["tf"] > 0
    assert added["critical"] is False


def test_a_fragnet_longer_than_the_float_pushes_the_finish_and_is_critical(served):
    result = whatif.run(served, [fragnet(80)])
    assert result["finish_delta_days"] > 0
    [added] = result["added"]
    assert added["critical"] is True
    assert "VO-1" not in result["newly_critical"]       # newly critical lists file activities that changed
    assert any(c["task_code"] == "FIT-030" and c["newly_critical"] for c in result["changed"])


def test_the_result_says_what_the_proposed_activities_are_not(served):
    [entry] = whatif.run(served, [fragnet(10)])["applied"]
    assert entry["op"] == "add_fragnet" and entry["task_code"] == "VO-1"
    assert "default calendar" in entry["detail"] and "no constraint or progress" in entry["detail"]


def test_a_fragnet_does_not_change_the_file_it_was_run_on(served):
    before = copy.deepcopy(served["activities"])
    whatif.run(served, [fragnet(80)])
    assert served["activities"] == before


def test_a_proposed_activity_can_be_the_finish(served):
    """Nothing follows it and it ends last: it is the finish, and it is named like any other."""
    op = {"op": "add_fragnet", "activities": [{"ref": "LATE", "days": 400}],
          "links": [{"pred": MEP_060, "succ": "LATE"}]}
    result = whatif.run(served, [op])
    assert result["scenario"]["finish_activity"] == "LATE"
    assert "moves the finish only if it ends after everything else" in result["applied"][0]["detail"]


def test_a_proposed_activity_with_no_predecessor_starts_at_the_data_date_and_says_so(served):
    op = {"op": "add_fragnet", "activities": [{"ref": "FLOAT-1", "days": 5}],
          "links": [{"pred": "FLOAT-1", "succ": CX_010}]}
    detail = whatif.run(served, [op])["applied"][0]["detail"]
    assert "FLOAT-1 has no predecessor and starts at the data date" in detail


def test_a_zero_duration_is_a_milestone(served):
    op = fragnet(0)
    result = whatif.run(served, [op])
    assert result["added"][0]["es"] == result["added"][0]["ef"]


def test_two_fragnets_in_one_run_cannot_reuse_an_id(served):
    with pytest.raises(NotSupported, match="VO-1 is already used|ID VO-1"):
        whatif.run(served, [fragnet(5), fragnet(5)])


def test_an_id_that_an_activity_of_the_file_already_has_is_refused(served):
    op = fragnet(5, activities=[{"ref": "cx-010", "days": 5}],
                 links=[{"pred": FIT_030, "succ": "cx-010"}])
    with pytest.raises(NotSupported, match="already used"):
        whatif.run(served, [op])


@pytest.mark.parametrize("mutation, message", [
    ({"activities": []}, "at least one activity"),
    ({"links": []}, "at least one relationship"),
    ({"activities": [{"ref": "123", "days": 1}], "links": [{"pred": FIT_030, "succ": "123"}]}, "all digits"),
    ({"activities": [{"ref": "", "days": 1}]}, "needs an ID"),
    ({"activities": [{"ref": "VO-1", "days": -1}]}, "cannot be negative"),
    ({"activities": [{"ref": "VO-1", "days": "soon"}]}, "must be a number"),
    ({"activities": [{"ref": "VO-1", "days": float("inf")}]}, "finite"),
    ({"links": [{"pred": FIT_030, "succ": "VO-1", "type": "PR_XX"}]}, "unknown relationship type"),
    ({"links": [{"pred": FIT_030, "succ": 99999}]}, "not in this schedule"),
    ({"links": [{"pred": FIT_030, "succ": "NOPE"}]}, "neither an activity of this fragnet nor of the file"),
    ({"links": [{"pred": "VO-1", "succ": "VO-1"}]}, "itself"),
    ({"links": [{"pred": FIT_030, "succ": CX_010}]}, "both in the file"),
    ({"links": [{"pred": FIT_030, "succ": "VO-1"}, {"pred": FIT_030, "succ": "VO-1"}]}, "already links"),
])
def test_a_fragnet_that_cannot_be_applied_is_refused_by_name(served, mutation, message):
    with pytest.raises(NotSupported, match=message):
        whatif.run(served, [fragnet(5, **mutation)])


def test_a_fragnet_tied_to_nothing_is_refused(served):
    op = {"op": "add_fragnet", "activities": [{"ref": "A-1", "days": 3}, {"ref": "A-2", "days": 3}],
          "links": [{"pred": "A-1", "succ": "A-2"}]}
    with pytest.raises(NotSupported, match="no relationship ties the fragnet"):
        whatif.run(served, [op])


def test_a_loop_through_the_file_is_refused_not_scheduled(served):
    """CX-010 is already after FIT-030; a proposed activity that sends the file's own logic back is a loop."""
    op = {"op": "add_fragnet", "activities": [{"ref": "BACK", "days": 1}],
          "links": [{"pred": CX_010, "succ": "BACK"}, {"pred": "BACK", "succ": FIT_030}]}
    with pytest.raises(NotSupported, match="logic loop"):
        whatif.run(served, [op])


def test_a_fragnet_and_the_other_edits_run_together(served):
    ops = [fragnet(10), {"op": "set_duration", "task_id": MEP_060, "days": 5}]
    result = whatif.run(served, ops)
    assert [a["op"] for a in result["applied"]] == ["add_fragnet", "set_duration"]
    assert result["added"][0]["task_code"] == "VO-1"


def test_a_run_without_a_fragnet_adds_nothing(served):
    result = whatif.run(served, [{"op": "set_duration", "task_id": MEP_060, "days": 5}])
    assert result["added"] == []


def test_a_lag_is_measured_in_the_successors_days_as_add_link_does(served):
    """A 2-day lag into an activity whose calendar has 10-hour days is 20 hours, not the default calendar's 16."""
    from backend import fragnet, scenario

    s = copy.deepcopy(served)
    cx = next(a for a in s["activities"] if a["task_id"] == CX_010)
    cx["calendar_hrs_per_day"] = 10.0
    tasks, links, *_ = scenario.rebuild(s)
    op = {"op": "add_fragnet", "activities": [{"ref": "VO-1", "days": 1}],
          "links": [{"pred": FIT_030, "succ": "VO-1", "lag_days": 3}, {"pred": "VO-1", "succ": CX_010, "lag_days": 2}]}
    _, new_links, _, _ = fragnet.apply(s, tasks, links, op, "change 1", set())
    into_proposed, into_file = new_links[-2:]
    assert into_file.lag_hrs == 20.0                      # the file activity's 10-hour days
    assert into_proposed.lag_hrs == 3 * 8.0               # the proposed activity's default-calendar days


def test_ids_that_differ_only_by_case_are_the_same_id_inside_one_fragnet(served):
    op = fragnet(5, activities=[{"ref": "VO-1", "days": 1}, {"ref": "vo-1", "days": 1}])
    with pytest.raises(NotSupported, match="already used"):
        whatif.run(served, [op])
