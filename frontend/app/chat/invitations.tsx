"use client";
import { useEffect, useState } from "react";
import { Link2, UserPlus, Users } from "lucide-react";
import { accountRequest, type Session } from "@/hooks/useAuth";

type Pending = { id: string; expires: string; role: string };
type Preview = {
  name: string;
  role: string;
  space_id: string;
  parent?: string;
  expires: string;
};
function code(input: string) {
  return (
    input
      .trim()
      .split("#invite=")
      .pop()
      ?.match(/^join_[a-zA-Z0-9_-]{43}$/)?.[0] || ""
  );
}

export function JoinTeam({ session }: { session: Session }) {
  const [input, setInput] = useState(() =>
    location.hash.startsWith("#invite=") ? location.hash : "",
  );
  const [details, setDetails] = useState<Preview>();
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, start] = useState(!!input);
  const token = code(input);
  useEffect(() => {
    if (!active) return;
    if (!token) {
      fail("Paste the complete invitation link from a workspace owner.");
      return;
    }
    if (!session.username) return;
    let ready = true;
    setBusy(true);
    accountRequest("invites/preview", { token }, session.id)
      .then((data) => {
        if (ready) setDetails(data);
      })
      .catch((e) => {
        if (ready) fail(e.message);
      })
      .finally(() => {
        if (ready) setBusy(false);
      });
    return () => {
      ready = false;
    };
  }, [active, token, session.id]);
  function cancel() {
    if (location.hash.startsWith("#invite="))
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search,
      );
    setDetails(undefined);
    setInput("");
    start(false);
    fail("");
    setBusy(false);
  }
  async function accept() {
    setBusy(true);
    try {
      const joined = await accountRequest(
        "invites/accept",
        { token },
        session.id,
      );
      location.replace("/chat?space=" + joined.space_id + "&view=spaces");
    } catch (e) {
      fail((e as Error).message);
      setBusy(false);
    }
  }
  if (!active)
    return (
      <details className="report-box join-panel">
        <summary>
          <Link2 size={17} />
          Join with an invitation
        </summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start(true);
          }}
        >
          <label>
            Invitation link or code
            <input
              required
              value={input}
              autoComplete="off"
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste a link from your team"
            />
          </label>
          <button className="quiet-action">Review invitation</button>
        </form>
      </details>
    );
  return (
    <section className="report-box invitation">
      <h3>
        <Users size={19} />
        {details
          ? "Join " +
            (details.parent ? details.parent + " / " : "") +
            details.name
          : "Workspace invitation"}
      </h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : !session.username ? (
        <>
          <p>
            Sign in or create a personal account to check the workspace and role
            before joining.
          </p>
          <div className="brief-tools">
            <a
              className="star-action"
              href={"/chat?view=spaces&account=signup#invite=" + token}
            >
              Create account to join
            </a>
            <a href={"/chat?view=spaces&account=login#invite=" + token}>
              Sign in to join
            </a>
          </div>
        </>
      ) : details ? (
        <>
          <p>
            Join as @{session.username} with <b>{details.role}</b> access.{" "}
            {details.role === "editor"
              ? "You can read and upload files and manage follow-ups."
              : "You can search and read the library."}{" "}
            Members will see your username. Your personal files stay private.
          </p>
          <button className="star-action" disabled={busy} onClick={accept}>
            Accept invitation
          </button>
        </>
      ) : (
        <p role="status">Checking invitation…</p>
      )}
      <button className="invite-cancel" disabled={busy} onClick={cancel}>
        Dismiss invitation
      </button>
    </section>
  );
}

export function InviteTeam({
  session,
  copy,
}: {
  session: Session;
  copy: (value: string) => React.ReactNode;
}) {
  const [pending, setPending] = useState<Pending[]>([]);
  const [selected, choose] = useState("viewer");
  const [link, setLink] = useState<{ id: string; url: string }>();
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(true);
  const parent = session.spaces.find((s) => s.id === session.space)?.parent;
  async function refresh(action?: "new" | "revoke", id?: string) {
    setBusy(true);
    fail("");
    try {
      if (action === "new") {
        const result = await accountRequest(
          "invites",
          { role: selected },
          session.id,
        );
        setLink({
          id: result.id,
          url: location.origin + "/chat?view=spaces#invite=" + result.token,
        });
      } else if (action === "revoke") {
        await accountRequest("invites/revoke", { id }, session.id);
        if (link?.id === id) setLink(undefined);
      }
      const current: Pending[] = await accountRequest(
        "invites",
        undefined,
        session.id,
      );
      setPending(current);
      setLink((old) =>
        current.some((p) => p.id === old?.id) ? old : undefined,
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [session.id]);
  return (
    <section className="report-box invitation">
      <h3>
        <UserPlus size={19} />
        Invite to {session.name}
      </h3>
      <p>
        Anyone with the link can join once within seven days. Share each link
        privately with one person.{" "}
        {parent &&
          "Only existing members of " + parent + " can join this team."}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void refresh("new");
        }}
      >
        <label>
          Invitation role
          <select value={selected} onChange={(e) => choose(e.target.value)}>
            <option value="viewer">Viewer · Read and search</option>
            <option value="editor">Editor · Upload and manage work</option>
          </select>
        </label>
        <button className="star-action" disabled={busy}>
          <Link2 size={16} />
          Create invite link
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {link && (
        <>
          <small role="status">
            Copy this link now. You can revoke it below.
          </small>
          {copy(link.url)}
        </>
      )}
      <div className="review-line">
        <b>Pending invitations ({pending.length})</b>
        <button
          className="invite-cancel"
          disabled={busy}
          onClick={() => refresh()}
        >
          Refresh links
        </button>
      </div>
      {pending.map((p) => (
        <div className="space-item pending-invite" key={p.id}>
          {p.role} · {p.id.slice(0, 6)}
          {p.id === link?.id ? " · New" : ""}
          <span>Expires {new Date(p.expires).toLocaleDateString()}</span>
          <button disabled={busy} onClick={() => refresh("revoke", p.id)}>
            Revoke
          </button>
        </div>
      ))}
    </section>
  );
}
