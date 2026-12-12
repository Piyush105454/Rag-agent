"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  BarChart3,
  ClipboardCheck,
  Users,
  UserPlus,
  ChevronDown,
  FileText,
  Bookmark,
  Cable,
  Crown,
  SquarePen,
  ArrowUpRight,
  ChevronRight,
  PanelLeft,
  Presentation,
  FileCode2,
  Library,
  Plus,
  RotateCw,
  Search,
  UploadCloud,
  X,
} from "lucide-react";
import { useStreamingQuery } from "@/hooks/useStreamingQuery";
import Account from "./account";
import { useBrief } from "@/hooks/useBrief";
import {
  useAuth,
  accountRequest,
  accountChanged,
  type Session,
} from "@/hooks/useAuth";
import { getDocuments, uploadDocument } from "@/lib/api";
import Reader, { type Panel } from "./reader";
import { Brand } from "../brand";
import "./workspace.css";
import "./business.css";
import Review from "./review";
import Settings, { type Tool } from "./settings";
type View = Tool | "insights" | "actions" | "search";
import type { Document, Source } from "@/lib/types";
import InputBar from "@/components/InputBar";
import ChatWindow from "@/components/ChatWindow";

const groups = ["general", "engineering", "sales", "product"];

function FileIcon({ name }: { name: string }) {
  const ext = name.split(".").pop()?.toLowerCase();
  const Icon =
    ext === "pptx" ? Presentation : ext === "md" ? FileCode2 : FileText;
  return (
    <span className={"file-icon " + ext}>
      <Icon size={18} />
    </span>
  );
}

export default function ChatPage() {
  const { session, error } = useAuth();
  if (error)
    return (
      <main className="loading-workspace">
        <Brand />
        <p role="alert">{error}</p>
        <a href="/chat">Open my workspace</a>
        <button className="quiet-action" onClick={() => location.reload()}>
          Retry
        </button>
        <button
          className="star-action"
          onClick={() =>
            accountRequest("logout", {})
              .then(accountChanged)
              .catch(() => location.reload())
          }
        >
          Return to demo
        </button>
      </main>
    );
  if (!session)
    return (
      <main className="loading-workspace">
        <Brand />
        <p role="status">Opening workspace…</p>
      </main>
    );
  return <WorkspacePage session={session} />;
}

function WorkspacePage({ session }: { session: Session }) {
  const workspace = session.id;
  const [view, show] = useState<View>("search");
  const [report, setReport] = useState("");
  const [earlier, setEarlier] = useState("");
  const [policy, setPolicy] = useState("");
  const [loadingDemo, loading] = useState(false);
  async function loadDemo() {
    loading(true);
    setNotice("");
    try {
      const ids: string[] = [];
      for (const filename of [
        "sample-operations-earlier.csv",
        "sample-operations.csv",
        "sample-service-terms.txt",
      ]) {
        const response = await fetch("/" + filename);
        if (!response.ok) throw Error("Sample unavailable");
        const file = new File([await response.blob()], filename, {
          type: filename.endsWith(".txt") ? "text/plain" : "text/csv",
        });
        const result = await uploadDocument(file, "general", workspace);
        ids.push(result.document_id);
      }
      await refresh();
      setReport(ids[1]!);
      setEarlier(ids[0]!);
      setPolicy(ids[2]!);
      bump((v) => v + 1);
    } catch {
      setNotice("Unable to load sample files. Refresh and retry.");
    } finally {
      loading(false);
    }
  }
  const [reportVersion, bump] = useState(0);
  const viewer = session.role === "viewer";
  function navigate(next: View) {
    show(next);
    setMobile(false);
    setNotice("");
  }
  useEffect(() => {
    const route = new URL(location.href).searchParams.get("view");
    if (
      route &&
      ["insights", "upgrade", "spaces", "connect", "actions"].includes(route)
    )
      show(route as View);
  }, []);
  const { messages, sendQuery, isStreaming, clearMessages } =
    useStreamingQuery();
  const [docs, setDocs] = useState<Document[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [research, setResearch] = useState(false);
  const [scope, setScope] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const { notes, setNotes, title, setTitle, status, dirty, retry } =
    useBrief(session);
  const [filter, setFilter] = useState("");
  const [group, setGroup] = useState("");
  const [destination, setDestination] = useState("general");
  const [mobile, setMobile] = useState(false);
  const [local, setLocal] = useState<boolean | null>();
  const [pro, setPro] = useState(false);
  const [error, setError] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState("");
  const [notice, setNotice] = useState("");
  const [uploadError, setUploadError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const refresh = useCallback(async () => {
    setDocsLoading(true);
    try {
      setDocs(await getDocuments(workspace));
      setError("");
    } catch {
      setError("Library unavailable. Check your connection and refresh.");
    } finally {
      setDocsLoading(false);
    }
  }, [workspace]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const url = new URL(location.href);
    if (!viewer && url.searchParams.has("upload")) {
      dialog.current?.showModal();
      url.searchParams.delete("upload");
      history.replaceState(history.state, "", url);
    }
    fetch("/api/backend/health")
      .then((r) => r.json())
      .then((d) =>
        setLocal(
          typeof d.local_search_only === "boolean" ? d.local_search_only : null,
        ),
      )
      .catch(() => setLocal(null));
    fetch("/api/plan")
      .then((r) => r.json())
      .then((d) => setPro(d.pro))
      .catch(() => setPro(false));
  }, []);

  function choose(list: FileList | null) {
    if (viewer) return;
    if (!list?.length || progress) return;
    const selected = Array.from(list);
    setFiles([]);
    if (!pro && selected.length > 1)
      return setUploadError(
        "Choose one file at a time or upgrade to Pro for batches.",
      );
    if (
      selected.some(
        (f) =>
          !/[.](pdf|pptx|txt|md|csv|tsv|xlsx|docx|json)$/i.test(f.name) ||
          !f.size,
      )
    )
      return setUploadError(
        "Choose a supported, non-empty document or spreadsheet.",
      );
    setFiles(selected);
    setUploadError("");
  }

  async function indexFiles() {
    setUploadError("");
    let reused = 0;
    try {
      for (const [i, file] of files.entries()) {
        setProgress(
          "Reading " + (i + 1) + " of " + files.length + " · " + file.name,
        );
        const result = await uploadDocument(file, destination, workspace);
        setEarlier("");
        setPolicy("");
        setReport(result.document_id);
        bump((n) => n + 1);
        if (result.reused) reused++;
        setFiles((remaining) => remaining.slice(1));
      }
      navigate("insights");
      setNotice(
        files.length +
          " ready for review" +
          (reused ? " · " + reused + " already in your library" : ""),
      );
      dialog.current?.close();
      setMobile(false);
      setFilter("");
      setGroup("");
      setScope("");
    } catch (e) {
      setUploadError(
        e instanceof Error ? e.message : "Upload failed. Try again.",
      );
    } finally {
      setProgress("");
      await refresh();
    }
  }

  async function download(brief = false) {
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        body: JSON.stringify(brief ? { notes, title } : messages),
      });
      if (!res.ok) throw Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await res.blob());
      link.download = brief ? "folio-brief.md" : "folio.md";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      setPanel(null);
      setNotice("Export unavailable. Check your subscription.");
    }
  }

  const visible = docs.filter(
    (d) =>
      (!group || group === d.access_group) &&
      d.file_name.toLowerCase().includes(filter.toLowerCase()),
  );
  const open = () => {
    if (viewer) {
      setNotice("Only owners and editors can upload reports.");
      return;
    }
    setUploadError("");
    dialog.current?.showModal();
  };
  const ask = (q: string) => {
    setNotice("");
    void sendQuery(q, workspace, scope || undefined, research);
  };
  const primary = "star-action";
  function save(source: Source) {
    if (
      session.username &&
      notes.length >= 100 &&
      !notes.some((n) => n.chunk_id === source.chunk_id)
    ) {
      setPanel(null);
      setNotice(
        "This brief holds 100 passages. Remove one before saving another.",
      );
      return;
    }
    setNotes((old) =>
      old.some((n) => n.chunk_id === source.chunk_id)
        ? old.filter((n) => n.chunk_id !== source.chunk_id)
        : [...old, { ...source, note: "" }],
    );
  }
  function read(id: string) {
    setMobile(false);
    setPanel({ kind: "document", id, position: 1 });
  }
  const evidence = () => {
    setMobile(false);
    setPanel({ kind: "evidence" });
  };
  const compose = (
    <InputBar
      docs={docs}
      scope={scope}
      setScope={setScope}
      research={research}
      setResearch={setResearch}
      onSend={ask}
      disabled={isStreaming}
      open={open}
    />
  );
  return (
    <div
      className="studio"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!progress && !panel && !dialog.current?.open) {
          open();
          choose(e.dataTransfer.files);
        }
      }}
    >
      {mobile && (
        <button
          className="scrim"
          aria-label="Close library"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={mobile ? "shelf mobile" : "shelf"}>
        <header>
          <Brand />
          <button aria-label="Close sidebar" onClick={() => setMobile(false)}>
            <X size={19} />
          </button>
        </header>
        <button className="space-switch" onClick={() => navigate("spaces")}>
          <Users size={16} />
          <span>{session.name}</span>
          <ChevronDown size={15} />
        </button>
        {!viewer && (
          <button className="star-action" onClick={open}>
            <Plus size={18} />
            Upload document
          </button>
        )}
        <button
          className="shelf-tab"
          disabled={isStreaming}
          onClick={() => {
            navigate("search");
            clearMessages();
            setScope("");
            setMobile(false);
            setNotice("");
          }}
        >
          <SquarePen size={17} />
          New chat
        </button>
        <button
          className="shelf-tab"
          aria-pressed={view === "insights"}
          onClick={() => navigate("insights")}
        >
          <BarChart3 size={17} />
          Report insights
        </button>
        <button
          className="shelf-tab"
          aria-pressed={view === "actions"}
          onClick={() => navigate("actions")}
        >
          <ClipboardCheck size={17} />
          Follow-ups
        </button>
        <button className="shelf-tab" onClick={evidence}>
          <Bookmark size={17} />
          Saved evidence <b>{notes.length}</b>
        </button>
        <div className="rule" />
        <div className="shelf-label">
          Library <span>{docs.length}</span>
          <button
            aria-label="Refresh library"
            disabled={docsLoading}
            onClick={refresh}
          >
            <RotateCw size={14} />
          </button>
        </div>
        <label className="shelf-filter">
          <Search size={15} />
          <input
            placeholder="Find a document"
            value={filter}
            type="search"
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter library"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
        >
          <option value="">All groups</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <div className="shelf-files">
          {error ||
            (!visible.length && (
              <p>
                {docsLoading
                  ? "Loading…"
                  : docs.length
                    ? "No matching files"
                    : "Add your first document"}
              </p>
            ))}
          {visible.map((d) => (
            <button
              key={d.document_id}
              title={d.file_name}
              onClick={() => {
                if (view === "insights") {
                  setReport(d.document_id);
                  setEarlier("");
                  setPolicy("");
                  bump((n) => n + 1);
                  setMobile(false);
                } else read(d.document_id);
              }}
              className={
                (view === "insights"
                  ? report || docs[0]?.document_id
                  : scope) === d.document_id
                  ? "active"
                  : ""
              }
            >
              <FileIcon name={d.file_name} />
              <span>
                <strong>{d.file_name}</strong>
                <small>
                  {d.access_group} ·{" "}
                  {new Date(d.indexed_at).toLocaleDateString()}
                </small>
              </span>
            </button>
          ))}
        </div>
        <button
          onClick={() => navigate("connect")}
          className="shelf-tab"
          aria-pressed={view === "connect"}
        >
          <Cable size={17} />
          MCP & API
        </button>
        <button onClick={() => navigate("upgrade")} className="upgrade">
          <Crown size={17} />
          {pro ? "Folio Pro" : "Upgrade to Pro"} <ChevronRight size={15} />
        </button>
      </aside>
      <main>
        <header className="desk-header">
          <button
            className="open-shelf"
            aria-label="Open library"
            onClick={() => setMobile(true)}
          >
            <PanelLeft size={19} />
          </button>
          <span className="crumb">
            <Library size={17} /> {session.name} <ChevronRight size={14} />
          </span>
          <strong>
            {view === "search"
              ? research
                ? "Research"
                : "Search"
              : {
                  insights: "Insights",
                  actions: "Follow-ups",
                  spaces: "Workspaces",
                  connect: "MCP & API",
                  upgrade: "Pro",
                }[view]}
          </strong>
          {view !== "search" && (
            <button
              aria-label="Back to search"
              className="back-search"
              onClick={() => navigate("search")}
            >
              <Search size={16} />
            </button>
          )}
          <span className={local === null ? "health offline" : "health"}>
            {local === null
              ? "Offline"
              : local === undefined
                ? "Connecting"
                : local
                  ? "Local index"
                  : "AI mode"}
          </span>
          <button
            aria-label="Saved evidence"
            className="panel-btn"
            onClick={evidence}
          >
            <Bookmark size={16} />
            <span>Evidence</span>
            {notes.length}
          </button>
          {session.role === "owner" && (
            <button
              className="panel-btn team-entry"
              aria-label={
                session.space ? "Invite teammates" : "Team workspaces"
              }
              onClick={() => navigate("spaces")}
            >
              <UserPlus size={16} />
              <span>{session.space ? "Invite" : "Teams"}</span>
            </button>
          )}
          <Account session={session} blocked={!!progress || dirty} />
          {view === "search" && messages.length > 0 && (
            <>
              {pro && (
                <button
                  onClick={() => download()}
                  disabled={isStreaming}
                  aria-label="Export Markdown"
                >
                  <Download size={18} />
                </button>
              )}
              <button
                title="New chat"
                disabled={isStreaming}
                onClick={clearMessages}
              >
                <SquarePen size={19} />
              </button>
            </>
          )}
        </header>
        {notice && (
          <div className="toast" role="status">
            {notice}
            <button aria-label="Dismiss notice" onClick={() => setNotice("")}>
              <X size={15} />
            </button>
          </div>
        )}
        {view === "insights" || view === "actions" ? (
          <Review
            key={view + reportVersion}
            initial={report}
            onSelection={(id) => {
              setReport(id);
              setEarlier("");
              setPolicy("");
            }}
            previous={earlier}
            compare={setEarlier}
            setPolicy={setPolicy}
            policy={policy}
            loadingDemo={loadingDemo}
            loadDemo={loadDemo}
            session={session}
            docs={docs}
            open={open}
            read={(id) => setPanel({ kind: "citation", id })}
            tasks={view === "actions"}
            goTasks={() => navigate("actions")}
          />
        ) : view !== "search" ? (
          <Settings
            key={view}
            session={session}
            tool={view}
            pro={pro}
            activated={() => setPro(true)}
          />
        ) : messages.length ? (
          <>
            <ChatWindow
              messages={messages}
              openSource={(id) => setPanel({ kind: "citation", id })}
              save={save}
              saved={notes.map((n) => n.chunk_id)}
            />
            <div className="dock">{compose}</div>
          </>
        ) : (
          <div className="start-screen">
            <section>
              <div className="tiny-art" aria-hidden />
              <h1>
                {research
                  ? "Compare your sources."
                  : "What do you want to find?"}
              </h1>
              <p>
                {research
                  ? "See up to eight passages, prioritizing different documents and pages."
                  : local || scope
                    ? "Search by keyword and open the exact passage."
                    : "Ask a question and follow the citations back to your files."}
              </p>
              {compose}
              <div className="quick-review">
                <button onClick={() => navigate("insights")}>
                  <BarChart3 size={15} />
                  Report insights
                </button>
                <button onClick={() => navigate("actions")}>
                  <ClipboardCheck size={15} />
                  Follow-ups
                </button>
              </div>
              {docs.length ? (
                <div className="recent">
                  <header>
                    <h2>Recent documents</h2>
                    <span>
                      {docs.length} {docs.length === 1 ? "file" : "files"}
                    </span>
                  </header>
                  <div>
                    {docs.slice(0, 3).map((doc) => (
                      <button
                        key={doc.document_id}
                        title={doc.file_name}
                        onClick={() => read(doc.document_id)}
                      >
                        <FileIcon name={doc.file_name} />
                        <span>
                          <strong>{doc.file_name}</strong>
                          <small>Open document</small>
                        </span>
                        <ArrowUpRight size={16} />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <button className="drop-hint" onClick={open}>
                  <UploadCloud size={21} />
                  Drop a file here or browse
                  <span>PDF · DOCX · XLSX · CSV · PPTX · more</span>
                </button>
              )}
            </section>
          </div>
        )}
        <div className="desk-foot">
          {session.username ? (
            <>
              {status}{" "}
              {dirty && status !== "Saving…" && (
                <button onClick={retry}>Retry save</button>
              )}
            </>
          ) : (
            <>
              Shared demo · Use sample files only ·{" "}
              <a href="/chat?account=signup">Create a workspace</a>
            </>
          )}
        </div>
      </main>
      {panel && (
        <Reader
          upgrade={() => {
            setPanel(null);
            navigate("upgrade");
          }}
          analyze={(id) => {
            setEarlier("");
            setPolicy("");
            setReport(id);
            bump((n) => n + 1);
            setPanel(null);
            navigate("insights");
          }}
          title={title}
          setTitle={setTitle}
          panel={panel}
          change={setPanel}
          focus={(id) => {
            navigate("search");
            setScope(id);
            setPanel(null);
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLTextAreaElement>(".composer textarea")
                ?.focus(),
            );
          }}
          notes={notes}
          save={save}
          annotate={(id, note) =>
            setNotes((old) =>
              old.map((n) => (n.chunk_id === id ? { ...n, note } : n)),
            )
          }
          pro={pro}
          download={() => download(true)}
          workspace={workspace}
          status={status}
          retry={retry}
          dirty={dirty}
        />
      )}
      <dialog
        ref={dialog}
        aria-label="Upload documents"
        onCancel={(e) => {
          if (progress) e.preventDefault();
        }}
        className="upload-sheet"
      >
        <div className="flex justify-between items-center">
          <h2 className="text-xl font-semibold">Add to library</h2>
          <button
            disabled={!!progress}
            aria-label="Close upload"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            choose(e.dataTransfer.files);
          }}
          className="block my-5 cursor-pointer text-center p-6 border border-dashed border-slate-300 rounded-xl focus-within:border-indigo-600"
        >
          <input
            type="file"
            className="sr-only"
            multiple={pro}
            disabled={!!progress}
            accept=".pdf,.pptx,.txt,.md,.csv,.tsv,.xlsx,.docx,.json"
            onChange={(e) => {
              choose(e.target.files);
              e.target.value = "";
            }}
          />
          <UploadCloud className="mx-auto text-indigo-700 mb-3" />
          {files.length
            ? files.map((f) => (
                <p className="truncate" key={f.name}>
                  {f.name} · {Math.ceil(f.size / 1024)} KB
                </p>
              ))
            : "Drop here or browse files"}
          <span className="block mt-2 text-slate-600 text-xs">
            PDF, Word, PowerPoint, Excel, CSV, TSV, JSON, TXT, MD · 25 MB each ·{" "}
            {pro ? "Batch uploads" : "One file at a time"}
          </span>
        </label>
        <label className="flex justify-between items-center mb-4">
          Library group
          <select
            disabled={!!progress}
            className="p-2 rounded-lg bg-slate-100"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
          >
            {groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <p className="text-xs text-slate-600 mb-4">
          {session.username
            ? session.name + " library · " + session.username
            : "Shared demo. Use sample files only. Sign in for a separate library."}
        </p>
        {uploadError && (
          <p role="alert" className="text-red-700 mb-3 break-words">
            {uploadError}
          </p>
        )}
        <button
          className={primary + " w-full break-all"}
          disabled={!files.length || !!progress}
          onClick={indexFiles}
        >
          {progress || "Upload and analyze"}
        </button>
      </dialog>
    </div>
  );
}
