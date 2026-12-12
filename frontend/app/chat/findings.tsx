"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardCheck,
  Copy,
  FileText,
  GraduationCap,
  ScanText,
} from "lucide-react";

type Ref = { id: string; page: number };
type Finding = {
  kind: string;
  label?: string;
  text: string;
  detail?: string;
  rules?: string[];
  checks?: string[];
  metric?: number;
  refs: Ref[];
};
export type Analysis = {
  kind: string;
  title: string;
  summary: string;
  dates: { label: string; value: string; refs: Ref[] }[];
  items: Finding[];
};

type Props = {
  brief: Analysis;
  file: string;
  storageKey: string;
  unit: string;
  read: (id: string) => void;
  assign: (item: { title: string; sources: string[] }) => void;
  chart: (index: number) => void;
};

export default function Findings({
  brief,
  file,
  storageKey,
  unit,
  read,
  assign,
  chart,
}: Props) {
  const [copy, setCopy] = useState("Copy brief");
  const [filter, setFilter] = useState("All");
  const [expanded, expand] = useState(false);
  const tasks = brief.items.filter((item) => item.kind === "Task");
  const [done, setDone] = useState<number[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return Array.isArray(saved)
        ? tasks.flatMap((_, i) => (saved.includes(i) ? [i] : []))
        : [];
    } catch {
      return [];
    }
  });
  const [temporary, warn] = useState(false);
  function toggle(index: number) {
    const next = done.includes(index)
      ? done.filter((i) => i !== index)
      : [...done, index];
    setDone(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      warn(true);
    }
  }
  const assignment = tasks.length > 0;
  const Icon = assignment
    ? GraduationCap
    : brief.kind === "Metrics"
      ? BarChart3
      : ScanText;
  const lead = assignment ? undefined : brief.items[0];
  const list = lead ? brief.items.slice(1) : brief.items;
  const kinds = Array.from(new Set(list.map((item) => item.kind)));
  const filtered = list.filter(
    (item) => filter === "All" || filter === item.kind,
  );
  const limit = assignment ? 10 : 3;
  async function copyBrief() {
    const lines = [
      file + " — " + brief.title,
      assignment ? brief.summary : "",
      ...brief.dates.map(
        (d) =>
          d.label + " " + d.value + " (" + unit + " " + d.refs[0]?.page + ")",
      ),
      ...brief.items.map(
        (item, i) =>
          (item.kind === "Task"
            ? (done.includes(i) ? "[x] " : "[ ] ") + item.label + ". "
            : item.kind + " — ") +
          (item.detail || item.text) +
          " (" +
          unit +
          " " +
          item.refs.map((r) => r.page).join(", ") +
          ")" +
          (item.checks?.length
            ? "\nSuggested tests — " + item.checks.join(" ")
            : ""),
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.filter(Boolean).join("\n\n"));
      setCopy("Copied");
    } catch {
      setCopy("Clipboard unavailable");
    }
    setTimeout(() => setCopy("Copy brief"), 2300);
  }
  function actions(item: Finding) {
    return (
      <div className="finding-controls">
        {item.refs.map((ref, i) => (
          <button
            key={ref.id}
            onClick={() => read(ref.id)}
            title="Read the original passage"
          >
            <FileText size={13} />
            {unit} {ref.page}
            {i > 0 && ref.page === item.refs[i - 1]?.page
              ? " · " + (i + 1)
              : ""}
            <ArrowUpRight size={12} />
          </button>
        ))}
        {item.metric !== undefined && (
          <button onClick={() => chart(item.metric!)}>
            <BarChart3 size={14} />
            Chart
          </button>
        )}
        <button
          onClick={() =>
            assign({
              title: item.text,
              sources: item.refs.slice(0, 2).map((ref) => ref.id),
            })
          }
        >
          <ClipboardCheck size={14} />
          Assign
        </button>
      </div>
    );
  }
  return (
    <section className="report-box findings">
      <div className="finding-lead">
        <div className="review-line">
          <span className="finding-type">
            <Icon size={18} />
            {brief.kind === "Review" ? "Document" : brief.kind} brief
          </span>
          <button className="brief-copy" onClick={copyBrief} aria-live="polite">
            {copy === "Copied" ? <Check size={14} /> : <Copy size={14} />}
            {copy}
          </button>
        </div>
        <h2>{brief.title}</h2>
        <p>{brief.summary}</p>
        {brief.dates.length > 0 && (
          <div className="brief-dates">
            {brief.dates.map((date, i) => (
              <button key={i} onClick={() => read(date.refs[0]!.id)}>
                <CalendarDays size={15} />
                {date.label} <b>{date.value}</b>
                <ArrowUpRight size={13} />
              </button>
            ))}
          </div>
        )}
        {lead && actions(lead)}
      </div>
      {list.length > 0 && (
        <div className="finding-list">
          <div className="review-line">
            <h3>
              {assignment
                ? "Your checklist"
                : brief.kind === "Metrics"
                  ? "Other changes and values"
                  : "Supporting findings"}
            </h3>
            {assignment ? (
              <div className="check-progress" title="Saved on this device">
                <progress value={done.length} max={tasks.length} />
                {done.length} of {tasks.length} done
              </div>
            ) : (
              kinds.length > 1 && (
                <select
                  aria-label="Filter findings"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    expand(false);
                  }}
                >
                  {["All", ...kinds].map((kind) => (
                    <option value={kind} key={kind}>
                      {kind === "All" ? "All findings" : kind}
                    </option>
                  ))}
                </select>
              )
            )}
          </div>
          {assignment && (
            <small>
              {temporary
                ? "Progress is temporary in this browser."
                : "Checks stay on this device. Assign a task to track it with your team."}
            </small>
          )}
          {filtered.slice(0, expanded ? filtered.length : limit).map((item) => {
            const index = list.indexOf(item);
            const isTask = item.kind === "Task";
            return (
              <article className="finding-row" key={index}>
                {isTask && (
                  <input
                    type="checkbox"
                    aria-label={"Complete task " + item.label}
                    checked={done.includes(index)}
                    onChange={() => toggle(index)}
                  />
                )}
                <div>
                  {isTask ? (
                    <span className="task-index">{item.label}. </span>
                  ) : (
                    <span className="finding-category" data-kind={item.kind}>
                      {item.kind}
                    </span>
                  )}
                  <span className="finding-text">{item.text}</span>
                  {!!item.rules?.length && (
                    <ul>
                      {item.rules.map((rule, i) => (
                        <li key={i}>{rule}</li>
                      ))}
                    </ul>
                  )}
                  {!!item.checks?.length && (
                    <div className="derived-checks">
                      <b>Suggested tests</b>
                      {item.checks.map((test, i) => (
                        <p key={i}>{test}</p>
                      ))}
                    </div>
                  )}
                  {item.detail && (
                    <details>
                      <summary>
                        Full requirement <ChevronDown size={14} />
                      </summary>
                      <p>{item.detail}</p>
                    </details>
                  )}
                  {actions(item)}
                </div>
              </article>
            );
          })}
          {filtered.length > limit && (
            <button className="show-all" onClick={() => expand(!expanded)}>
              {expanded
                ? "Show less"
                : "Show all " + filtered.length + " findings"}
              <ChevronDown size={15} />
            </button>
          )}
        </div>
      )}
    </section>
  );
}
