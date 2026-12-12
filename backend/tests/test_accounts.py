"""Exercise account boundaries inside isolated, temporary PostgreSQL tables."""
import os
import secrets
import unittest
from unittest.mock import AsyncMock, patch

import asyncpg
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.routes.auth import router
from app.config import settings


@unittest.skipUnless(os.environ.get("FOLIO_TEST_DB") == "1", "Set FOLIO_TEST_DB=1 to use PostgreSQL")
class AccountTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.pool = await asyncpg.create_pool(
            settings.database_url.replace("+asyncpg", ""), min_size=1, max_size=1
        )
        self.addAsyncCleanup(self.pool.close)
        await self.pool.execute("""
            CREATE TEMP TABLE workspace_accounts (
                id uuid PRIMARY KEY, username text UNIQUE, password_hash text,
                brief jsonb, revision integer DEFAULT 0
            );
            CREATE TEMP TABLE workspace_sessions (
                digest text PRIMARY KEY, account_id uuid, expires_at timestamptz
            );
            CREATE TEMP TABLE chunks(chunk_id text, access_group text);
        """)
        for module in ("app.api.deps", "app.api.routes.auth"):
            self.enterContext(patch(module + ".get_pool", AsyncMock(return_value=self.pool)))
        self.enterContext(patch("app.api.routes.auth.attempts", {}))
        app = FastAPI()
        app.include_router(router)
        self.client = AsyncClient(transport=ASGITransport(app=app), base_url="https://test",
                                  headers={"X-Folio-Client": "web"})
        self.addAsyncCleanup(self.client.aclose)
        self.credentials = {"username": "Researcher", "password": secrets.token_urlsafe(22)}

    async def create(self):
        response = await self.client.post("/auth/register", json=self.credentials)
        self.assertEqual(response.status_code, 200)
        self.assertIn("HttpOnly", response.headers["set-cookie"])
        self.assertIn("Secure", response.headers["set-cookie"])
        self.client.headers["X-Folio-Workspace"] = response.json()["id"]
        return response.json()["id"]

    async def test_session_revocation_and_password_checks(self):
        self.assertEqual((await self.client.get("/auth/brief")).status_code, 401)
        await self.create()
        token = self.client.cookies["folio_session"]
        self.assertNotEqual(token, await self.pool.fetchval("SELECT digest FROM workspace_sessions"))
        self.assertEqual((await self.client.post("/auth/register", json=self.credentials)).status_code, 409)
        await self.client.post("/auth/logout")
        self.assertEqual((await self.client.get("/auth/brief")).status_code, 409)
        self.client.cookies.set("folio_session", token)
        self.assertEqual((await self.client.get("/auth/session")).status_code, 401)
        self.client.cookies.clear()
        wrong = {**self.credentials, "password": secrets.token_urlsafe(22)}
        self.assertEqual((await self.client.post("/auth/login", json=wrong)).status_code, 401)
        self.assertEqual((await self.client.post("/auth/login", json=self.credentials)).status_code, 200)
        self.assertEqual((await self.client.get("/auth/brief")).status_code, 200)

    async def test_brief_ownership_and_concurrent_edits(self):
        first = await self.create()
        await self.pool.execute("INSERT INTO pg_temp.chunks VALUES ('a',$1)", f"folio-private:{first}:general")
        note = {"file": "sample.pdf", "page": 1, "chunk_id": "a", "excerpt": "A", "note": "A note"}
        data = {"title": "Brief", "notes": [note], "revision": 0}
        self.assertEqual((await self.client.put("/auth/brief", json=data)).status_code, 200)
        self.assertEqual((await self.client.put("/auth/brief", json=data)).status_code, 409)
        self.credentials["username"] = "Reviewer"
        second = await self.create()
        self.assertNotEqual(first, second)
        self.assertEqual((await self.client.get("/auth/brief")).json()["notes"], [])
        self.assertEqual((await self.client.put("/auth/brief", json=data)).status_code, 400)
        self.client.headers["X-Folio-Workspace"] = first
        self.assertEqual((await self.client.get("/auth/brief")).status_code, 409)

    async def test_reject_cross_site_account_changes(self):
        response = await self.client.post("/auth/register", json=self.credentials,
                                          headers={"Sec-Fetch-Site": "cross-site"})
        self.assertEqual(response.status_code, 403)
        self.assertEqual(await self.pool.fetchval("SELECT count(*) FROM workspace_accounts"), 0)
