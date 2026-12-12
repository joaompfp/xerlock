"""The developer-only door to two test programmes on this machine's disk.

It exists so someone testing locally can load a current programme and its baseline with one click,
without a file dialog. Three things must hold, and each has a test: it is off unless a local config
names the files (so the public site and the Docker image, which have none, are inert); it can serve
only those two files, never a path a caller chooses; and it never lets a browser cache them.
"""

import json
import shutil

import pytest
from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)
ENV = "XERLOCK_DEV_PROGRAMMES"


@pytest.fixture
def two_files(tmp_path, sample_path):
    """A current and a baseline programme (copies of the sample, with different bytes), and a config naming them."""
    now, before = tmp_path / "Now v3.xer", tmp_path / "Before v1.xer"
    shutil.copy(sample_path, now)
    shutil.copy(sample_path, before)
    before.write_bytes(before.read_bytes() + b"\n")   # distinguishable from the current one
    cfg = tmp_path / "dev.json"
    cfg.write_text(json.dumps({"current": str(now), "baseline": str(before)}))
    return cfg, now, before


def test_it_is_off_when_nothing_is_configured(monkeypatch):
    monkeypatch.delenv(ENV, raising=False)
    assert client.get("/api/dev/programmes").json() == {"available": False}
    assert client.get("/api/dev/programmes/current").status_code == 404
    assert client.get("/api/dev/programmes/baseline").status_code == 404


def test_it_lists_the_two_files_by_name_only(monkeypatch, two_files):
    cfg, now, before = two_files
    monkeypatch.setenv(ENV, str(cfg))
    info = client.get("/api/dev/programmes").json()
    assert info == {"available": True, "files": {"current": {"name": "Now v3.xer"}, "baseline": {"name": "Before v1.xer"}}}
    assert str(now.parent) not in json.dumps(info)   # never a path


def test_it_serves_each_file_as_it_is_on_disk(monkeypatch, two_files):
    cfg, now, before = two_files
    monkeypatch.setenv(ENV, str(cfg))
    assert client.get("/api/dev/programmes/current").content == now.read_bytes()
    assert client.get("/api/dev/programmes/baseline").content == before.read_bytes()


def test_a_browser_may_not_keep_a_copy(monkeypatch, two_files):
    cfg, *_ = two_files
    monkeypatch.setenv(ENV, str(cfg))
    for url in ("/api/dev/programmes", "/api/dev/programmes/current"):
        assert "no-store" in client.get(url).headers["cache-control"]


@pytest.mark.parametrize("role", ["other", "..", "%2e%2e%2f%2e%2e%2fetc%2fpasswd", "current.xer", "CURRENT"])
def test_it_serves_only_the_two_named_roles(monkeypatch, two_files, role):
    cfg, *_ = two_files
    monkeypatch.setenv(ENV, str(cfg))
    assert client.get(f"/api/dev/programmes/{role}").status_code == 404


def test_a_config_that_does_not_check_out_leaves_it_off(monkeypatch, tmp_path, two_files):
    cfg, now, before = two_files
    monkeypatch.setenv(ENV, str(tmp_path / "missing.json"))
    assert client.get("/api/dev/programmes").json() == {"available": False}              # no such config
    bad = tmp_path / "bad.json"; bad.write_text("{ not json")
    monkeypatch.setenv(ENV, str(bad))
    assert client.get("/api/dev/programmes").json() == {"available": False}              # not JSON
    half = tmp_path / "half.json"; half.write_text(json.dumps({"current": str(now)}))
    monkeypatch.setenv(ENV, str(half))
    assert client.get("/api/dev/programmes").json() == {"available": False}              # no baseline named
    gone = tmp_path / "gone.json"; gone.write_text(json.dumps({"current": str(now), "baseline": str(tmp_path / "nope.xer")}))
    monkeypatch.setenv(ENV, str(gone))
    assert client.get("/api/dev/programmes").json() == {"available": False}              # a file is missing
    odd = tmp_path / "notes.txt"; odd.write_text("x")
    wrong = tmp_path / "wrong.json"; wrong.write_text(json.dumps({"current": str(now), "baseline": str(odd)}))
    monkeypatch.setenv(ENV, str(wrong))
    assert client.get("/api/dev/programmes").json() == {"available": False}              # not a schedule file
    assert client.get("/api/dev/programmes/current").status_code == 404                   # and nothing is served
