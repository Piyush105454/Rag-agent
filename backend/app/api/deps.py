"""Resolve the signed-in workspace from an opaque, revocable session cookie."""

from hashlib import sha256
from typing import Any
from uuid import UUID

from fastapi import HTTPException, Request

from app.db.session import get_pool

COOKIE = "folio_session"
GROUPS = ("general", "engineering", "sales", "product")
PRIVATE_PREFIX = "folio-private:"


def session_digest(token: str) -> str:
    return sha256(token.encode()).hexdigest()


async def current_workspace(request: Request) -> dict[str, Any]:
    token = request.cookies.get(COOKIE)
    if not token:
        return {"sub": "shared", "groups": list(GROUPS), "username": None}
    pool = await get_pool()
    account = await pool.fetchrow(
        """
        SELECT a.id, a.username FROM workspace_accounts a
        JOIN workspace_sessions s ON s.account_id = a.id
        WHERE s.digest = $1 AND s.expires_at > now()
    """,
        session_digest(token),
    )
    if not account:
        raise HTTPException(401, "Session expired. Sign in again.")
    key = str(account["id"])
    return {
        "sub": key,
        "username": account["username"],
        "groups": [f"{PRIVATE_PREFIX}{key}:{group}" for group in GROUPS],
    }


async def get_current_user(request: Request) -> dict[str, Any]:
    user = await current_workspace(request)
    # Detect expired cookies and account changes in other tabs before reading
    # or writing. The header never grants access on its own.
    expected = request.headers.get("x-folio-workspace", "shared")
    account, _, scope = expected.partition(":")
    if account != user["sub"]:
        raise HTTPException(409, "Workspace changed. Reload before continuing.")
    if scope:
        try:
            space_id = UUID(scope)
            account_id = UUID(account)
        except ValueError:
            raise HTTPException(403, "Invalid workspace.")
        pool = await get_pool()
        role = await pool.fetchval(
            "SELECT role FROM folio_members WHERE account_id=$1 AND space_id=$2",
            account_id,
            space_id,
        )
        if not role:
            raise HTTPException(403, "You no longer have access to this workspace.")
        user.update(space=space_id, role=role, groups=space_groups(space_id))
    return user


def space_groups(space_id):
    return [f"{PRIVATE_PREFIX}space:{space_id}:{group}" for group in GROUPS]
