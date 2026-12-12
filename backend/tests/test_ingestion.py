import io
import unittest
from unittest.mock import AsyncMock, Mock, patch

import numpy as np
from fastapi import HTTPException, UploadFile

from app.api.routes.documents import upload_document
from app.embeddings.cache import clear_cache
from app.ingestion.pipeline import ingestion_pipeline
from app.ingestion.parsers.pdf_parser import _parse_pdf


class IngestionTests(unittest.IsolatedAsyncioTestCase):
    async def test_upload_identity(self):
        async def identity(data, group):
            with patch.object(ingestion_pipeline, "ingest_file", AsyncMock(return_value={})) as ingest:
                await upload_document(UploadFile(io.BytesIO(data), filename="notes.txt"),
                                      group, {"groups": [group]})
                return ingest.call_args.kwargs["file_id"]

        original = await identity(b"abc", "general")
        self.assertEqual(original, await identity(b"abc", "general"))
        self.assertNotEqual(original, await identity(b"def", "general"))
        self.assertNotEqual(original, await identity(b"abc", "sales"))

    async def test_group_check(self):
        with self.assertRaises(HTTPException) as error:
            await upload_document(UploadFile(io.BytesIO(b"x"), filename="a.pdf"),
                                  "sales", {"groups": ["general"]})
        self.assertEqual(error.exception.status_code, 403)

    async def test_repeated_chunks_encoded_once_in_original_order(self):
        clear_cache()
        self.addCleanup(clear_cache)
        with patch("app.ingestion.pipeline.get_encoder") as factory:
            encode = factory.return_value.encode_batch
            encode.return_value = np.array([[1, 2], [3, 4]])
            result = await ingestion_pipeline._embed_batch_cached(["a", "b", "a"])
            np.testing.assert_array_equal(result, [[1, 2], [3, 4], [1, 2]])
            await ingestion_pipeline._embed_batch_cached(["b", "a"])
            encode.assert_called_once_with(["a", "b"])

    def test_text_pdf_and_scan_fallback(self):
        page = Mock()
        with patch("pypdf.PdfReader") as reader, patch(
            "app.ingestion.parsers.pdf_parser._parse_with_unstructured"
        ) as fallback:
            reader.return_value.pages = [page]
            page.extract_text.return_value = "hello"
            self.assertEqual(_parse_pdf("a.pdf")[0].text, "hello")
            fallback.assert_not_called()
            page.extract_text.return_value = ""
            _parse_pdf("a.pdf")
            fallback.assert_called_once_with("a.pdf")
