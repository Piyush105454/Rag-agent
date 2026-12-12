"use client";

import { useEffect, useState } from "react";
import { getApiBase } from "@/lib/api";
import type { Note } from "@/app/chat/reader";

export type Workspace = { id: string; username: string | null };
export type Brief = { title: string; notes: Note[]; revision: number };
type Space = {
  id: string;
  name: string;
  kind: string;
  role: string;
  parent: string | null;
  parent_id: string | null;
};
export type Session = Workspace & {
  brief: Brief;
  space?: string;
  name: string;
  role: string;
  spaces: Space[];
};

export async function accountRequest(
  path: string,
  body?: object,
  workspace?: string,
) {
  const res = await fetch(getApiBase() + "/auth/" + path, {
    method: body ? (path === "brief" ? "PUT" : "POST") : "GET",
    cache: "no-store",
    headers: {
      "X-Folio-Client": "web",
      ...(workspace ? { "X-Folio-Workspace": workspace } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data)
    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : "Workspace unavailable. Please try again.",
    );
  return data;
}

let changing = false;
export function accountChanged(space?: string) {
  changing = true;
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel("folio.auth");
    channel.postMessage("changed");
    channel.close();
  }
  if (/^#invite=join_[a-zA-Z0-9_-]{43}$/.test(location.hash)) {
    history.replaceState(
      history.state,
      "",
      "/chat?view=spaces" + location.hash,
    );
    // The URL can already match after the account dialog removes its query.
    location.reload();
    return;
  }
  location.replace(
    space && typeof space === "string" ? "/chat?space=" + space : "/chat",
  );
}

function guestNotes(): Brief {
  try {
    const notes = JSON.parse(sessionStorage.getItem("folio.notes") || "[]");
    return {
      notes: Array.isArray(notes) ? notes : [],
      title: sessionStorage.getItem("folio.briefTitle") || "",
      revision: 0,
    };
  } catch {
    return { title: "", notes: [], revision: 0 };
  }
}

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const reload = () => location.reload();
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) reload();
    };
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel("folio.auth");
    if (channel)
      channel.onmessage = () => {
        if (!changing) location.replace("/chat");
      };
    window.addEventListener("pageshow", restore);
    async function load() {
      const user: Workspace = await accountRequest("session");
      const spaces: Space[] = user.username
        ? await accountRequest("spaces", undefined, user.id)
        : [];
      const target = new URL(location.href).searchParams.get("space");
      const selected = spaces.find((s) => s.id === target);
      if (target && !selected)
        throw Error(
          "This library is unavailable. Return to your personal workspace.",
        );
      const id = selected ? user.id + ":" + selected.id : user.id;
      const brief: Brief = user.username
        ? await accountRequest("brief", undefined, id)
        : guestNotes();
      if (active)
        setSession({
          ...user,
          id,
          brief,
          spaces,
          space: selected?.id,
          name: selected?.name || (user.username ? "Personal" : "Shared demo"),
          role: selected?.role || "owner",
        });
    }
    load().catch((e) => {
      if (active) setError(e.message);
    });
    return () => {
      active = false;
      channel?.close();
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  return { session, error };
}
