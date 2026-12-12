"""Account sessions and user-owned research notes for the browser workspace."""

import asyncio
import hashlib
import hmac
import json
import re
import secrets
from collections import deque
from time import monotonic
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app.api.deps import COOKIE, current_workspace, get_current_user, session_digest
from app.db.session import get_pool


def browser_request(request: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    if request.headers.get("sec-fetch-site") in {"cross-site", "same-site"}:
        raise HTTPException(403, "Open this workspace directly.")
    if request.method != "GET" and request.headers.get("x-folio-client") != "web":
        raise HTTPException(403, "Missing workspace request header.")


router = APIRouter(prefix="/auth", dependencies=[Depends(browser_request)])
SESSION_SECONDS = 7 * 86400
# Bound memory used by concurrent password checks in a single worker.
slots = asyncio.Semaphore(2)
attempts: dict[str, deque] = {}


def throttle(key: str, limit: int):
    now = monotonic()
    if len(attempts) > 5000:
        for old in list(attempts):
            if attempts[old][-1] < now - 60:
                del attempts[old]
    times = attempts.setdefault(key, deque())
    while times and times[0] < now - 60:
        times.popleft()
    if len(times) >= limit:
        raise HTTPException(429, "Too many attempts. Try again in a minute.")
    times.append(now)


def derive(password: str, salt: str) -> str:
    result = hashlib.scrypt(
        password.encode(),
        salt=bytes.fromhex(salt),
        n=32768,
        r=8,
        p=3,
        dklen=32,
        maxmem=64 * 1024 * 1024,
    )
    return f"scrypt-v1:{salt}:{result.hex()}"


def public_user(user):
    return {"id": user["sub"], "username": user["username"]}


@router.get("/session")
async def session(request: Request):
    return public_user(await current_workspace(request))


async def authenticate(request: Request, response: Response, *, register: bool):
    throttle("client:" + (request.client.host if request.client else "unknown"), 40)
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(400, "Invalid sign-in details.")
    if not isinstance(body, dict):
        raise HTTPException(400, "Enter your username and password.")
    name, password = body.get("username"), body.get("password")
    if not isinstance(name, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{3,32}", name):
        raise HTTPException(400, "Use 3–32 letters, numbers, underscores or hyphens.")
    if not isinstance(password, str) or not 12 <= len(password) <= 128:
        raise HTTPException(400, "Use a password with 12–128 characters.")
    name = name.lower()
    throttle("account:" + name, 10)
    pool = await get_pool()
    row = None
    if not register:
        row = await pool.fetchrow(
            "SELECT id, password_hash FROM workspace_accounts WHERE username=$1", name
        )
    salt = row["password_hash"].split(":")[1] if row else secrets.token_hex(16)
    async with slots:
        encoded = await asyncio.to_thread(derive, password, salt)
    if not register and (
        not row or not hmac.compare_digest(row["password_hash"], encoded)
    ):
        raise HTTPException(401, "Incorrect username or password.")

    created = None
    token = secrets.token_urlsafe(32)
    async with pool.acquire() as conn, conn.transaction():
        if register:
            uid = await conn.fetchval(
                """
                INSERT INTO workspace_accounts(id, username, password_hash)
                VALUES ($1, $2, $3) ON CONFLICT (username) DO NOTHING RETURNING id
            """,
                uuid4(),
                name,
                encoded,
            )
            if not uid:
                raise HTTPException(
                    409, "Username unavailable. Choose another or sign in."
                )
            if body.get("kind") in ("organization", "team"):
                from app.api.routes.spaces import NewSpace, create_space

                name_input = body.get("spaceName")
                if (
                    not isinstance(name_input, str)
                    or not 1 <= len(name_input.strip()) <= 80
                ):
                    raise HTTPException(400, "Enter a workspace name.")
                created = await create_space(
                    conn, uid, NewSpace(kind=body["kind"], name=name_input.strip())
                )
        else:
            uid = row["id"]
        await conn.execute(
            """
            DELETE FROM workspace_sessions WHERE digest=$1 OR expires_at<=now()
        """,
            session_digest(request.cookies.get(COOKIE, "")),
        )
        await conn.execute(
            """
            INSERT INTO workspace_sessions(digest, account_id, expires_at)
            VALUES ($1, $2, now() + $3 * interval '1 second')
        """,
            session_digest(token),
            uid,
            SESSION_SECONDS,
        )

    secure = request.url.scheme == "https" or request.headers.get(
        "origin", ""
    ).startswith("https://")
    response.set_cookie(
        COOKIE,
        token,
        max_age=SESSION_SECONDS,
        secure=secure,
        httponly=True,
        samesite="lax",
        path="/",
    )
    return {"id": str(uid), "username": name, "created": created}


@router.post("/register")
async def register(request: Request, response: Response):
    return await authenticate(request, response, register=True)


@router.post("/login")
async def login(request: Request, response: Response):
    return await authenticate(request, response, register=False)


@router.post("/logout")
async def logout(request: Request, response: Response):
    token = request.cookies.get(COOKIE)
    if token:
        pool = await get_pool()
        await pool.execute(
            "DELETE FROM workspace_sessions WHERE digest=$1", session_digest(token)
        )
    response.delete_cookie(COOKIE, path="/")
    return {"id": "shared", "username": None}


class Note(BaseModel):
    chunk_id: str = Field(min_length=1, max_length=512)
    file: str = Field(max_length=512)
    page: int = Field(ge=1)
    excerpt: str = Field(max_length=32000)
    note: str = Field(max_length=2000)


class Brief(BaseModel):
    revision: int = Field(ge=0)
    title: str = Field(max_length=140)
    notes: list[Note] = Field(max_length=100)


async def private_user(user: Annotated[dict, Depends(get_current_user)]):
    if not user["username"]:
        raise HTTPException(401, "Sign in to save research.")
    return user


@router.get("/brief")
async def load_brief(user: Annotated[dict, Depends(private_user)]):
    pool = await get_pool()
    if user.get("space"):
        row = await pool.fetchrow(
            "SELECT brief::text, revision FROM folio_members WHERE account_id=$1 AND space_id=$2",
            UUID(user["sub"]),
            user["space"],
        )
    else:
        row = await pool.fetchrow(
            "SELECT brief::text, revision FROM workspace_accounts WHERE id=$1",
            UUID(user["sub"]),
        )
    if not row:
        raise HTTPException(403, "Workspace unavailable.")
    data = json.loads(row["brief"]) if row["brief"] else {"title": "", "notes": []}
    return {**data, "revision": row["revision"]}


@router.put("/brief")
async def save_brief(brief: Brief, user: Annotated[dict, Depends(private_user)]):
    pool = await get_pool()
    ids = [note.chunk_id for note in brief.notes]
    if ids:
        found = await pool.fetchval(
            """
            SELECT count(*) FROM chunks WHERE chunk_id = ANY($1::text[])
            AND access_group = ANY($2::text[])
        """,
            ids,
            user["groups"],
        )
        if found != len(ids):
            raise HTTPException(400, "Save only passages from your library.")
    params = (
        brief.model_dump_json(exclude={"revision"}),
        UUID(user["sub"]),
        brief.revision,
    )
    if user.get("space"):
        revision = await pool.fetchval(
            """
            UPDATE folio_members SET brief=$1::jsonb, revision=revision+1
            WHERE account_id=$2 AND revision=$3 AND space_id=$4 RETURNING revision
        """,
            *params,
            user["space"],
        )
    else:
        revision = await pool.fetchval(
            """
            UPDATE workspace_accounts SET brief=$1::jsonb, revision=revision+1
            WHERE id=$2 AND revision=$3 RETURNING revision
        """,
            *params,
        )
    if revision is None:
        raise HTTPException(
            409, "Brief updated elsewhere. Reload to see the latest version."
        )
    return {"revision": revision}
