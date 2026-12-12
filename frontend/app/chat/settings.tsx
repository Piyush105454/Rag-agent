"use client";
import { useEffect, useState } from "react";
import {
  Users,
  Building2,
  ArrowRight,
  Plus,
  KeyRound,
  Copy,
  Crown,
  LockKeyhole,
} from "lucide-react";
import { accountRequest, type Session } from "@/hooks/useAuth";
import { JoinTeam, InviteTeam } from "./invitations";
import CheckoutButton from "../checkout-button";
import UpiButton from "../upi-button";
import { getApiBase } from "@/lib/api";

export type Tool = "spaces" | "connect" | "upgrade";
type Person = { username: string; role: string };
type Key = { name: string; id: string; expires: string };
type Props = {
  session: Session;
  tool: Tool;
  pro: boolean;
  activated: () => void;
};
export type Plan = {
  amount?: number;
  key?: string;
  upi?: boolean;
  cycles: number;
  stripe: boolean;
};
function CopyText({ value }: { value: string }) {
  const [text, set] = useState("Copy");
  return (
    <div className="copy-box">
      <code>{value}</code>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            set("Copied");
          } catch {
            set("Select text to copy");
          }
        }}
      >
        <Copy size={14} />
        {text}
      </button>
    </div>
  );
}
function Billing({ pro, activated }: { pro: boolean; activated: () => void }) {
  const [plan, set] = useState<Plan>();
  useEffect(() => {
    fetch("/api/plan", { cache: "no-store" })
      .then((r) => r.json())
      .then(set)
      .catch(() => set({ cycles: 0, stripe: false }));
  }, []);
  const price = plan?.amount
    ? new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: plan.amount % 100 ? 2 : 0,
      }).format(plan.amount / 100)
    : "";
  return (
    <section className="report-box billing-box">
      <Crown color="#5742e8" size={26} />
      <h2>{pro ? "Pro is active" : "Folio Pro"}</h2>
      <p>
        Upload a batch of reports together. Export a complete conversation or
        download your evidence brief with notes and citations.
      </p>
      {pro ? (
        <p>Pro is enabled in this browser.</p>
      ) : !plan ? (
        <p>Loading checkout…</p>
      ) : (
        <>
          <h3>{price || (plan.stripe ? "$19" : "Checkout unavailable")}</h3>
          {plan.key && plan.amount && (
            <CheckoutButton
              keyId={plan.key}
              amount={plan.amount}
              price={price}
              onPaid={activated}
            />
          )}
          {plan.upi && plan.amount && (
            <UpiButton
              amount={plan.amount}
              price={price}
              cycles={plan.cycles}
            />
          )}
          {plan.stripe && (
            <form action="/api/checkout" method="post">
              <button className="star-action">
                Stripe · $19/month <ArrowRight size={16} />
              </button>
            </form>
          )}
          <p>
            This preview checks Pro access in this browser. A pass does not
            upgrade a whole team.
          </p>
        </>
      )}
    </section>
  );
}
export default function Settings({ session, tool, pro, activated }: Props) {
  const [name, rename] = useState(""),
    [kind, choose] = useState("team"),
    [person, setPerson] = useState(""),
    [role, setRole] = useState("viewer"),
    [parent, setParent] = useState("");
  const [members, setMembers] = useState<Person[]>([]),
    [keys, setKeys] = useState<Key[]>([]),
    [token, setToken] = useState(""),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  const api =
    typeof location === "undefined"
      ? ""
      : new URL(getApiBase(), location.origin).href;
  const owner = session.role === "owner";
  async function run(path?: string, body?: object) {
    setBusy(true);
    fail("");
    try {
      if (path) {
        const result = await accountRequest(path, body, session.id);
        if (path === "spaces") {
          location.assign("/chat?space=" + result.id);
          return;
        }
        if (path === "keys") setToken(result.token);
        if (path === "revoke") setToken("");
        setPerson("");
        rename("");
      }
      if (tool === "connect" && owner)
        setKeys(await accountRequest("keys", undefined, session.id));
      if (tool === "spaces")
        setMembers(await accountRequest("members", undefined, session.id));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (session.username && tool !== "upgrade") void run();
  }, [session.id, tool]);
  return (
    <div className="review-wrap">
      <section className="review settings-view">
        <span className="eyebrow">{session.name}</span>
        <h1>
          {tool === "spaces"
            ? "Workspaces"
            : tool === "connect"
              ? "MCP & API"
              : "Upgrade"}
        </h1>
        {error && <p role="alert">{error}</p>}
        {tool === "spaces" && (
          <>
            <JoinTeam session={session} />
            {session.space && owner && (
              <InviteTeam
                session={session}
                copy={(value) => <CopyText key={value} value={value} />}
              />
            )}
          </>
        )}
        {tool === "upgrade" ? (
          <Billing pro={pro} activated={activated} />
        ) : !session.username ? (
          <section className="report-box">
            <LockKeyhole size={25} />
            <h3>
              {tool === "spaces"
                ? "Create a team or company library"
                : "Connect Folio to other tools"}
            </h3>
            <p>
              {tool === "spaces"
                ? "Organize private files, company reports and internal team documents in separate libraries."
                : "Create revocable, read-only API keys for an MCP client or another application. Each key can access only the selected library."}
            </p>
            <a className="star-action" href="/chat?account=signup">
              Create account
            </a>
            <a href="/chat?account=login">Sign in</a>
          </section>
        ) : tool === "spaces" ? (
          <>
            <section className="report-box">
              <h3>Switch library</h3>
              <p>
                Each library has separate files, insights and follow-ups. Your
                saved brief is personal in each one.
              </p>
              <a
                href="/chat"
                className="space-item"
                aria-current={!session.space}
              >
                <LockKeyhole size={17} />
                Personal <span>Only you</span>
              </a>
              {session.spaces.map((s) => (
                <a
                  className="space-item"
                  key={s.id}
                  href={"/chat?space=" + s.id}
                  aria-current={s.id === session.space}
                >
                  {s.kind === "organization" ? (
                    <Building2 size={18} />
                  ) : (
                    <Users size={18} />
                  )}
                  {s.parent ? s.parent + " / " : ""}
                  {s.name}
                  <span>{s.role}</span>
                </a>
              ))}
            </section>
            {session.space && (
              <section className="report-box">
                <h3>{session.name} members</h3>
                <p>
                  Editors upload reports and manage follow-ups. Viewers can
                  read, search and save their own evidence.
                </p>
                {members.map((m) => (
                  <div className="space-item" key={m.username}>
                    @{m.username}
                    <span>{m.role}</span>
                    {owner && m.role !== "owner" && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          if (
                            confirm(
                              "Remove this member and their saved brief from this space and its child teams?",
                            )
                          )
                            void run("members", {
                              username: m.username,
                              role: "remove",
                            });
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                {owner && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run("members", { username: person, role });
                    }}
                  >
                    <label>
                      Registered username
                      <input
                        required
                        value={person}
                        placeholder="Colleague’s Folio username"
                        onChange={(e) => setPerson(e.target.value)}
                      />
                    </label>
                    <label>
                      Role
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                      >
                        <option value="viewer">Viewer</option>
                        <option value="editor">Editor</option>
                      </select>
                    </label>
                    <button className="star-action" disabled={busy}>
                      Add or update member
                    </button>
                  </form>
                )}
              </section>
            )}
            <section className="report-box">
              <h3>Create a workspace</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run("spaces", {
                    name,
                    kind,
                    parent: kind === "team" && parent ? parent : null,
                  });
                }}
              >
                <label>
                  Type
                  <select
                    aria-label="Space type"
                    value={kind}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="team">Team</option>
                    <option value="organization">Organization</option>
                  </select>
                </label>
                {kind === "team" && (
                  <label>
                    Organization
                    <select
                      value={parent}
                      onChange={(e) => setParent(e.target.value)}
                    >
                      <option value="">Independent team</option>
                      {session.spaces
                        .filter(
                          (s) =>
                            s.kind === "organization" && s.role === "owner",
                        )
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <label>
                  Workspace name
                  <input
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                    placeholder="Operations"
                  />
                </label>
                <button className="star-action" disabled={busy}>
                  <Plus size={17} />
                  Create space
                </button>
              </form>
            </section>
          </>
        ) : (
          <>
            <section className="report-box">
              <h3>
                <KeyRound size={18} />
                Library keys
              </h3>
              <p>
                Each key grants 30 days of read-only access to all documents,
                searches and report metrics in {session.name}. Treat it like a
                password. Share only with trusted clients.
              </p>
              {owner ? (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run("keys", { name });
                    }}
                  >
                    <label>
                      Integration name
                      <input
                        required
                        maxLength={80}
                        value={name}
                        onChange={(e) => rename(e.target.value)}
                        placeholder="Reporting dashboard"
                      />
                    </label>
                    <button disabled={busy} className="star-action">
                      Generate key
                    </button>
                  </form>
                  {token && (
                    <>
                      <p>Copy now. The key is shown once.</p>
                      <CopyText value={token} />
                      <button onClick={() => setToken("")}>Hide key</button>
                    </>
                  )}
                  {keys.map((k) => (
                    <div key={k.id} className="space-item">
                      {k.name}
                      <span>
                        Expires {new Date(k.expires).toLocaleDateString()}
                      </span>
                      <button
                        disabled={busy}
                        onClick={() => run("revoke", { id: k.id })}
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </>
              ) : (
                <p>Ask the workspace owner to manage keys.</p>
              )}
            </section>
            <section className="report-box">
              <h3>MCP plugin</h3>
              <p>
                Choose Streamable HTTP in your MCP client. Set the Authorization
                header to Bearer followed by your key. Available tools include
                list_documents, search_documents and document_metrics.
              </p>
              <CopyText value={api + "/mcp"} />
              <p>Example configuration for clients supporting custom headers</p>
              <CopyText
                value={JSON.stringify(
                  {
                    mcpServers: {
                      folio: {
                        type: "http",
                        url: api + "/mcp",
                        headers: { Authorization: "Bearer YOUR_KEY" },
                      },
                    },
                  },
                  null,
                  2,
                )}
              />
            </section>
            <section className="report-box">
              <h3>REST API</h3>
              <p>
                Use the same authorization header. GET /v1/documents lists IDs.
                GET /v1/insights/&#123;id&#125; returns chart data.
              </p>
              <CopyText
                value={
                  'curl "' +
                  api +
                  '/v1/search" -H "Authorization: Bearer $FOLIO_KEY" -H "Content-Type: application/json" -d \'{"question":"delivery"}\''
                }
              />
              <p>
                The Cloud preview requires owner access. Use your deployed
                server URL for external users and plugins.
              </p>
            </section>
          </>
        )}
      </section>
    </div>
  );
}
