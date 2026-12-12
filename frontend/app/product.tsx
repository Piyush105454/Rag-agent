"use client";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Menu,
  X,
  Copy,
  Check,
  Database,
  ScanText,
  Search,
  BookMarked,
} from "lucide-react";
import { Brand } from "./brand";

export function Navigation() {
  const [open, setOpen] = useState(false);
  return (
    <header className="mast">
      <nav className="shell">
        <Brand />
        <div
          className={open ? "links expanded" : "links"}
          onClick={() => setOpen(false)}
        >
          <a href="#demo">Product</a>
          <a href="#workflow">How it works</a>
          <a href="#connect">Integrations</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
          <a href="/chat?account=login">Sign in</a>
        </div>
        <a className="action" href="/chat?view=insights">
          Open workspace <ArrowUpRight size={16} />
        </a>
        <button
          aria-label="Menu"
          aria-expanded={open}
          className="menu-switch"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </nav>
    </header>
  );
}

export function Technology() {
  const [mode, setMode] = useState("Checking connection");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    fetch("/api/backend/health", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) =>
        setMode(
          data.local_search_only
            ? "Local search online"
            : data.embed_model_loaded
              ? "Embedding model loaded"
              : "Model unavailable",
        ),
      )
      .catch(() => setMode("API unavailable"));
  }, []);
  const [endpoint, setEndpoint] = useState("/api/backend/mcp");
  useEffect(() => setEndpoint(location.origin + "/api/backend/mcp"), []);
  return (
    <section className="technology" id="workflow">
      <div className="shell">
        <div className="section-heading">
          <div>
            <span className="eyebrow">How it works</span>
            <h2>Inside your library.</h2>
          </div>
          <span className="mode">
            <i className={mode.includes("unavailable") ? "off" : ""} />
            {mode}
          </span>
        </div>
        <div className="steps">
          {(
            [
              [
                ScanText,
                "Read",
                "Folio extracts text from PDFs and slides, then divides it into passages that keep their page numbers.",
                "pypdf · python-pptx",
              ],
              [
                Database,
                "Analyze",
                "Find deadlines in notes, turn assignments into checklists and check numeric commitments against a second file.",
                "Local analysis · PostgreSQL",
              ],
              [
                Search,
                "Retrieve",
                "Keyword search ranks matching passages. With AI configured, semantic search can also find related ideas.",
                "Full-text search · pgvector",
              ],
              [
                BookMarked,
                "Verify",
                "Open the cited passage, read the surrounding text, and save the evidence you want to keep.",
                "Page references · Notes",
              ],
            ] as const
          ).map(([Glyph, title, desc, tech], i) => {
            return (
              <article key={i}>
                <div>
                  <Glyph size={24} />
                  <span>0{i + 1}</span>
                </div>
                <h3>{title}</h3>
                <p>{desc}</p>
                <small>{tech}</small>
              </article>
            );
          })}
        </div>
        <div id="connect" className="connect">
          <div>
            <span className="eyebrow">MCP integration</span>
            <h2>
              Bring your sources
              <br />
              to your AI tools.
            </h2>
            <p>
              Open MCP &amp; API in your workspace to create a read-only library
              key. Connect a dashboard or MCP client to search that library and
              check report metrics.
            </p>
          </div>
          <div className="terminal">
            <div>
              <span>Folio MCP server</span>
              <span>Streamable HTTP</span>
            </div>
            <code>{endpoint}</code>
            <code>01 &nbsp; list_documents()</code>
            <code>02 &nbsp; search_documents(question)</code>
            <code>03 &nbsp; document_metrics(document_id)</code>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(endpoint);
                setCopied(true);
              }}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? "Copied" : "Copy endpoint"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
