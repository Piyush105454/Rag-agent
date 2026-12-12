"""Library-scoped membership, shared follow-ups, and read-only integration credentials."""

import json
import secrets
from datetime import date
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.deps import session_digest
from app.api.routes.auth import browser_request, private_user
from app.db.session import get_pool

router = APIRouter(prefix="/auth", dependencies=[Depends(browser_request)])


def library(user):
    return user.get("space") or UUID(user["sub"])


def owner(user):
    if user.get("role", "owner") != "owner":
        raise HTTPException(403, "Only the library owner can manage access.")


def edit(user):
    if user.get("role") == "viewer":
        raise HTTPException(403, "Editing requires an editor or owner role.")


class NewSpace(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    kind: Literal["organization", "team"]
    parent: UUID | None = None


async def create_space(conn, uid, body):
    if not body.name.strip():
        raise HTTPException(400, "Enter a name.")
    if body.parent:
        allowed = await conn.fetchval(
            """
            SELECT 1 FROM folio_spaces s JOIN folio_members m ON s.id=m.space_id
            WHERE s.id=$1 AND s.kind='organization' AND m.account_id=$2 AND m.role='owner'
        """,
            body.parent,
            uid,
        )
        if not allowed or body.kind != "team":
            raise HTTPException(
                403, "Only organization owners can create internal teams."
            )
    key = uuid4()
    await conn.execute(
        "INSERT INTO folio_spaces(id,name,kind,parent_id) VALUES($1,$2,$3,$4)",
        key,
        body.name.strip(),
        body.kind,
        body.parent,
    )
    await conn.execute(
        "INSERT INTO folio_members(space_id, account_id, role) VALUES($1,$2,'owner')",
        key,
        uid,
    )
    return {"id": key}


@router.get("/spaces")
async def spaces(user: Annotated[dict, Depends(private_user)]):
    pool = await get_pool()
    return [
        dict(row)
        for row in await pool.fetch(
            """
        SELECT s.id, s.name, s.kind, s.parent_id, m.role, p.name AS parent
        FROM folio_spaces s JOIN folio_members m ON m.space_id=s.id
        LEFT JOIN folio_spaces p ON p.id=s.parent_id
        WHERE m.account_id=$1 ORDER BY coalesce(p.name,s.name),s.parent_id NULLS FIRST,s.name
    """,
            UUID(user["sub"]),
        )
    ]


@router.post("/spaces")
async def new_space(body: NewSpace, user: Annotated[dict, Depends(private_user)]):
    pool = await get_pool()
    async with pool.acquire() as conn, conn.transaction():
        return await create_space(conn, UUID(user["sub"]), body)


@router.get("/members")
async def members(user: Annotated[dict, Depends(private_user)]):
    if not user.get("space"):
        return [{"username": user["username"], "role": "owner"}]
    pool = await get_pool()
    return [
        dict(r)
        for r in await pool.fetch(
            """
        SELECT a.username, m.role FROM workspace_accounts a JOIN folio_members m ON a.id=m.account_id
        WHERE m.space_id=$1 ORDER BY a.username
    """,
            user["space"],
        )
    ]


class ChangeMember(BaseModel):
    username: str
    role: Literal["editor", "viewer", "remove"]


@router.post("/members")
async def change_member(
    body: ChangeMember, user: Annotated[dict, Depends(private_user)]
):
    owner(user)
    if not user.get("space"):
        raise HTTPException(400, "Personal libraries cannot add members.")
    pool = await get_pool()
    async with pool.acquire() as conn, conn.transaction():
        uid = await conn.fetchval(
            "SELECT id FROM workspace_accounts WHERE username=$1",
            body.username.strip().lower(),
        )
        if not uid or str(uid) == user["sub"]:
            raise HTTPException(
                400, "Use the username of another registered Folio account."
            )
        sid = user["space"]
        parent = await conn.fetchval(
            "SELECT parent_id FROM folio_spaces WHERE id=$1", sid
        )
        if body.role == "remove":
            await conn.execute(
                """
                DELETE FROM folio_members WHERE account_id=$1 AND role!='owner'
                AND (space_id=$2 OR space_id IN (SELECT id FROM folio_spaces WHERE parent_id=$2))
            """,
                uid,
                sid,
            )
        else:
            if parent and not await conn.fetchval(
                "SELECT 1 FROM folio_members WHERE space_id=$1 AND account_id=$2 FOR SHARE",
                parent,
                uid,
            ):
                raise HTTPException(
                    400, "Add this person to the parent organization first."
                )
            await conn.execute(
                """
                INSERT INTO folio_members(space_id,account_id,role) VALUES($1,$2,$3)
                ON CONFLICT(space_id,account_id) DO UPDATE SET role=EXCLUDED.role WHERE folio_members.role!='owner'
            """,
                sid,
                uid,
                body.role,
            )
    return {"ok": True}


class Action(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    assignee: str
    due: date
    sources: list[str] = Field(min_length=1, max_length=2)


@router.get("/actions")
async def actions(user: Annotated[dict, Depends(private_user)]):
    pool = await get_pool()
    rows = await pool.fetch(
        """
        SELECT f.id, f.title, f.state, f.due, f.sources::text, a.username AS assignee,
        c.username AS creator FROM folio_actions f JOIN workspace_accounts a ON f.assignee=a.id
        JOIN workspace_accounts c ON f.creator=c.id WHERE library=$1 ORDER BY f.due,f.created DESC
    """,
        library(user),
    )
    return [{**dict(r), "sources": json.loads(r["sources"])} for r in rows]


@router.post("/actions")
async def add_action(body: Action, user: Annotated[dict, Depends(private_user)]):
    edit(user)
    pool = await get_pool()
    uid = UUID(user["sub"])
    if user.get("space"):
        assignee = await pool.fetchval(
            """
            SELECT account_id FROM folio_members m JOIN workspace_accounts a ON m.account_id=a.id
            WHERE m.space_id=$1 AND a.username=$2 AND m.role!='viewer'
        """,
            user["space"],
            body.assignee,
        )
    else:
        assignee = uid if user["username"] == body.assignee else None
    if not assignee or not body.title.strip():
        raise HTTPException(400, "Enter a title and assign an editor or owner.")
    rows = await pool.fetch(
        """
        SELECT chunk_id, file_name AS file, page_number+1 AS page FROM chunks
        WHERE chunk_id=ANY($1::text[]) AND access_group=ANY($2::text[])
        ORDER BY array_position($1::text[],chunk_id)
    """,
        body.sources,
        user["groups"],
    )
    if len(rows) != len(body.sources):
        raise HTTPException(400, "Select sources in this library.")
    key = uuid4()
    await pool.execute(
        """
        INSERT INTO folio_actions(id,library,title,assignee,creator,due,sources,state,created)
        VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,'Open',now())
    """,
        key,
        library(user),
        body.title.strip(),
        assignee,
        uid,
        body.due.isoformat(),
        json.dumps([dict(r) for r in rows]),
    )
    return {"id": key}


class Progress(BaseModel):
    id: UUID
    state: Literal["Open", "In progress", "Done"]


@router.post("/progress")
async def progress(body: Progress, user: Annotated[dict, Depends(private_user)]):
    edit(user)
    pool = await get_pool()
    updated = await pool.fetchval(
        """
        UPDATE folio_actions SET state=$1 WHERE library=$2 AND id=$3 RETURNING id
    """,
        body.state,
        library(user),
        body.id,
    )
    if not updated:
        raise HTTPException(404, "Follow-up unavailable.")
    return {"ok": True}


class KeyRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)


@router.get("/keys")
async def keys(user: Annotated[dict, Depends(private_user)]):
    owner(user)
    pool = await get_pool()
    return [
        dict(row)
        for row in await pool.fetch(
            """
        SELECT id,name,expires FROM folio_keys WHERE library=$1 AND expires>now() ORDER BY expires DESC
    """,
            library(user),
        )
    ]


@router.post("/keys")
async def issue(body: KeyRequest, user: Annotated[dict, Depends(private_user)]):
    owner(user)
    pool = await get_pool()
    token = "folio_" + secrets.token_urlsafe(32)
    await pool.execute(
        """
        INSERT INTO folio_keys(id,name,library,issuer,digest,expires)
        VALUES($1,$2,$3,$4,$5,now()+interval '30 days')
    """,
        uuid4(),
        body.name,
        library(user),
        UUID(user["sub"]),
        session_digest(token),
    )
    return {"token": token}


class Revoke(BaseModel):
    id: UUID


@router.post("/revoke")
async def revoke(body: Revoke, user: Annotated[dict, Depends(private_user)]):
    owner(user)
    pool = await get_pool()
    await pool.execute(
        "DELETE FROM folio_keys WHERE id=$1 AND library=$2", body.id, library(user)
    )
    return {"ok": True}


class Target(BaseModel):
    metric: str = Field(min_length=1, max_length=200)
    unit: str = Field(max_length=24)
    direction: Literal["below", "above"]
    value: float | None = Field(default=None, allow_inf_nan=False, ge=-1e15, le=1e15)


@router.get("/targets")
async def targets(user: Annotated[dict, Depends(private_user)]):
    pool = await get_pool()
    rows = await pool.fetch(
        "SELECT metric,unit,direction,value FROM folio_targets WHERE library=$1",
        library(user),
    )
    return [dict(r) for r in rows]


@router.post("/targets")
async def target(body: Target, user: Annotated[dict, Depends(private_user)]):
    edit(user)
    pool = await get_pool()
    args = (library(user), body.metric, body.unit)
    if body.value is None:
        await pool.execute(
            "DELETE FROM folio_targets WHERE library=$1 AND metric=$2 AND unit=$3",
            *args,
        )
    else:
        await pool.execute(
            """
            INSERT INTO folio_targets(library,metric,unit,direction,value) VALUES($1,$2,$3,$4,$5)
            ON CONFLICT(library,metric,unit) DO UPDATE SET value=EXCLUDED.value,direction=EXCLUDED.direction
        """,
            *args,
            body.direction,
            body.value,
        )
    return await targets(user)


class InviteRole(BaseModel):
    role: Literal["editor", "viewer"]


class InviteToken(BaseModel):
    token: str = Field(pattern=r"^join_[A-Za-z0-9_-]{43}$")


def managed_space(user):
    owner(user)
    if not user.get("space"):
        raise HTTPException(400, "Create a team or organization to invite people.")
    return user["space"]


@router.get("/invites")
async def pending(user: Annotated[dict, Depends(private_user)]):
    sid = managed_space(user)
    pool = await get_pool()
    return [
        dict(r)
        for r in await pool.fetch(
            "SELECT id,role,expires FROM folio_invites WHERE space_id=$1 AND expires>now() ORDER BY expires DESC",
            sid,
        )
    ]


@router.post("/invites")
async def invite(body: InviteRole, user: Annotated[dict, Depends(private_user)]):
    sid = managed_space(user)
    key = uuid4()
    token = "join_" + secrets.token_urlsafe(32)
    pool = await get_pool()
    async with pool.acquire() as conn, conn.transaction():
        await conn.fetchval("SELECT id FROM folio_spaces WHERE id=$1 FOR UPDATE", sid)
        await conn.execute(
            "DELETE FROM folio_invites WHERE space_id=$1 AND expires<=now()", sid
        )
        if (
            await conn.fetchval(
                "SELECT count(*) FROM folio_invites WHERE space_id=$1", sid
            )
            >= 50
        ):
            raise HTTPException(400, "Revoke a pending link before creating another.")
        expires = await conn.fetchval(
            """
            INSERT INTO folio_invites(id,space_id,issuer,digest,role,expires)
            VALUES($1,$2,$3,$4,$5,now()+interval '7 days') RETURNING expires
        """,
            key,
            sid,
            UUID(user["sub"]),
            session_digest(token),
            body.role,
        )
    return {"id": key, "token": token, "expires": expires, "role": body.role}


@router.post("/invites/revoke")
async def cancel_invite(body: Revoke, user: Annotated[dict, Depends(private_user)]):
    sid = managed_space(user)
    pool = await get_pool()
    await pool.execute(
        "DELETE FROM folio_invites WHERE id=$1 AND space_id=$2", body.id, sid
    )
    return {"ok": True}


async def resolve_invite(body, user, accept):
    uid = UUID(user["sub"])
    pool = await get_pool()
    async with pool.acquire() as conn, conn.transaction():
        link = await conn.fetchrow(
            """
            SELECT i.id,i.space_id,i.role,i.expires,s.name,s.parent_id,p.name AS parent
            FROM folio_invites i JOIN folio_spaces s ON i.space_id=s.id
            JOIN folio_members m ON m.space_id=s.id AND m.account_id=i.issuer AND m.role='owner'
            LEFT JOIN folio_spaces p ON p.id=s.parent_id
            WHERE i.digest=$1 AND i.expires>now() FOR UPDATE OF i
        """,
            session_digest(body.token),
        )
        if not link:
            raise HTTPException(
                404, "This invitation has expired, was revoked or was already used."
            )
        sid = link["space_id"]
        if await conn.fetchval(
            "SELECT 1 FROM folio_members WHERE account_id=$1 AND space_id=$2", uid, sid
        ):
            raise HTTPException(409, "You already belong to this workspace.")
        if link["parent_id"] and not await conn.fetchval(
            "SELECT 1 FROM folio_members WHERE account_id=$1 AND space_id=$2 FOR SHARE",
            uid,
            link["parent_id"],
        ):
            raise HTTPException(
                403,
                "Join the parent organization first. Ask its owner for a separate invitation.",
            )
        if accept:
            added = await conn.fetchval(
                """
                INSERT INTO folio_members(space_id,account_id,role) VALUES($1,$2,$3)
                ON CONFLICT DO NOTHING RETURNING 1
            """,
                sid,
                uid,
                link["role"],
            )
            if not added:
                raise HTTPException(409, "You already belong to this workspace.")
            await conn.execute("DELETE FROM folio_invites WHERE id=$1", link["id"])
        return {k: link[k] for k in ("space_id", "name", "parent", "role", "expires")}


@router.post("/invites/preview")
async def preview_invite(
    body: InviteToken, user: Annotated[dict, Depends(private_user)]
):
    return await resolve_invite(body, user, False)


@router.post("/invites/accept")
async def accept_invite(
    body: InviteToken, user: Annotated[dict, Depends(private_user)]
):
    return await resolve_invite(body, user, True)
