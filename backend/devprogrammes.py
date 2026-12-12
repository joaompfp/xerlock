"""A developer-only door to two test programmes on the machine the server runs on.

Someone testing can load a current programme and its baseline with one click instead of two file
dialogs. It is inert unless the environment variable XERLOCK_DEV_PROGRAMMES names a local JSON file,
outside the repository, of the form {"current": "/path/a.xer", "baseline": "/path/b.xer", "key": "..."}:
the public site and the Docker image have none, so on them the endpoints report "not available" and
serve nothing.

Where it is on, it answers only a request that carries the key (header X-Dev-Key). The code is open
and the page is public, so finding the URL must not be enough: without the key the answer is the same
"not available" as when it is off, with no hint that it exists. It can serve only those two files (the
URL names a role, never a path), and what it serves is never cached by the browser.
"""

import hmac
import json
import os
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Header, HTTPException, Response

from backend.schedule import EXTENSIONS

ENV = "XERLOCK_DEV_PROGRAMMES"
ROLES = ("current", "baseline")

router = APIRouter(prefix="/api/dev")
NO_STORE = {"Cache-Control": "no-store"}


def configured() -> Optional[tuple]:
    """({role: Path}, key) when the config names both files and a key and they check out, else None."""
    named = os.environ.get(ENV)
    if not named:
        return None
    try:
        cfg = json.loads(Path(named).expanduser().read_text(encoding="utf-8"))
        files = {role: Path(cfg[role]).expanduser() for role in ROLES}
        key = cfg["key"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if not isinstance(key, str) or not key:
        return None   # a door with no lock is not opened
    if not all(p.is_file() and p.suffix.lower() in EXTENSIONS for p in files.values()):
        return None
    return files, key


def granted(presented: Optional[str]) -> Optional[dict]:
    """{role: Path} when this request carries the key, else None (the same answer as when it is off)."""
    found = configured()
    if found is None or not presented:
        return None
    files, key = found
    # Constant time, on bytes: a header may hold any text.
    return files if hmac.compare_digest(presented.encode("utf-8"), key.encode("utf-8")) else None


@router.get("/programmes")
def programmes(response: Response, x_dev_key: Optional[str] = Header(None)):
    response.headers.update(NO_STORE)
    files = granted(x_dev_key)
    if files is None:
        return {"available": False}
    return {"available": True, "files": {role: {"name": p.name} for role, p in files.items()}}


@router.get("/programmes/{role}")
def programme(role: str, x_dev_key: Optional[str] = Header(None)):
    files = granted(x_dev_key)
    if files is None or role not in ROLES:
        raise HTTPException(404)
    return Response(content=files[role].read_bytes(), media_type="application/octet-stream", headers=NO_STORE)
