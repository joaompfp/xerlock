"""The reader and the engine on a programme thousands of activities long.

The sample has 24 activities; a real submission has thousands. A quadratic step hides at
24 and shows at 4,000 (an early reader was O(activities x relationships): 96 million
comparisons on a 4,217-activity export). The budgets are loose on purpose, several times
what a laptop takes, so they fail on an order-of-magnitude regression and not on a slow
CI runner. The network is built by tests/synthetic.py.
"""

import time

import pytest

from backend import qsra, whatif
from backend.main import parse_xer
from tests.synthetic import consistent_xer

N = 6000


@pytest.fixture(scope="module")
def large(tmp_path_factory):
    path = tmp_path_factory.mktemp("scale") / "large.xer"
    path.write_text(consistent_xer(N), encoding="utf-8")
    t0 = time.perf_counter()
    schedule = parse_xer(str(path))
    return schedule, time.perf_counter() - t0


def test_a_large_file_reads_and_analyses_in_seconds(large):
    schedule, seconds = large
    assert len(schedule.activities) == N
    assert seconds < 30, f"{N} activities took {seconds:.1f}s to read and analyse"


def test_the_recalculation_runs_at_scale(large):
    schedule, _ = large
    r = schedule.project.recalculation
    assert r["supported"] is True
    assert r["compared"] > N * 0.9   # nearly every activity is compared against its stored dates
    assert r["differing"] == 0       # and the engine reproduces them all, as it does on the sample


def test_a_longest_path_is_found_through_the_whole_network(large):
    schedule, _ = large
    path = [a for a in schedule.activities if a["is_longest_path"]]
    # The network is built in ~150 layers; the longest path crosses every one of them.
    assert len(path) >= 100


def test_a_risk_simulation_completes_at_scale(large):
    schedule, _ = large
    t0 = time.perf_counter()
    qsra.run(schedule.model_dump(), {"iterations": 50, "seed": 1})
    assert time.perf_counter() - t0 < 90


def test_a_what_if_completes_at_scale(large):
    schedule, _ = large
    served = schedule.model_dump()
    target = next(a for a in served["activities"] if a["is_longest_path"])
    t0 = time.perf_counter()
    r = whatif.run(served, [{"op": "set_duration", "task_id": target["task_id"], "days": 1}])
    assert r is not None
    assert time.perf_counter() - t0 < 60
