import { hasPro } from "../billing";
import type { Message, Source } from "@/lib/types";

type Evidence = Source & { note: string };

function brief(notes: Evidence[], title?: string) {
  return [
    "# " + (title?.trim() || "Folio · Evidence brief"),
    ...notes.map((item, i) =>
      [
        "## " + (i + 1) + ". " + item.file + " · p. " + item.page,
        "> " + item.excerpt?.replaceAll("\n", "\n> "),
        item.note ? "**Note**\n\n" + item.note : "",
      ].join("\n\n"),
    ),
  ].join("\n\n");
}

export async function POST(request: Request) {
  if (!(await hasPro().catch(() => false)))
    return new Response("Pro required", { status: 403 });
  const data = await request.json().catch(() => null);
  const isBrief = Array.isArray(data?.notes);
  if (
    isBrief
      ? (data.title !== undefined &&
          (typeof data.title !== "string" ||
            data.title.length > 140 ||
            /[\r\n]/.test(data.title))) ||
        !data.notes.length ||
        !data.notes.every(
          (n: Evidence) =>
            typeof n?.file === "string" &&
            typeof n.excerpt === "string" &&
            typeof n.note === "string" &&
            Number.isInteger(n.page),
        )
      : !Array.isArray(data) ||
        !data.every(
          (m) =>
            typeof m?.content === "string" &&
            (!m.sources ||
              (Array.isArray(m.sources) &&
                m.sources.every(
                  (s: Source) =>
                    typeof s?.file === "string" && Number.isInteger(s.page),
                ))),
        )
  )
    return new Response("Invalid export", { status: 400 });
  const md = isBrief
    ? brief(data.notes, data.title)
    : (data as Message[])
        .map((m) =>
          [
            "## " + (m.role === "user" ? "Question" : "Folio"),
            m.content,
            ...(m.sources || []).map((s) => "- " + s.file + " · p. " + s.page),
          ].join("\n\n"),
        )
        .join("\n\n");
  return new Response(md, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": isBrief
        ? "attachment; filename=folio-brief.md"
        : "attachment; filename=folio.md",
    },
  });
}
