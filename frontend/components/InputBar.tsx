"use client";

import { useState } from "react";
import {
  ArrowUp,
  Search,
  Telescope,
  Plus,
  LibraryBig,
  ChevronDown,
} from "lucide-react";
import type { Document } from "@/lib/types";

type Props = {
  docs: Document[];
  disabled: boolean;
  scope: string;
  research: boolean;
  setScope: (id: string) => void;
  setResearch: (on: boolean) => void;
  onSend: (query: string) => void;
  open: () => void;
};

export default function InputBar({
  docs,
  scope,
  research,
  setScope,
  setResearch,
  onSend,
  disabled,
  open,
}: Props) {
  const [value, setValue] = useState("");
  function submit() {
    if (disabled || !value.trim()) return;
    onSend(value.trim());
    setValue("");
  }
  return (
    <div className={"composer" + (research ? " researching" : "")}>
      <div className="switcher">
        <button aria-pressed={!research} onClick={() => setResearch(false)}>
          <Search size={16} />
          Search
        </button>
        <button aria-pressed={research} onClick={() => setResearch(true)}>
          <Telescope size={17} />
          Research
        </button>
      </div>
      <textarea
        aria-label="Question input"
        placeholder={
          research
            ? "Compare a topic across your sources…"
            : "Ask a question or enter keywords…"
        }
        value={value}
        rows={2}
        maxLength={512}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="tools">
        <button className="attach" aria-label="Add file" onClick={open}>
          <Plus size={19} />
        </button>
        <label>
          <LibraryBig size={16} />
          <select
            aria-label="Search scope"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="">All files ({docs.length})</option>
            {docs.map((d) => (
              <option key={d.document_id} value={d.document_id}>
                {d.file_name}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
        <button
          className="submit"
          onClick={submit}
          disabled={disabled || !value.trim()}
          aria-label="Send message"
        >
          <ArrowUp size={20} />
        </button>
      </div>
    </div>
  );
}
