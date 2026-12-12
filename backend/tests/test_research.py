"""PostgreSQL integration tests. Each connection shadows chunks with a temp table."""
import os
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import asyncpg
from fastapi import HTTPException

from app.api.routes.documents import read_passage
from app.config import settings
from app.local_search import search


@unittest.skipUnless(os.environ.get("FOLIO_TEST_DB") == "1", "Set FOLIO_TEST_DB=1 to use PostgreSQL")
class ResearchTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        conn = await asyncpg.connect(settings.database_url.replace("+asyncpg", ""))
        self.addAsyncCleanup(conn.close)
        await conn.execute("""
            CREATE TEMP TABLE chunks (
                id serial PRIMARY KEY, document_id uuid, chunk_id text UNIQUE,
                access_group text, file_name text, page_number int,
                metadata jsonb DEFAULT '{}', text text
            )
        """)
        self.a, self.b, self.private = uuid4(), uuid4(), uuid4()
        await conn.executemany("""
            INSERT INTO pg_temp.chunks
                (document_id, chunk_id, access_group, file_name, page_number, text)
            VALUES ($1, $2, $3, $4, $5, $6)
        """, [
            (self.a, "first", "general", "first.pdf", 0, "Glacier measurements"),
            (self.a, "second", "general", "first.pdf", 0, "Glacier retreat survey"),
            (self.a, "third", "general", "first.pdf", 1, "Glacier retreat measurements"),
            (self.b, "other", "general", "other.pdf", 3, "Glacier measurements"),
            (self.private, "secret", "finance", "secret.pdf", 0, "Glacier retreat"),
        ])
        for path in ["app.local_search", "app.vector_store.pgvector_store"]:
            factory = AsyncMock(return_value=SimpleNamespace(pool=conn))
            self.enterContext(patch(path + ".get_vector_store", factory))

    async def test_diverse_documents_and_best_match_per_page(self):
        result = await search("glacier retreat", ["general"], research=True)
        self.assertTrue(result["answer"].startswith("Evidence from 2 documents"))
        self.assertEqual([s["chunk_id"] for s in result["sources"]], ["second", "other", "third"])
        self.assertEqual([s["full_match"] for s in result["sources"]], [True, False, True])

    async def test_scope_and_no_hits(self):
        result = await search("glacier", ["general"], document_id=self.b)
        self.assertEqual([s["chunk_id"] for s in result["sources"]], ["other"])
        for query in ["the and a", "absent", "?!"]:
            self.assertEqual((await search(query, ["general"]))["sources"], [])
        self.assertEqual((await search("glacier", ["general"], self.private))["sources"], [])

    async def test_passage_and_citation_resolve_to_same_text(self):
        user = {"groups": ["general"]}
        item = await read_passage(self.a, None, 3, user)
        self.assertEqual(item, await read_passage(None, "third", 1, user))
        self.assertEqual((item["position"], item["total"], item["page"]), (3, 3, 2))
        for doc, chunk in [(self.private, None), (None, "secret"), (None, "missing")]:
            with self.assertRaises(HTTPException) as error:
                await read_passage(doc, chunk, 1, user)
            self.assertEqual(error.exception.status_code, 404)
