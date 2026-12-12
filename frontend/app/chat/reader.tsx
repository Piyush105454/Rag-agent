"use client";

import { useRef, useState, useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Download,
  Search,
  X,
  Columns2,
  List,
  BookOpen,
  FileText,
  ArrowUpRight,
} from "lucide-react";
import type { Source } from "@/lib/types";
import { getApiBase } from "@/lib/api";

type Passage = {
  document_id: string;
  chunk_id: string;
  file_name: string;
  page: number;
  text: string;
  position: number;
  total: number;
};
export type Panel =
  | { kind: "document"; id: string; position: number }
  | { kind: "citation"; id: string }
  | { kind: "evidence" };
export type Note = Source & { note: string };
interface Props {
  upgrade: () => void;
  analyze: (id: string) => void;
  panel: Panel;
  change: (panel: Panel | null) => void;
  focus: (id: string) => void;
  title: string;
  setTitle: (title: string) => void;
  notes: Note[];
  save: (source: Source) => void;
  annotate: (id: string, text: string) => void;
  pro: boolean;
  download: () => Promise<void>;
  workspace: string;
  status: string;
  dirty: boolean;
  retry: () => void;
}

export default function Reader({
  upgrade,
  analyze,
  panel,
  change,
  focus,
  title,
  setTitle,
  notes,
  save,
  annotate,
  pro,
  download,
  workspace,
  status,
  dirty,
  retry,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [passage, setPassage] = useState<Passage | null>(null);
  const [fromBrief, setFromBrief] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    setError(false);
    setPassage(null);
    if (panel.kind === "evidence") return;
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (panel.kind === "document") {
      params.set("document_id", panel.id);
      params.set("position", String(panel.position));
    } else params.set("chunk_id", panel.id);
    fetch(getApiBase() + "/passages?" + params, {
      signal: controller.signal,
      cache: "no-store",
      headers: { "X-Folio-Workspace": workspace },
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) setPassage(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [panel, workspace]);
  const [pair, setPair] = useState<[number, number] | null>(null);
  const comparing = panel.kind === "evidence" && pair && notes.length > 1;
  const shown = comparing ? [notes[pair[0]]!, notes[pair[1]]!] : notes;
  const pinned = notes.some((n) => n.chunk_id === passage?.chunk_id);
  return (
    <dialog
      className={comparing ? "reader comparison" : "reader"}
      ref={dialog}
      aria-label={
        panel.kind === "evidence" ? "Saved evidence" : "Document preview"
      }
      onCancel={() => change(null)}
      onClick={(e) => {
        if (e.target === dialog.current) change(null);
      }}
    >
      <div className="sheet">
        <header>
          <span className="eyebrow">
            {panel.kind === "evidence" ? "Saved evidence" : "Document preview"}
          </span>
          <button aria-label="Close panel" onClick={() => change(null)}>
            <X size={21} />
          </button>
        </header>
        {fromBrief && panel.kind !== "evidence" && (
          <button
            className="ref-link"
            onClick={() => change({ kind: "evidence" })}
          >
            <ArrowLeft size={16} />
            Back to brief
          </button>
        )}
        {panel.kind === "evidence" ? (
          <>
            <div className="brief-heading">
              <h2>Evidence brief</h2>
              {notes.length > 1 && (
                <button
                  className="quiet-action"
                  onClick={() => setPair(comparing ? null : [0, 1])}
                >
                  {comparing ? (
                    <>
                      <List size={16} />
                      All passages
                    </>
                  ) : (
                    <>
                      <Columns2 size={16} />
                      Compare
                    </>
                  )}
                </button>
              )}
            </div>
            <p>
              {workspace === "shared" ? (
                status || "Saved in this tab for the current session."
              ) : (
                <span role="status">
                  {status}
                  {dirty && status !== "Saving…" && (
                    <button onClick={retry}> Retry save</button>
                  )}
                </span>
              )}{" "}
              {comparing
                ? "Choose two passages to compare. Exports include all saved passages."
                : "Add a note to each passage to explain why it matters."}
            </p>
            {!!notes.length && (
              <input
                className="brief-title"
                aria-label="Brief title"
                placeholder="Name your brief…"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            )}
            <div className="evidence-list">
              {!notes.length && (
                <div className="empty-note">
                  <Bookmark />
                  Save a search result or a passage to start your brief.
                </div>
              )}
              {shown.map((n, index) => (
                <article key={n.chunk_id}>
                  {comparing && (
                    <select
                      aria-label={index ? "Second passage" : "First passage"}
                      value={pair[index]}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        setPair(
                          index === 0 ? [next, pair[1]] : [pair[0], next],
                        );
                      }}
                    >
                      {notes.map((option, i) => (
                        <option
                          value={i}
                          key={option.chunk_id}
                          disabled={i === pair[1 - index]}
                        >
                          {i + 1}. {option.file} · p. {option.page}
                        </option>
                      ))}
                    </select>
                  )}
                  <div>
                    <button
                      className="ref-link"
                      onClick={() => {
                        setFromBrief(true);
                        change({ kind: "citation", id: n.chunk_id });
                      }}
                    >
                      <FileText size={16} />
                      {n.file} · p. {n.page}
                    </button>
                    {!comparing && (
                      <button
                        aria-label="Remove saved passage"
                        onClick={() => save(n)}
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                  <blockquote>{n.excerpt}</blockquote>
                  <textarea
                    placeholder="Add a note…"
                    aria-label="Evidence note"
                    maxLength={2000}
                    value={n.note}
                    onChange={(e) => annotate(n.chunk_id, e.target.value)}
                  />
                </article>
              ))}
            </div>
            {pro ? (
              <button
                className="star-action"
                disabled={!notes.length}
                onClick={download}
              >
                <Download size={16} />
                Export brief
              </button>
            ) : (
              <button className="star-action" onClick={upgrade}>
                Export with Pro <ArrowUpRight size={16} />
              </button>
            )}
          </>
        ) : error ? (
          <p role="alert">
            This passage is unavailable. Refresh your library and try again.
          </p>
        ) : !passage ? (
          <p role="status">Opening passage…</p>
        ) : (
          <>
            <h2>{passage.file_name}</h2>
            <p>
              Indexed text ·{" "}
              {passage.file_name.match(/\.(csv|tsv|xlsx|json)$/i)
                ? "Record"
                : passage.file_name.endsWith(".docx")
                  ? "Block"
                  : "Page"}{" "}
              {passage.page}
            </p>
            <div className="paging">
              <button
                disabled={passage.position === 1}
                aria-label="Previous passage"
                onClick={() =>
                  change({
                    kind: "document",
                    id: passage.document_id,
                    position: passage.position - 1,
                  })
                }
              >
                <ArrowLeft size={17} />
              </button>
              <span>
                <BookOpen size={15} /> Passage {passage.position} of{" "}
                {passage.total}
              </span>
              <button
                disabled={passage.position === passage.total}
                aria-label="Next passage"
                onClick={() =>
                  change({
                    kind: "document",
                    id: passage.document_id,
                    position: passage.position + 1,
                  })
                }
              >
                <ArrowRight size={17} />
              </button>
            </div>
            <div className="text-page" key={passage.chunk_id}>
              {passage.text}
            </div>
            <button
              className="quiet-action"
              onClick={() => analyze(passage.document_id)}
            >
              View report insights <ArrowUpRight size={15} />
            </button>
            <div className="reader-actions">
              <button
                className="star-action"
                onClick={() => focus(passage.document_id)}
              >
                <Search size={16} />
                Search this file
              </button>
              <button
                className="quiet-action"
                onClick={() => {
                  setPair(null);
                  save({
                    chunk_id: passage.chunk_id,
                    page: passage.page,
                    file: passage.file_name,
                    excerpt: passage.text,
                  });
                }}
              >
                {pinned ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
                {pinned ? "Saved" : "Save passage"}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
