/**
 * components/ChatWindow.tsx
 *
 * Scrollable message list component for the RAG Knowledge Assistant.
 * Keep long research results anchored at the question.
 */

"use client";

import React, { useRef, useEffect } from "react";

import type { Message } from "@/lib/types";
import MessageBubble from "./MessageBubble";

interface ChatWindowProps {
  openSource: (id: string) => void;
  save: (source: import("@/lib/types").Source) => void;
  saved: string[];
  messages: Message[];
}

export default function ChatWindow({
  messages,
  openSource,
  save,
  saved,
}: ChatWindowProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const latest = messages[messages.length - 1];
  useEffect(() => {
    const questions = containerRef.current?.querySelectorAll(".user-query");
    questions?.item(questions.length - 1)?.scrollIntoView({ block: "start" });
  }, [latest?.id, latest?.isStreaming]);

  return (
    <div
      ref={containerRef}
      className="flex-1 overflow-y-auto py-6 px-4 md:px-8 space-y-6 scroll-smooth"
      aria-live="polite"
      aria-label="Chat messages"
    >
      <div className="max-w-3xl mx-auto space-y-6">
        {messages.map((message) => (
          <MessageBubble
            key={message.id}
            message={message}
            openSource={openSource}
            save={save}
            saved={saved}
          />
        ))}
      </div>
    </div>
  );
}
