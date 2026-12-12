/**
 * components/MessageBubble.tsx
 *
 * Renders user and assistant messages with glassmorphic cards,
 * copy-to-clipboard, streaming dots, source citations, and confidence badges.
 */

"use client";

import React, { useMemo, useState } from "react";
import { Mark } from "@/app/brand";
import {
  Bookmark,
  BookmarkCheck,
  FileText,
  Copy,
  Check,
  ArrowUpRight,
} from "lucide-react";
import type { Message, Source } from "@/lib/types";
import LoadingDots from "./LoadingDots";
import ConfidenceBadge from "./ConfidenceBadge";
import SourceCitation from "./SourceCitation";

interface MessageBubbleProps {
  message: Message;
  openSource: (id: string) => void;
  save: (source: Source) => void;
  saved: string[];
}

/** Apply markdown-like transforms to a string and return JSX */
function renderContent(text: string): React.ReactNode {
  if (!text) return null;

  const codeBlockRegex = /```[\w]*\n?([\s\S]*?)```/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = codeBlockRegex.exec(text)) !== null) {
    const before = text.slice(lastIndex, match.index);
    if (before) parts.push(<span key={key++}>{renderInline(before)}</span>);
    parts.push(
      <pre
        key={key++}
        className="my-3 p-3.5 rounded-xl bg-slate-950 border border-slate-800 overflow-x-auto text-xs font-mono text-slate-200 shadow-inner"
      >
        <code>{match[1]?.trim()}</code>
      </pre>,
    );
    lastIndex = match.index + match[0].length;
  }

  const remaining = text.slice(lastIndex);
  if (remaining) parts.push(<span key={key++}>{renderInline(remaining)}</span>);

  return <>{parts}</>;
}

/** Render inline markdown: **bold**, `code`, line breaks */
function renderInline(text: string): React.ReactNode {
  const segments = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\n)/g);
  return segments.map((seg, i) => {
    if (seg.startsWith("**") && seg.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    if (seg.startsWith("`") && seg.endsWith("`")) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded-md bg-slate-800 border border-slate-700/60 text-brand-300 font-mono text-xs"
        >
          {seg.slice(1, -1)}
        </code>
      );
    }
    if (seg === "\n") {
      return <br key={i} />;
    }
    return seg;
  });
}

export default function MessageBubble({
  message,
  openSource,
  save,
  saved,
}: MessageBubbleProps) {
  const isUser = message.role === "user";
  const [copied, setCopied] = useState(false);
  const rendered = useMemo(
    () => renderContent(message.content),
    [message.content],
  );

  const handleCopy = () => {
    if (!message.content) return;
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (isUser) return <div className="user-query">{message.content}</div>;
  const excerpts = message.sources?.filter((s) => s.excerpt);
  return (
    <article className="reply">
      <header>
        <Mark size={21} />
        Folio
        {!message.error && !message.isStreaming && (
          <button title="Copy response" onClick={handleCopy}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </button>
        )}
      </header>
      {message.error ? (
        <p role="alert">{message.error}</p>
      ) : excerpts?.length ? (
        <>
          <h3>{message.content.split("\n")[0]}</h3>
          {excerpts.map((s) => (
            <div className="result" key={s.chunk_id}>
              <div>
                <button
                  className="ref-link"
                  onClick={() => openSource(s.chunk_id)}
                >
                  <FileText size={16} />
                  {s.file} · p. {s.page}
                  <ArrowUpRight size={15} />
                </button>
                <button
                  aria-label={
                    saved.includes(s.chunk_id)
                      ? "Unsave passage"
                      : "Save passage"
                  }
                  onClick={() => save(s)}
                >
                  {saved.includes(s.chunk_id) ? (
                    <BookmarkCheck size={19} />
                  ) : (
                    <Bookmark size={19} />
                  )}
                </button>
              </div>
              <p>{s.excerpt}</p>
              <small>
                {s.full_match ? "All search terms matched" : "Partial match"}
              </small>
            </div>
          ))}
        </>
      ) : (
        <>
          <div className="break-words">{rendered}</div>
          {message.isStreaming ? (
            <LoadingDots />
          ) : (
            <>
              {message.sources?.length ? (
                <SourceCitation
                  sources={message.sources}
                  onSourceClick={(s) => openSource(s.chunk_id)}
                />
              ) : null}
              {typeof message.confidence === "number" && (
                <ConfidenceBadge confidence={message.confidence} />
              )}
            </>
          )}
        </>
      )}
    </article>
  );
}
