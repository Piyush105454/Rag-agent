"""
documents.py -- Document management and upload endpoints.

Allows listing accessible documents and uploading new PDFs, PPTXs, TXTs, or MD files
directly from the frontend interface.
"""

from __future__ import annotations

from uuid import UUID
import hashlib
import os
import tempfile
import asyncio
from typing import Any, List

from fastapi import Query, APIRouter, Depends, HTTPException, UploadFile, File, Form, status

from app.api.deps import GROUPS, get_current_user  # type: ignore[import]
from app.ingestion.parsers.business import EXTENSIONS
from app.ingestion.pipeline import ingestion_pipeline  # type: ignore[import]

router = APIRouter(tags=["documents"])


@router.post("/documents/upload", summary="Upload and index a document directly from the frontend")
async def upload_document(
    file: UploadFile = File(...),
    access_group: str = Form("general"),
    current_user: dict = Depends(get_current_user),
) -> dict[str, Any]:
    """Upload a PDF, PPTX, TXT, or MD file and index it into pgvector."""
    name = os.path.basename(file.filename or "")
    suffix = os.path.splitext(name)[1].lower()
    if current_user.get("role") == "viewer":
        raise HTTPException(403, "Only editors and owners can upload.")
    if file.size and file.size > 25 * 1024 * 1024:
        raise HTTPException(413, "Upload files up to 25 MB each.")
    if suffix not in {".pdf", ".pptx", ".txt", ".md"} | EXTENSIONS:
        raise HTTPException(415, "Unsupported document type")
    if current_user.get("username") and access_group in GROUPS:
        access_group = current_user["groups"][GROUPS.index(access_group)]
    if access_group not in current_user.get("groups", []):
        raise HTTPException(403, "Unknown access group")

    def save_upload():
        digest = hashlib.sha256(f"{access_group}\0{name}\0".encode())
        with open(temp_path, "wb") as output:
            while block := file.file.read(1024 * 1024):
                digest.update(block)
                output.write(block)
        return digest.hexdigest()

    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        temp_path = tmp.name
    try:
        file_id = await asyncio.to_thread(save_upload)

        stats = await ingestion_pipeline.ingest_file(
            file_path=temp_path,
            file_id=file_id,
            file_name=name,
            access_group=access_group,
            source="upload",
        )

        if stats.get("errors"):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to ingest {file.filename}: {'; '.join(stats['errors'])}",
            )

        return {
            "status": "success",
            "document_id": stats.get("document_id"),
            "reused": stats.get("reused", False),
            "file_name": name,
            "access_group": access_group.rsplit(":", 1)[-1],
            "chunks_created": stats.get("chunks_created", 0),
            "pages_parsed": stats.get("pages_parsed", 0),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Upload failed: {exc}",
        ) from exc
    finally:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception:
                pass


@router.get("/documents", summary="List documents visible to the current user")
async def list_documents(
    current_user: dict = Depends(get_current_user),
) -> List[dict[str, Any]]:
    """
    Return all documents the authenticated user is allowed to see.

    Access groups are derived from the current workspace -- they are
    never accepted as query parameters to prevent privilege escalation.

    Returns:
        List of document dicts sorted by indexed_at descending:
          file_name, access_group, indexed_at, chunk_count, source
    """
    user_groups: List[str] = current_user.get("groups", [])

    if not user_groups:
        return []

    try:
        from app.vector_store.pgvector_store import get_vector_store  # type: ignore[import]
        store = await get_vector_store()
        docs = await store.get_documents_by_groups(user_groups)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to query document store: {exc}",
        ) from exc

    # Sort by indexed_at descending (most recently indexed first)
    docs.sort(
        key=lambda d: d.get("indexed_at") or "",
        reverse=True,
    )

    if current_user.get("username"):
        for doc in docs:
            doc["access_group"] = doc["access_group"].rsplit(":", 1)[-1]
    return docs


@router.get("/passages", summary="Read a passage or follow a source citation")
async def read_passage(
    document_id: UUID | None = None,
    chunk_id: str | None = Query(None, min_length=1, max_length=512),
    position: int = Query(1, ge=1, le=2147483647),
    current_user: dict = Depends(get_current_user),
) -> dict[str, Any]:
    """Return one indexed passage, ordered by page and chunk within the page."""
    from app.vector_store.pgvector_store import get_vector_store

    if (document_id is None) == (chunk_id is None):
        raise HTTPException(400, "Specify either a document or a citation.")
    groups = current_user.get("groups", [])
    store = await get_vector_store()
    row = await store.pool.fetchrow("""
        WITH ordered AS (
            SELECT id, chunk_id,
                   row_number() OVER (
                       ORDER BY page_number, (metadata->>'chunk_index')::int, id
                   ) AS position,
                   count(*) OVER () AS total
            FROM chunks
            WHERE document_id = COALESCE($1::uuid, (
                SELECT document_id FROM chunks
                WHERE chunk_id = $2 AND access_group = ANY($3::text[])
            )) AND access_group = ANY($3::text[])
        )
        SELECT c.document_id, c.chunk_id, c.file_name, c.page_number + 1 AS page,
               c.text, o.position, o.total
        FROM ordered o JOIN chunks c ON c.id = o.id
        WHERE CASE WHEN $2::text IS NULL THEN o.position = $4 ELSE o.chunk_id = $2 END
    """, document_id, chunk_id, groups, position)
    if row is None:
        raise HTTPException(404, "Passage unavailable.")
    return dict(row)
