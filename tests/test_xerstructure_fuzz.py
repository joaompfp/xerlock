"""Random batches of working-copy edits: every batch is either refused by name or yields a file that is still whole.

The structural edits interact (an edit sees what an earlier one removed, added or rewrote), and each interaction is a
place to be wrong that a hand-written case only finds when someone thinks of it. So: many seeded batches over a file
with logic, memos and codes, and four properties that must hold for all of them. The writer's own consistency check
(`Internal check failed`) is itself a failure here: it means an edit sequence the writer accepted but could not account for.

What this cannot see is a file that is whole but wrong (a relationship to the wrong activity): those need a case written
for them, in test_xerstructure.py.
"""

import random

import pytest

from backend.xerdoc import XerDoc
from backend.xerwrite import EditRefused
from tests.test_xerwrite import link_row, memo_row, run, task_row, xer_text


def base():
    tasks = [task_row(i, f"A{i}00", f"T{i}", remain="40") for i in range(1, 8)]
    links = [link_row(1, 2, n=1), link_row(2, 3, n=2), link_row(3, 4, n=3), link_row(2, 5, n=4),
             link_row(5, 6, n=5), link_row(4, 7, n=6), link_row(6, 7, n=7)]
    return xer_text(tasks=tasks, links=links, memos=[memo_row(1, 3), memo_row(2, 5)], extra_links=True)


def random_batch(rng: random.Random) -> list:
    edits, inserted = [], 0
    for _ in range(rng.randint(2, 8)):
        # Ids of inserted activities are 8, 9, ...; only name one once something has been inserted.
        ids = list(range(1, 8)) + list(range(8, 8 + inserted))
        op = rng.choice(["set_name", "set_duration", "add_link", "remove_link", "insert_activity", "insert_activity",
                         "delete_activity", "dissolve_activity", "delete_activity", "dissolve_activity"])
        if op == "insert_activity":
            inserted += 1
            edits.append({"op": op, "code": f"N{rng.randint(1, 3)}", "name": f"new {inserted}", "days": rng.randint(0, 5)})
        elif op in ("add_link", "remove_link"):
            a, b = rng.sample(ids, 2)
            # An inserted activity may be named by its code, or by the id it took (the page uses codes).
            edit: dict = {"op": op}
            for key, x in (("pred", a), ("succ", b)):
                if x > 7 and rng.random() < 0.7:
                    edit[f"{key}_code"] = f"N{rng.randint(1, 3)}"
                else:
                    edit[key] = x
            edits.append(edit)
        elif op == "set_name":
            edits.append({"op": op, "task_id": rng.choice(ids), "name": f"renamed {rng.randint(1, 99)}"})
        elif op == "set_duration":
            edits.append({"op": op, "task_id": rng.choice(ids), "days": rng.randint(1, 9)})
        elif op == "delete_activity":
            edits.append({"op": op, "task_id": rng.choice(ids), "drop_links": rng.random() < 0.8})
        else:
            edits.append({"op": op, "task_id": rng.choice(ids)})
    return edits


def assert_whole(derived: bytes):
    d = XerDoc(derived)
    tasks = [d.integer_field("TASK", "task_id", r) for r in d.table("TASK")["row_list"]]
    assert len(tasks) == len(set(tasks)), "two activities share an id"
    codes = [d.value(r, d.field_index("TASK", "task_code")) for r in d.table("TASK")["row_list"]]
    assert len(codes) == len(set(codes)), "two activities share a code"
    ids = set(tasks)
    for r in d.table("TASKPRED")["row_list"]:
        assert d.integer_field("TASKPRED", "task_id", r) in ids and d.integer_field("TASKPRED", "pred_task_id", r) in ids, \
            "a relationship points at an activity that is not in the file"
    for table in ("TASKMEMO", "TASKACTV"):
        if d.has(table):
            for r in d.table(table)["row_list"]:
                assert d.integer_field(table, "task_id", r) in ids, f"{table} row of an activity that is not in the file"


@pytest.mark.parametrize("seed", range(1500))
def test_a_random_batch_is_refused_by_name_or_leaves_a_whole_file(seed):
    rng = random.Random(seed)
    raw, edits = base(), random_batch(rng)
    try:
        payload, derived = run(raw, edits)
    except EditRefused as e:
        assert "Internal check failed" not in str(e), f"the writer accepted a sequence it could not account for: {edits}"
        return
    assert_whole(derived)
    assert payload["summary"]["edits"] == len(edits)
