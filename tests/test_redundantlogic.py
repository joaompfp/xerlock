"""Redundant logic on the served sample: shape, and that every reported link really is implied."""

import pytest

from backend import redundantlogic, scenario


@pytest.fixture(scope="module")
def served(schedule):
    return schedule.model_dump()


def test_the_report_names_each_link_and_the_chain_that_forces_it(served):
    r = redundantlogic.run(served)
    assert r["schema"] == "xerlock.redundantlogic/1" and r["links_checked"] > 0
    for l in r["links"]:
        assert l["via"][0]["task_id"] == l["pred"]["task_id"] and l["via"][-1]["task_id"] == l["succ"]["task_id"]
        assert len(l["via"]) >= 3


def test_a_planted_shortcut_is_found(served):
    import copy
    s = copy.deepcopy(served)
    a = next(x for x in s["activities"] if x["successors"])
    first = a["successors"][0]["task_id"]
    nxt = next((x for x in s["activities"] if x["task_id"] == first and x["successors"]), None)
    if nxt is None:
        pytest.skip("the sample has no two-link chain from this activity")
    target = nxt["successors"][0]
    link = {"task_id": target["task_id"], "task_code": target.get("task_code", ""), "task_name": target.get("task_name", ""),
            "rel_type": "PR_FS", "lag_hrs": 0, "driving": False, "free_float_hrs": 0}
    a["successors"].append(link)
    tgt = next(x for x in s["activities"] if x["task_id"] == target["task_id"])
    tgt["predecessors"].append({**link, "task_id": a["task_id"]})
    found = redundantlogic.run(s)["links"]
    assert any(l["pred"]["task_id"] == a["task_id"] and l["succ"]["task_id"] == target["task_id"] for l in found)


def test_it_is_reachable_through_the_one_dispatch(served):
    assert scenario.analyse("redundantlogic", served, {})["schema"] == "xerlock.redundantlogic/1"
