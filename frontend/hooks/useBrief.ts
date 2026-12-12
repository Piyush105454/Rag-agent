"use client";

import { useEffect, useRef, useState } from "react";
import { accountRequest, type Session } from "./useAuth";

/** Serialize updates so fast edits cannot overwrite newer notes or edits in a second tab. */
export function useBrief(session: Session) {
  const [notes, setNotes] = useState(session.brief.notes);
  const [title, setTitle] = useState(session.brief.title);
  const [status, setStatus] = useState("");
  const [retry, setRetry] = useState(0);
  const revision = useRef(session.brief.revision);
  const persisted = useRef({
    notes: session.brief.notes,
    title: session.brief.title,
  });
  const saving = useRef(false);
  const [synced, setSynced] = useState(0);
  const dirty =
    persisted.current.notes !== notes || persisted.current.title !== title;
  useEffect(() => {
    if (!session.username) {
      try {
        sessionStorage.setItem("folio.notes", JSON.stringify(notes));
        sessionStorage.setItem("folio.briefTitle", title);
      } catch {
        setStatus("Tab storage unavailable. Notes will be lost on refresh.");
      }
      return;
    }
    if (saving.current) return;
    if (!dirty) {
      setStatus("Saved to your account");
      return;
    }
    setStatus("Saving…");
    const timer = setTimeout(async () => {
      saving.current = true;
      try {
        const result = await accountRequest(
          "brief",
          { notes, title, revision: revision.current },
          session.id,
        );
        revision.current = result.revision;
        persisted.current = { notes, title };
        setSynced((n) => n + 1);
      } catch (e) {
        setStatus(e instanceof Error ? e.message : "Could not save changes.");
      } finally {
        saving.current = false;
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [session, notes, title, dirty, synced, retry]);
  useEffect(() => {
    if (!dirty || !session.username) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, session.username]);
  return {
    notes,
    setNotes,
    title,
    setTitle,
    status,
    dirty: dirty && !!session.username,
    retry: () => setRetry((n) => n + 1),
  };
}
