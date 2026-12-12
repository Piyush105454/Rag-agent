"""Source-grounded keyword retrieval and cross-document evidence ranking."""
from uuid import UUID

from app.vector_store.pgvector_store import get_vector_store


async def search(
    question: str, groups: list[str], document_id: UUID | None = None, research: bool = False
) -> dict:
    store = await get_vector_store()
    # Use the GIN index for recall, then prefer full matches and diversify
    # by document. Build excerpts only for the final shortlist.
    rows = await store.pool.fetch("""
        WITH terms AS (
          SELECT to_tsquery('english', string_agg(quote_literal(term), ' | ')) AS q,
                 plainto_tsquery('english', left($1, 512)) AS all_terms
          FROM unnest(tsvector_to_array(to_tsvector('english', left($1, 512)))) term
        ), ranked AS (
          SELECT c.id, c.document_id, c.page_number, c.chunk_id,
                 to_tsvector('english', c.text) @@ all_terms AS full_match,
                 ts_rank_cd(to_tsvector('english', c.text), q, 2) AS rank
          FROM chunks c, terms
          WHERE ($3::uuid IS NULL OR c.document_id = $3)
            AND c.access_group = ANY($2::text[])
            AND to_tsvector('english', c.text) @@ q
        ), pages AS (
          SELECT DISTINCT ON (document_id, page_number) *
          FROM ranked ORDER BY document_id, page_number, full_match DESC, rank DESC, id
        ), numbered AS (
          SELECT *, row_number() OVER (
            PARTITION BY document_id ORDER BY full_match DESC, rank DESC, id
          ) AS per_file
          FROM pages
        ), shortlist AS (
          SELECT * FROM numbered
          ORDER BY CASE WHEN $4 THEN per_file END, full_match DESC, rank DESC, id
          LIMIT CASE WHEN $4 THEN 8 ELSE 3 END
        )
        SELECT c.file_name, c.document_id, s.page_number, s.chunk_id, s.full_match,
               ts_headline('english', c.text, q,
                 'StartSel="", StopSel="", MaxWords=58, MinWords=23, MaxFragments=2') AS excerpt
        FROM shortlist s JOIN chunks c ON c.id = s.id CROSS JOIN terms
        ORDER BY CASE WHEN $4 THEN per_file END, full_match DESC, rank DESC, s.id
    """, question, groups, document_id, research)
    sources = [
        {"file": r["file_name"], "page": r["page_number"] + 1, "chunk_id": r["chunk_id"],
         "excerpt": r["excerpt"], "full_match": r["full_match"]}
        for r in rows
    ]
    excerpts = [f"{s['file']} · p. {s['page']}\n{s['excerpt']}" for s in sources]
    heading = "Matching passages"
    if research:
        count = len({r["document_id"] for r in rows})
        heading = f"Evidence from {count} document{'s' if count != 1 else ''}"
    return {
        "answer": heading + "\n\n" + "\n\n".join(excerpts) if rows else
                  "No matching passages. Try a keyword from your document.",
        "sources": sources,
    }
