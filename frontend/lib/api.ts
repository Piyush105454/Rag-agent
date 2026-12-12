/**
 * lib/api.ts
 *
 * Typed API client for the RAG Knowledge Assistant backend.
 * Use the session cookie for access and reject stale workspace views.
 * queryStream uses the Fetch ReadableStream API to parse SSE events
 * incrementally, calling callbacks for each token, the final done event,
 * and any error. This keeps streaming logic out of React components.
 */

import type { Document, Source } from "./types";

export function getApiBase(): string {
  return process.env.NEXT_PUBLIC_DIRECT_API || "/api/backend";
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

/**
 * Fetch the list of documents accessible to the authenticated user.
 * The backend filters by access_group derived from the session.
 */
export async function getDocuments(workspace: string): Promise<Document[]> {
  const res = await fetch(`${getApiBase()}/documents`, {
    method: "GET",
    headers: {
      "X-Folio-Workspace": workspace,
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `GET /documents failed: ${res.status} ${res.statusText} — ${body}`,
    );
  }

  const data = (await res.json()) as { documents: Document[] } | Document[];
  if (Array.isArray(data)) return data;
  return data.documents;
}

/**
 * Upload and index a document directly from the frontend.
 */
export async function uploadDocument(
  file: File,
  accessGroup: string,
  workspace: string,
): Promise<{
  document_id: string;
  reused: boolean;
  status: string;
  file_name: string;
  chunks_created: number;
}> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("access_group", accessGroup);

  const res = await fetch(`${getApiBase()}/documents/upload`, {
    method: "POST",
    headers: {
      "X-Folio-Workspace": workspace,
    },
    body: formData,
  });

  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    throw new Error(`Upload failed (${res.status}): ${errorText}`);
  }

  return (await res.json()) as {
    document_id: string;
    reused: boolean;
    status: string;
    file_name: string;
    chunks_created: number;
  };
}

// ---------------------------------------------------------------------------
// Streaming query
// ---------------------------------------------------------------------------

/**
 * Send a question to the backend and stream the SSE response.
 */
export async function queryStream(
  question: string,
  workspace: string,
  onToken: (token: string) => void,
  onDone: (sources: Source[], confidence?: number) => void,
  onError: (errorMessage: string) => void,
  documentId?: string,
  research = false,
): Promise<void> {
  let res: Response;

  try {
    res = await fetch(`${getApiBase()}/query`, {
      method: "POST",
      headers: {
        "X-Folio-Workspace": workspace,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ question, document_id: documentId, research }),
    });
  } catch (err) {
    onError(
      err instanceof Error
        ? `Network error: ${err.message}`
        : "Network error: could not reach backend",
    );
    return;
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    onError(`Backend error ${res.status}: ${body || res.statusText}`);
    return;
  }

  if (!res.body) {
    onError("Backend returned no response body");
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";

    for (const rawEvent of events) {
      if (!rawEvent.trim()) continue;

      const dataLine = rawEvent
        .split("\n")
        .find((line) => line.startsWith("data:"));
      if (!dataLine) continue;

      const jsonStr = dataLine.slice("data:".length).trim();
      if (!jsonStr) continue;

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(jsonStr) as Record<string, unknown>;
      } catch {
        continue;
      }

      if ("error" in parsed && parsed.done === true) {
        onError(String(parsed.error));
        reader.cancel().catch(() => undefined);
        return;
      }

      if (parsed.done === true) {
        onDone(
          (parsed.sources as Source[]) ?? [],
          typeof parsed.confidence === "number" ? parsed.confidence : undefined,
        );
        reader.cancel().catch(() => undefined);
        return;
      }

      if (typeof parsed.token === "string") {
        onToken(parsed.token);
      }
    }
  }

  onError("The connection closed early. Please retry your search.");
}
