"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  X,
  LockKeyhole,
  LogOut,
  UserRound,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  accountChanged,
  accountRequest,
  type Workspace,
} from "@/hooks/useAuth";
import { Brand } from "../brand";

export default function Account({
  session,
  blocked,
}: {
  session: Workspace;
  blocked: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  function open() {
    dialog.current?.showModal();
    dialog.current?.querySelector("input")?.focus();
  }
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reveal, setReveal] = useState(false);
  const [name, setName] = useState("");
  const [kind, choose] = useState("personal"),
    [spaceName, rename] = useState("");
  const [password, setPassword] = useState("");
  useEffect(() => {
    const url = new URL(location.href);
    const intent = url.searchParams.get("account");
    if (!intent) return;
    url.searchParams.delete("account");
    history.replaceState(history.state, "", url);
    if (!session.username) {
      setRegister(intent === "signup");
      open();
    }
  }, [session.username]);
  async function submit() {
    if (busy || blocked) return;
    setBusy(true);
    setError("");
    try {
      const result = session.username
        ? await accountRequest("logout", {})
        : await accountRequest(register ? "register" : "login", {
            kind,
            spaceName,
            username: name.trim(),
            password,
          });
      accountChanged(result.created?.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in.");
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="profile-control"
        aria-label={session.username ? "Your account" : "Sign in"}
        onClick={() => {
          setError("");
          open();
        }}
      >
        {session.username ? (
          <span>{session.username[0]?.toUpperCase()}</span>
        ) : (
          <UserRound size={16} />
        )}
        <strong>{session.username || "Sign in"}</strong>
      </button>
      <dialog
        aria-label="Folio account"
        ref={dialog}
        className="account-sheet"
        onClose={() => {
          setPassword("");
          setReveal(false);
        }}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="account-head">
          <Brand />
          <button
            aria-label="Close account"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </button>
        </div>
        {session.username ? (
          <>
            <h2>{session.username}</h2>
            <p>
              <LockKeyhole size={15} /> Folio account
            </p>
            <p>
              Your files and evidence brief stay in your account. Signing out
              returns you to the shared demo. Chat messages last until you leave
              this page.
            </p>
            <button
              className="quiet-action"
              disabled={busy || blocked}
              onClick={submit}
            >
              <LogOut size={16} />
              Sign out
            </button>
            {blocked && <p>Finish uploading or saving before signing out.</p>}
          </>
        ) : (
          <>
            <h2>{register ? "Create your workspace" : "Welcome back"}</h2>
            <p>
              {register
                ? "Keep your files separate and save your research across devices. Shared demo files stay in the demo."
                : "Sign in to open your library and saved evidence."}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {register && (
                <>
                  <div className="signup-types">
                    {["personal", "team", "organization"].map((value) => (
                      <button
                        type="button"
                        aria-pressed={value === kind}
                        key={value}
                        onClick={() => choose(value)}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                  {kind !== "personal" && (
                    <label>
                      {kind === "team" ? "Team" : "Organization"} name
                      <input
                        required
                        maxLength={80}
                        value={spaceName}
                        onChange={(e) => rename(e.target.value)}
                      />
                    </label>
                  )}
                </>
              )}
              <label>
                Username
                <input
                  autoComplete="username"
                  required
                  minLength={3}
                  maxLength={32}
                  placeholder="Your username"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Password
                <span>
                  <input
                    autoComplete={
                      register ? "new-password" : "current-password"
                    }
                    type={reveal ? "text" : "password"}
                    required
                    minLength={12}
                    maxLength={128}
                    placeholder="At least 12 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={reveal ? "Hide password" : "Show password"}
                    onClick={() => setReveal(!reveal)}
                  >
                    {reveal ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </label>
              {register && (
                <small>
                  Choose a unique password and keep it safe. Password recovery
                  is unavailable in this preview.
                </small>
              )}
              <button className="star-action" disabled={busy || blocked}>
                {busy
                  ? "Please wait…"
                  : register
                    ? "Create account"
                    : "Sign in"}
                <ArrowRight size={16} />
              </button>
            </form>
            <div className="account-toggle">
              {register ? "Already registered?" : "New to Folio?"}{" "}
              <button
                disabled={busy}
                onClick={() => {
                  setRegister(!register);
                  setPassword("");
                  setReveal(false);
                  setError("");
                }}
              >
                {register ? "Sign in" : "Create account"}
              </button>
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
