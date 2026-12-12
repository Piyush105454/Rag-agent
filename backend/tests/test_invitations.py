"""Exercise invitation lifecycle inside temporary tables."""

import os
import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import asyncpg
from fastapi import HTTPException

from app.api.routes.spaces import (
    InviteRole,
    InviteToken,
    Revoke,
    accept_invite,
    cancel_invite,
    invite,
    pending,
    preview_invite,
)
from app.config import settings


@unittest.skipUnless(
    os.environ.get("FOLIO_TEST_DB") == "1", "Set FOLIO_TEST_DB=1 to use PostgreSQL"
)
class Invitations(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.pool = await asyncpg.create_pool(
            settings.database_url.replace("+asyncpg", ""), min_size=1, max_size=1
        )
        self.addAsyncCleanup(self.pool.close)
        self.enterContext(
            patch("app.api.routes.spaces.get_pool", AsyncMock(return_value=self.pool))
        )
        await self.pool.execute("""
            CREATE TEMP TABLE folio_spaces(id uuid PRIMARY KEY,name text,parent_id uuid);
            CREATE TEMP TABLE folio_members(space_id uuid,account_id uuid,role text, PRIMARY KEY(space_id,account_id));
            CREATE TEMP TABLE folio_invites(id uuid PRIMARY KEY, space_id uuid,issuer uuid,role text,digest text,expires timestamptz);
        """)
        self.uid, self.org, self.team = uuid4(), uuid4(), uuid4()
        self.owner = {"sub": str(self.uid), "space": self.org, "role": "owner"}
        self.recipient = {"sub": str(uuid4())}
        await self.pool.execute(
            "INSERT INTO folio_spaces VALUES ($1,'Main',null),($2,'Engineering',$1)",
            self.org,
            self.team,
        )
        await self.pool.execute(
            "INSERT INTO folio_members VALUES ($1,$2,'owner'),($3,$2,'owner')",
            self.org,
            self.uid,
            self.team,
        )

    async def test_invite_membership_boundaries(self):
        org = await invite(InviteRole(role="viewer"), self.owner)
        team = await invite(
            InviteRole(role="editor"), dict(self.owner, space=self.team)
        )
        self.assertNotIn("token", (await pending(self.owner))[0])
        self.assertNotEqual(
            await self.pool.fetchval(
                "SELECT digest FROM folio_invites WHERE id=$1", org["id"]
            ),
            org["token"],
        )
        body = InviteToken(token=org["token"])
        sub = InviteToken(token=team["token"])
        with self.assertRaises(HTTPException) as error:
            await accept_invite(sub, self.recipient)
        self.assertEqual(error.exception.status_code, 403)
        self.assertEqual((await preview_invite(body, self.recipient))["name"], "Main")
        self.assertEqual((await accept_invite(body, self.recipient))["role"], "viewer")
        self.assertEqual((await accept_invite(sub, self.recipient))["role"], "editor")
        with self.assertRaises(HTTPException) as error:
            await accept_invite(body, {"sub": str(uuid4())})
        self.assertEqual(error.exception.status_code, 404)
        with self.assertRaises(HTTPException):
            await invite(InviteRole(role="editor"), dict(self.owner, role="viewer"))
        second = await invite(InviteRole(role="editor"), self.owner)
        with self.assertRaises(HTTPException) as error:
            await accept_invite(InviteToken(token=second["token"]), self.recipient)
        self.assertEqual(error.exception.status_code, 409)

    async def test_revoke_expiry_and_other_workspace(self):
        link = await invite(InviteRole(role="viewer"), self.owner)
        body = InviteToken(token=link["token"])
        await cancel_invite(Revoke(id=link["id"]), dict(self.owner, space=self.team))
        self.assertEqual(len(await pending(self.owner)), 1)
        await cancel_invite(Revoke(id=link["id"]), self.owner)
        with self.assertRaises(HTTPException):
            await accept_invite(body, self.recipient)
        link = await invite(InviteRole(role="editor"), self.owner)
        await self.pool.execute(
            "UPDATE pg_temp.folio_invites SET expires=now()-interval '1 hour'"
        )
        with self.assertRaises(HTTPException):
            await accept_invite(InviteToken(token=link["token"]), self.recipient)
