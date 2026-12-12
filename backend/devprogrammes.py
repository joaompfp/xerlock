"""A developer-only door to two test programmes on the machine the server runs on.

Someone testing locally can load a current programme and its baseline with one click instead of two
file dialogs. It is inert unless the environment variable XERLOCK_DEV_PROGRAMMES names a local JSON
file, outside the repository, of the form {"current": "/path/a.xer", "baseline": "/path/b.xer"}:
the public site and the Docker image have none, so on them the endpoints report "not available" and
serve nothing. It can serve only those two files (the URL names a role, never a path), and what it
serves is never cached by the browser.
"""

import json
import os
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, HTTPException, Response

from backend.schedule import EXTENSIONS

ENV = "XERLOCK_DEV_PROGRAMMES"
ROLES = ("current", "baseline")

router = APIRouter(prefix="/api/dev")
NO_STORE = {"Cache-Control": "no-store"}


def configured() -> Optional[dict]:
    """{role: Path} for both roles, or None when it is not configured or the config does not check out."""
    named = os.environ.get(ENV)
    if not named:
        return None
    try:
        cfg = json.loads(Path(named).expanduser().read_text(encoding="utf-8"))
        files = {role: Path(cfg[role]).expanduser() for role in ROLES}
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if not all(p.is_file() and p.suffix.lower() in EXTENSIONS for p in files.values()):
        return None
    return files


@router.get("/programmes")
def programmes(response: Response):
    response.headers.update(NO_STORE)
    files = configured()
    if files is None:
        return {"available": False}
    return {"available": True, "files": {role: {"name": p.name} for role, p in files.items()}}


@router.get("/programmes/{role}")
def programme(role: str):
    files = configured()
    if files is None or role not in ROLES:
        raise HTTPException(404)
    path = files[role]
    return Response(content=path.read_bytes(), media_type="application/octet-stream", headers=NO_STORE)
