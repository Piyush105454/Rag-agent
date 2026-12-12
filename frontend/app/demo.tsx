"use client";
import { useState } from "react";
import {
  ArrowUp,
  FileText,
  TextSearch,
  Check,
  Copy,
  ArrowUpRight,
} from "lucide-react";
import { Mark } from "./brand";

const samples = [
  {
    label: "Research",
    file: "Customer survey.pdf",
    title: "Customer research",
    page: 24,
    heading: "03   ·   Support experience",
    q: "How did response times change?",
    answer:
      "Customers waited 18 minutes for a first reply in May, down from 32 minutes in April.",
    quote:
      "Median response time fell from 32 minutes in April to 18 minutes in May.",
    context:
      "The survey covered 640 support requests. We measured the time from each request to the first human reply.",
    data: [43, 35, 38, 32, 18],
    units: "First reply (min)",
    years: ["Jan", "Feb", "Mar", "Apr", "May"],
  },
  {
    label: "Business",
    file: "Quarterly review.pptx",
    title: "Customer retention",
    page: 8,
    heading: "02   ·   Renewal trends",
    q: "What changed in renewal rates?",
    answer:
      "Renewals rose six percentage points in Q4, reaching 91% after the team added onboarding calls.",
    quote:
      "The renewal rate increased from 85% in Q3 to 91% in Q4, following the introduction of onboarding calls.",
    context:
      "Our analysis includes all annual contracts eligible for renewal in the quarter.",
    data: [68, 72, 78, 85, 91],
    units: "Renewal rate (%)",
    years: ["Q4 ’24", "Q1 ’25", "Q2 ’25", "Q3 ’25", "Q4 ’25"],
  },
  {
    label: "Study",
    file: "Networks lecture.pdf",
    title: "Network performance",
    page: 16,
    heading: "04   ·   Response times",
    q: "How did caching affect latency?",
    answer:
      "Median latency fell from 240 ms to 60 ms after caching. That’s a 75% reduction.",
    quote:
      "With caching enabled, median latency dropped to 60 ms from an initial 240 ms.",
    context:
      "The test used a fixed set of requests to isolate the effect of caching on response times.",
    data: [240, 180, 125, 90, 60],
    units: "Latency (ms)",
    years: ["Run 1", "Run 2", "Run 3", "Run 4", "Run 5"],
  },
];
export default function Demo() {
  const [index, select] = useState(0),
    [value, setValue] = useState(""),
    [query, setQuery] = useState(""),
    [highlight, setHighlight] = useState(false),
    [copied, setCopied] = useState(false);
  const item = samples[index]!;
  const answer = query
    ? [item.context, item.quote]
        .filter((sentence) =>
          query
            .toLowerCase()
            .split(/\W+/)
            .some(
              (word) =>
                word.length > 1 &&
                ![
                  "how",
                  "what",
                  "the",
                  "did",
                  "is",
                  "of",
                  "was",
                  "in",
                  "and",
                  "to",
                ].includes(word) &&
                sentence.toLowerCase().includes(word),
            ),
        )
        .join(" ")
    : item.answer;
  return (
    <section id="demo" className="shell showcase">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Interactive demo</span>
          <h2>Follow the evidence.</h2>
        </div>
        <div className="tabs">
          {samples.map((sample, i) => (
            <button
              key={sample.label}
              aria-pressed={i === index}
              onClick={() => {
                select(i);
                setHighlight(false);
                setValue("");
                setQuery("");
                setCopied(false);
              }}
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>
      <div className="sample">
        <div className="fileview">
          <div className="sample-head">
            <FileText size={16} />
            {item.file}
            <span>Page {item.page}</span>
          </div>
          <div className="paper" id="sample-page">
            <small>{item.heading}</small>
            <h3>{item.title}</h3>
            <p>{item.context}</p>
            <figure>
              <figcaption>{item.units}</figcaption>
              <div className="bars">
                {item.data.map((n, i) => (
                  <div
                    key={i}
                    style={{ height: (n / Math.max(...item.data)) * 78 + "%" }}
                  >
                    <b>{n}</b>
                    <span>{item.years[i]}</span>
                  </div>
                ))}
              </div>
            </figure>
            <p className={highlight ? "spot" : ""}>
              <mark>{item.quote}</mark>
            </p>
          </div>
        </div>
        <div className="sample-chat">
          <div className="sample-head">
            <Mark size={20} />
            Ask Folio<span>Sample data</span>
          </div>
          <div className="exchange" aria-live="polite">
            <div className="ask">{query || item.q}</div>
            <div className="respond">
              <Mark size={24} />
              <div>
                {answer ||
                  "No matches on this page. Try a term from the highlighted passage."}
                {answer && (
                  <div className="citations">
                    <button
                      onClick={() => {
                        setHighlight(!highlight);
                        document
                          .getElementById("sample-page")
                          ?.scrollIntoView({ block: "center" });
                      }}
                    >
                      <TextSearch size={15} />
                      {item.file} · p. {item.page}
                    </button>
                    <button
                      aria-label="Copy sample answer"
                      onClick={async () => {
                        await navigator.clipboard.writeText(
                          answer + " (" + item.file + ", p. " + item.page + ")",
                        );
                        setCopied(true);
                      }}
                    >
                      {copied ? <Check size={16} /> : <Copy size={16} />}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(value.trim());
              setValue("");
              setCopied(false);
              setHighlight(false);
            }}
          >
            <input
              aria-label="Search sample document"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Search this sample by keyword…"
            />
            <button aria-label="Search sample">
              <ArrowUp size={17} />
            </button>
          </form>
          <div className="sample-bottom">
            {query ? (
              <button
                onClick={() => {
                  setQuery("");
                  setCopied(false);
                }}
              >
                Reset example
              </button>
            ) : (
              <span>No upload needed</span>
            )}
            <a href="/chat?upload=1">
              Try your files <ArrowUpRight size={14} />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
