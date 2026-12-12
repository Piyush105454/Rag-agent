"use client";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  ChevronRight,
  ClipboardCheck,
  FileText,
  LineChart,
  Plus,
  UploadCloud,
  FileDiff,
  Download,
} from "lucide-react";
import type { Document } from "@/lib/types";
import Commitments from "./commitments";
import Findings, { type Analysis } from "./findings";
import { getApiBase } from "@/lib/api";
import { accountRequest, type Session } from "@/hooks/useAuth";
type Point = {
  label: string;
  value: number;
  id: string;
  page: number;
  context: string;
};
type Change = { text: string; id: string; page: number };
type Series = { name: string; unit: string; points: Point[] };
type Target = {
  metric: string;
  unit: string;
  direction: "below" | "above";
  value: number;
};
function missed(value: number, rule?: Target) {
  return (
    !!rule &&
    (rule.direction === "below" ? value < rule.value : value > rule.value)
  );
}
function findTarget(rules: Target[], s: Series) {
  return rules.find((r) => r.metric === s.name && r.unit === s.unit);
}
type Report = {
  matched_by?: string;
  file: string;
  brief: Analysis;
  commitments: { text: string }[];
  unit: string;
  limited: boolean;
  series: Series[];
  previous?: string;
  changes?: { before: Change | null; after: Change | null }[];
  total_changes?: number;
};
type Source = { file: string; page: number; chunk_id: string };
type Task = {
  id: string;
  title: string;
  state: string;
  assignee: string;
  creator: string;
  due: string;
  sources: Source[];
};
type Assignment = { title: string; sources: string[] };
type Props = {
  session: Session;
  docs: Document[];
  initial: string;
  onSelection: (id: string) => void;
  previous: string;
  compare: (id: string) => void;
  setPolicy: (id: string) => void;
  policy: string;
  loadDemo: () => void;
  loadingDemo: boolean;
  open: () => void;
  read: (id: string) => void;
  tasks: boolean;
  goTasks: () => void;
};
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
function fmt(n: number, unit = "") {
  return "₹$€£".includes(unit)
    ? unit + number.format(n)
    : number.format(n) + (unit === "%" ? "%" : " " + unit);
}
function directionLabel(rule: Target) {
  return rule.direction + " " + fmt(rule.value, rule.unit);
}
function localDay(after = 0) {
  const date = new Date();
  date.setDate(date.getDate() + after);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}

function Plot({
  session,
  rule,
  update,
  series,
  read,
  assign,
}: {
  session: Session;
  rule?: Target;
  update: (t: Target[]) => void;
  series: Series;
  read: Props["read"];
  assign: (data: Assignment) => void;
}) {
  const [line, setLine] = useState(false),
    [page, setPage] = useState(0);
  const { points, unit } = series;
  const [threshold, input] = useState(rule ? String(rule.value) : "");
  const [direction, setDirection] = useState<string>(
    rule?.direction || "below",
  );
  const [failure, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const flagged = points.filter((p) => missed(p.value, rule));
  async function saveTarget(value: number | null) {
    setBusy(true);
    fail("");
    try {
      update(
        await accountRequest(
          "targets",
          { value, direction, metric: series.name, unit },
          session.id,
        ),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const start = page * 12,
    slice = points.slice(start, start + 12);
  const first = points[0]!,
    last = points[points.length - 1]!;
  const max = Math.max(0, rule?.value || 0, ...points.map((p) => p.value)),
    min = Math.min(0, rule?.value || 0, ...points.map((p) => p.value));
  const mean = points.reduce((s, p) => s + p.value, 0) / points.length;
  const y = (v: number) => 155 - ((v - min) / (max - min || 1)) * 133;
  const x = (i: number) => ((i + 0.5) * 630) / slice.length;
  const delta = last.value - first.value;
  const name = series.name;
  function download() {
    const csv = [
      ["Label", name + " " + unit, "Source", "Reference"],
      ...points.map((p) => [p.label, p.value, p.context, p.page]),
    ]
      .map((row) =>
        row
          .map((cell) =>
            typeof cell === "number"
              ? String(cell)
              : '"' +
                (/^[=+@\-\s]/.test(cell) ? "'" : "") +
                cell.replaceAll('"', '""') +
                '"',
          )
          .join(","),
      )
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    );
    a.download = "folio-metric.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 500);
  }
  return (
    <>
      <div className="review-line">
        <div>
          <h3>{name}</h3>
          <p>
            {points.length} observations in source order · Mean{" "}
            {fmt(mean, unit)}
          </p>
        </div>
        <div className="plot-modes">
          <button
            aria-label="Bar chart"
            aria-pressed={!line}
            onClick={() => setLine(false)}
          >
            <BarChart3 size={17} />
          </button>
          <button
            aria-label="Line chart"
            aria-pressed={line}
            onClick={() => setLine(true)}
          >
            <LineChart size={17} />
          </button>
          <button
            aria-label="Download CSV"
            title="Download all observations"
            onClick={download}
          >
            <Download size={16} />
          </button>
        </div>
      </div>
      {points.length > 1 && (
        <div className="delta">
          <span>First to last</span>
          <b>
            {fmt(first.value, unit)} → {fmt(last.value, unit)}
          </b>
          <strong>
            {delta > 0 ? "+" : ""}
            {fmt(delta, unit === "%" ? "pp" : unit)}
          </strong>
        </div>
      )}
      <svg
        className="plot"
        viewBox="0 0 630 197"
        role="img"
        aria-label={name + " by observation"}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <path
            key={i}
            d={"M0 " + (22 + (133 * i) / 4) + "H630"}
            stroke="#e7e8f3"
            strokeDasharray="4 4"
          />
        ))}
        <path d={"M0 " + y(0) + "H630"} stroke="#cdd1e5" />
        {rule && (
          <path
            d={"M0 " + y(rule.value) + "H630"}
            stroke="#be3153"
            strokeDasharray="6 4"
            strokeWidth={2}
          />
        )}
        {line && (
          <polyline
            points={slice.map((p, i) => x(i) + "," + y(p.value)).join(" ")}
            stroke="#614ce4"
            strokeWidth={3}
            fill="none"
          />
        )}
        {slice.map((p, i) => {
          const w = Math.min(54, 320 / slice.length);
          return (
            <g key={i} onClick={() => read(p.id)}>
              <title>{p.label + " · " + fmt(p.value, unit)}</title>
              {line ? (
                <circle
                  cx={x(i)}
                  cy={y(p.value)}
                  r={5}
                  fill={missed(p.value, rule) ? "#cf4365" : "#6047ed"}
                />
              ) : (
                <rect
                  x={x(i) - w / 2}
                  width={w}
                  y={Math.min(y(p.value), y(0))}
                  height={Math.max(1, Math.abs(y(p.value) - y(0)))}
                  rx={4}
                  fill={
                    missed(p.value, rule)
                      ? "#cf4365"
                      : i === slice.length - 1
                        ? "#5b45e9"
                        : "#ada6fb"
                  }
                />
              )}
              <text x={x(i)} y={y(p.value) + (p.value < 0 ? 14 : -9)}>
                {number.format(p.value).length < 8
                  ? number.format(p.value)
                  : p.value.toPrecision(3)}
              </text>
              <text x={x(i)} y="191">
                {p.label.slice(0, Math.min(18, Math.floor(86 / slice.length)))}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="review-line">
        <p>Select a value to open its source.</p>
        {points.length > 12 && (
          <div>
            <button disabled={page === 0} onClick={() => setPage(page - 1)}>
              ←
            </button>{" "}
            {start + 1}–{start + slice.length} of {points.length}{" "}
            <button
              disabled={start + 12 >= points.length}
              onClick={() => setPage(page + 1)}
            >
              →
            </button>
          </div>
        )}
      </div>
      <div className="target-box">
        <div className="review-line">
          <b>
            {rule ? "Flag " + directionLabel(rule) : "Set a review threshold"}
          </b>
          {rule && (
            <span>
              {flagged.length} of {points.length} flagged
            </span>
          )}
        </div>
        {!session.username ? (
          <a href="/chat?account=signup">Create a workspace to reuse targets</a>
        ) : session.role !== "viewer" ? (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveTarget(Number(threshold));
              }}
            >
              <select
                aria-label="Flag values"
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
              >
                <option value="below">Below</option>
                <option value="above">Above</option>
              </select>
              <input
                aria-label="Target value"
                placeholder={"Value " + unit}
                type="number"
                step="any"
                required
                value={threshold}
                onChange={(e) => input(e.target.value)}
              />
              <button disabled={busy} className="quiet-action">
                Save target
              </button>
              {rule && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => saveTarget(null)}
                >
                  Clear
                </button>
              )}
            </form>
            <p>
              Applies when anyone in {session.name} opens a report with this
              field name and unit.
            </p>
          </>
        ) : (
          <p>Only editors and owners can change targets.</p>
        )}
        {failure && <p role="alert">{failure}</p>}
        {rule && flagged.length > 0 && (
          <button
            className="source-ref"
            onClick={() => {
              const p = flagged[flagged.length - 1]!;
              assign({
                sources: [p.id],
                title:
                  name +
                  " · " +
                  p.label +
                  " at " +
                  fmt(p.value, unit) +
                  " · " +
                  directionLabel(rule),
              });
            }}
          >
            Assign last exception <ArrowUpRight size={15} />
          </button>
        )}
      </div>
      {slice.map((p, i) => (
        <div className="point-row" key={i}>
          <button onClick={() => read(p.id)}>
            <span>
              {p.label}
              <small>{p.context}</small>
            </span>
            <b>
              {missed(p.value, rule) && (
                <span className="late">Flagged · </span>
              )}
              {fmt(p.value, unit)}
            </b>
            <ArrowUpRight size={16} />
          </button>
          <button
            title="Assign follow-up"
            aria-label={"Follow up on " + p.label}
            onClick={() =>
              assign({
                sources: [p.id],
                title:
                  "Review " +
                  name +
                  " · " +
                  p.label +
                  " · " +
                  fmt(p.value, unit),
              })
            }
          >
            <Plus size={16} />
          </button>
        </div>
      ))}
    </>
  );
}

function Tracker({ session, read }: { session: Session; read: Props["read"] }) {
  const [items, setItems] = useState<Task[]>([]),
    [error, setError] = useState(""),
    [filter, setFilter] = useState("All"),
    [busy, setBusy] = useState(false);
  async function load(id?: string, state?: string) {
    setBusy(true);
    setError("");
    try {
      if (id) await accountRequest("progress", { id, state }, session.id);
      setItems(await accountRequest("actions", undefined, session.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (session.username) void load();
  }, [session.id]);
  if (!session.username) return <Join />;
  const done = items.filter((t) => t.state === "Done").length;
  const late = (t: Task) => t.due < localDay() && t.state !== "Done";
  const list = items.filter(
    (t) =>
      filter === "All" ||
      (filter === "Mine" && t.assignee === session.username) ||
      (filter === "Overdue" && late(t)) ||
      (filter === "Active" && t.state !== "Done"),
  );
  return (
    <>
      <section className="report-box">
        <div className="review-line">
          <h3>
            {done} of {items.length} complete
          </h3>
          <button onClick={() => load()}>Refresh</button>
        </div>
        <progress value={done} max={items.length || 1} />
        <div className="review-line">
          <p>{items.filter(late).length} overdue</p>
          <select
            aria-label="Filter follow-ups"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {["All", "Mine", "Active", "Overdue"].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </div>
      </section>
      {error && <p role="alert">{error}</p>}
      {!list.length && !busy && (
        <div className="report-box">
          <h3>No follow-ups here</h3>
          <p>
            Open Insights and choose the plus beside a metric or assign a change
            between reports.
          </p>
        </div>
      )}
      {list.map((t) => (
        <section className="report-box" key={t.id}>
          <div className="review-line">
            <h3>{t.title}</h3>
            <select
              aria-label="Follow-up status"
              value={t.state}
              disabled={busy || session.role === "viewer"}
              onChange={(e) => load(t.id, e.target.value)}
            >
              <option>Open</option>
              <option>In progress</option>
              <option>Done</option>
            </select>
          </div>
          <p>
            @{t.assignee} ·{" "}
            <span className={late(t) ? "late" : ""}>Due {t.due}</span> · Created
            by @{t.creator}
          </p>
          {t.sources.map((s) => (
            <button
              className="source-ref"
              key={s.chunk_id}
              onClick={() => read(s.chunk_id)}
            >
              <FileText size={15} />
              {s.file} · #{s.page} <ArrowUpRight size={15} />
            </button>
          ))}
        </section>
      ))}
    </>
  );
}
function Join() {
  return (
    <div className="report-box">
      <h3>Keep your team in sync</h3>
      <p>
        Sign in to assign follow-ups, set due dates and track progress with the
        source attached.
      </p>
      <a className="star-action" href="/chat?account=signup">
        Create a workspace <ChevronRight size={16} />
      </a>
    </div>
  );
}

function Assign({
  session,
  data,
  close,
  done,
}: {
  session: Session;
  data: Assignment;
  close: () => void;
  done: () => void;
}) {
  const [title, setTitle] = useState(data.title.slice(0, 240)),
    [assignee, setAssignee] = useState(session.username || ""),
    [due, setDue] = useState(localDay(7)),
    [people, setPeople] = useState<string[]>([]),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (session.username)
      accountRequest("members", undefined, session.id)
        .then((all: { role: string; username: string }[]) =>
          setPeople(
            all.filter((u) => u.role !== "viewer").map((u) => u.username),
          ),
        )
        .catch((e) => setErr(e.message));
  }, []);
  return (
    <dialog
      className="account-sheet assignment"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
    >
      <div className="review-line">
        <h2>Assign follow-up</h2>
        <button onClick={close}>Close</button>
      </div>
      {!session.username ? (
        <Join />
      ) : session.role === "viewer" ? (
        <p>Ask a workspace editor to assign this follow-up.</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await accountRequest(
                "actions",
                { title, assignee, due, sources: data.sources },
                session.id,
              );
              done();
            } catch (error) {
              setErr((error as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            What needs to happen?
            <input
              value={title}
              maxLength={240}
              required
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Assigned to
            <select
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            >
              {people.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Due date
            <input
              required
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
          <small>
            {data.sources.length} source references attached · Visible in{" "}
            {session.name}
          </small>
          <button className="star-action" disabled={busy || !people.length}>
            Create follow-up
          </button>
        </form>
      )}
      {err && <p role="alert">{err}</p>}
    </dialog>
  );
}

export default function Review({
  session,
  docs,
  initial,
  onSelection,
  previous,
  compare,
  policy,
  setPolicy,
  loadDemo,
  loadingDemo,
  open,
  read,
  tasks,
  goTasks,
}: Props) {
  const [rules, update] = useState<Target[]>([]);
  const [targetError, failTarget] = useState("");
  useEffect(() => {
    if (session.username)
      accountRequest("targets", undefined, session.id)
        .then(update)
        .catch((e) => failTarget(e.message));
  }, [session.id]);
  const [data, set] = useState<Report>(),
    [error, fail] = useState(""),
    [metric, choose] = useState(0),
    [assignment, assign] = useState<Assignment | null>(null);
  const selected =
    docs.find((d) => d.document_id === initial)?.document_id ||
    docs[0]?.document_id;
  useEffect(() => {
    if (!selected || tasks) return;
    const controller = new AbortController();
    set(undefined);
    fail("");
    choose(0);
    const params = new URLSearchParams({ document_id: selected });
    if (previous) params.set("previous", previous);
    fetch(getApiBase() + "/insights?" + params, {
      cache: "no-store",
      signal: controller.signal,
      headers: { "X-Folio-Workspace": session.id },
    })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw Error(body.detail || "Analysis unavailable.");
        if (!controller.signal.aborted) {
          if (body.file === "sample-operations.csv") {
            const match = body.series.findIndex(
              (s: Series) => s.name === "On-time delivery",
            );
            if (match !== -1) choose(match);
          }
          set(body);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message);
      });
    return () => controller.abort();
  }, [selected, previous, tasks, session.id]);
  const names = new Set<string>(),
    duplicates = new Set<string>();
  for (const d of docs) {
    if (names.has(d.file_name)) duplicates.add(d.file_name);
    names.add(d.file_name);
  }
  const options = docs.map((d) => (
    <option key={d.document_id} value={d.document_id}>
      {d.file_name}
      {duplicates.has(d.file_name)
        ? " · " + new Date(d.indexed_at).toLocaleString()
        : ""}
    </option>
  ));
  return (
    <div className="review-wrap">
      <section className="review">
        <header className="review-line">
          <div>
            <span className="eyebrow">{session.name}</span>
            <h1>{tasks ? "Follow-ups" : "Report insights"}</h1>
          </div>
          {!tasks && session.role !== "viewer" && (
            <div className="brief-tools">
              <button
                title="Add two spreadsheets and sample service terms"
                disabled={loadingDemo}
                onClick={loadDemo}
              >
                {loadingDemo ? "Loading…" : "Add sample reports"}
              </button>
              <button className="quiet-action" onClick={open}>
                <UploadCloud size={17} />
                Upload report
              </button>
            </div>
          )}
        </header>
        {tasks ? (
          <Tracker session={session} read={read} />
        ) : !docs.length ? (
          <section className="report-box">
            <h3>Start with a report</h3>
            <p>
              Upload an assignment for a checklist, meeting notes for decisions
              and deadlines, or a spreadsheet for trends. Add a second version
              to see what changed.
            </p>
            <a href="/sample-operations.csv" download>
              Download a sample CSV
            </a>
          </section>
        ) : (
          <>
            <div className="report-picks">
              <label>
                Current report
                <select
                  value={selected}
                  onChange={(e) => {
                    onSelection(e.target.value);
                  }}
                >
                  {options}
                </select>
              </label>
              <label>
                Compare with
                <select
                  value={previous}
                  onChange={(e) => compare(e.target.value)}
                >
                  <option value="">Choose earlier version</option>
                  {options.filter((o) => o.props.value !== selected)}
                </select>
              </label>
            </div>
            {!data ? (
              <p role="status">
                {error || "Finding key points and source references…"}
              </p>
            ) : (
              <>
                {(data.series.length > 0 || data.commitments.length > 0) && (
                  <Commitments
                    key={"check" + selected}
                    other={policy}
                    setOther={setPolicy}
                    duplicates={duplicates}
                    current={selected!}
                    docs={docs}
                    library={session.id}
                    isPolicy={!data.series.length}
                    read={read}
                    assign={assign}
                  />
                )}
                <Findings
                  key={selected}
                  brief={data.brief}
                  file={data.file}
                  unit={data.unit}
                  read={read}
                  assign={assign}
                  storageKey={[
                    "folio.checks",
                    session.id,
                    selected,
                    docs.find((d) => d.document_id === selected)?.indexed_at,
                  ].join(":")}
                  chart={(index) => {
                    choose(index);
                    document
                      .querySelector(".metric-picker")
                      ?.scrollIntoView({ block: "center", behavior: "smooth" });
                  }}
                />
                {targetError && <p role="alert">{targetError}</p>}
                {data.series.map((s, i) => {
                  const target = findTarget(rules, s);
                  if (!target) return null;
                  const count = s.points.filter((p) =>
                    missed(p.value, target),
                  ).length;
                  return (
                    <button
                      key={i}
                      className={
                        count ? "alert-strip" : "alert-strip on-target"
                      }
                      onClick={() => {
                        choose(i);
                        document
                          .querySelector(".metric-picker")
                          ?.scrollIntoView({ block: "center" });
                      }}
                    >
                      {s.name} · {count} of {s.points.length}{" "}
                      {directionLabel(target)} <ChevronRight size={16} />
                    </button>
                  );
                })}
                {data.limited && (
                  <p>
                    Briefs use up to 500,000 text characters, 80 tasks, 1,500
                    rows for category counts and 24 numeric fields. Revision
                    checks compare the first 1,500 extracted lines, up to 480
                    characters each.
                  </p>
                )}
                {data.changes && (
                  <section className="report-box">
                    <h3>
                      <FileDiff size={19} /> {data.total_changes}{" "}
                      {data.matched_by ? "row" : "line"} changes
                    </h3>
                    <p>
                      Earlier → current ·{" "}
                      {data.matched_by
                        ? "Rows matched by " +
                          data.matched_by +
                          ". Only changed fields shown."
                        : "Positional comparison of extracted text. Check reordered rows and formatting in the source."}
                      Showing up to 100 changes.
                    </p>
                    {data.changes.map(({ before, after }, i) => (
                      <div className="difference" key={i}>
                        {[before, after].map((source, j) =>
                          source ? (
                            <button key={j} onClick={() => read(source.id)}>
                              <small>
                                {j ? "Current" : "Earlier"} · #{source.page} ↗
                              </small>
                              {source.text}
                            </button>
                          ) : (
                            <span key={j}>No matching line</span>
                          ),
                        )}
                        <button
                          aria-label="Assign change"
                          title="Assign change"
                          onClick={() =>
                            assign({
                              title:
                                "Check change in " +
                                data.file +
                                ": " +
                                (after || before)!.text,
                              sources: [before, after]
                                .filter(Boolean)
                                .map((s) => s!.id),
                            })
                          }
                        >
                          <ClipboardCheck size={18} />
                          Assign
                        </button>
                      </div>
                    ))}
                  </section>
                )}
                {data.series.length > 0 && (
                  <section className="report-box">
                    <label className="metric-picker">
                      Chart metric
                      <select
                        value={metric}
                        onChange={(e) => choose(Number(e.target.value))}
                      >
                        {data.series.map((s, i) => (
                          <option key={i} value={i}>
                            {s.name}
                            {s.unit ? " (" + s.unit + ")" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    {data.series[metric] && (
                      <Plot
                        session={session}
                        update={update}
                        rule={findTarget(rules, data.series[metric]!)}
                        key={
                          selected +
                          ":" +
                          metric +
                          JSON.stringify(
                            findTarget(rules, data.series[metric]!),
                          )
                        }
                        series={data.series[metric]!}
                        read={read}
                        assign={assign}
                      />
                    )}
                  </section>
                )}
              </>
            )}
          </>
        )}
        {assignment && (
          <Assign
            session={session}
            data={assignment}
            close={() => assign(null)}
            done={() => {
              assign(null);
              goTasks();
            }}
          />
        )}
      </section>
    </div>
  );
}
