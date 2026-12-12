"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, ClipboardCheck, FileCheck2 } from "lucide-react";
import { getApiBase } from "@/lib/api";
import type { Document } from "@/lib/types";

type ExceptionRow = {
  id: string;
  label: string;
  actual: string;
  gap: string;
  page: number;
};
type Check = {
  term: { id: string; page: number; text: string };
  reason?: string;
  checked: number;
  missed: number;
  field: string;
  exceptions: ExceptionRow[];
};
type Result = { checks: Check[]; unit: string; limited: boolean };
type Props = {
  current: string;
  library: string;
  docs: Document[];
  other: string;
  setOther: (id: string) => void;
  isPolicy: boolean;
  duplicates: Set<string>;
  read: (id: string) => void;
  assign: (task: { title: string; sources: string[] }) => void;
};

export default function Commitments({
  current,
  library,
  docs,
  other,
  setOther,
  isPolicy,
  duplicates,
  read,
  assign,
}: Props) {
  const [data, setData] = useState<Result>();
  const [error, fail] = useState("");
  useEffect(() => {
    if (!other) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      document_id: isPolicy ? other : current,
      policy_id: isPolicy ? current : other,
    });
    fetch(getApiBase() + "/insights/check?" + params, {
      signal: controller.signal,
      cache: "no-store",
      headers: { "X-Folio-Workspace": library },
    })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok)
          throw Error(body.detail || "Couldn't check the two files.");
        if (!controller.signal.aborted) setData(body);
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message);
      });
    return () => controller.abort();
  }, [other, current, library, isPolicy]);
  return (
    <section className="report-box commitment-card">
      <div className="review-line">
        <h3>
          <FileCheck2 size={19} />
          Check commitments
        </h3>
        <select
          aria-label={
            isPolicy ? "Choose performance report" : "Choose agreement"
          }
          value={other}
          onChange={(e) => {
            setData(undefined);
            fail("");
            setOther(e.target.value);
          }}
        >
          <option value="">
            {isPolicy
              ? "Choose performance report"
              : "Choose agreement or policy"}
          </option>
          {docs
            .filter((d) => d.document_id !== current)
            .map((d) => (
              <option key={d.document_id} value={d.document_id}>
                {d.file_name}
                {duplicates.has(d.file_name)
                  ? " · " + new Date(d.indexed_at).toLocaleString()
                  : ""}
              </option>
            ))}
        </select>
      </div>
      {!other || data?.checks.length === 0 ? (
        <p>
          {other ? "No supported limits found. " : ""}Compare a spreadsheet with
          written limits in a second document. Use a separate line for each
          rule, such as “On-time delivery must be at least 95%.”{" "}
          <a href="/sample-service-terms.txt" download>
            Download sample terms
          </a>
        </p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p role="status">Checking the report against the agreement…</p>
      ) : (
        <>
          {data.checks.map((c, i) => (
            <div className="policy-match" key={i}>
              <div className="review-line">
                <button className="source-ref" onClick={() => read(c.term.id)}>
                  {c.term.text}{" "}
                  <small>
                    {data.unit} {c.term.page}
                  </small>
                  <ArrowUpRight size={15} />
                </button>
                <b className={c.missed ? "late" : c.reason ? "" : "within"}>
                  {c.reason || c.missed + " of " + c.checked + " outside limit"}
                </b>
              </div>
              {c.exceptions?.map((row, j) => (
                <div key={j} className="policy-miss">
                  <button onClick={() => read(row.id)}>
                    {row.label} · {row.actual}
                    <ArrowUpRight size={14} />
                  </button>
                  <span>{row.gap}</span>
                  <button
                    onClick={() =>
                      assign({
                        title:
                          "Review " +
                          c.field +
                          " for " +
                          row.label +
                          " · " +
                          row.actual +
                          " · " +
                          row.gap,
                        sources: [c.term.id, row.id],
                      })
                    }
                  >
                    <ClipboardCheck size={14} />
                    Assign miss
                  </button>
                </div>
              ))}
            </div>
          ))}
          <p>
            Matched by field name and unit. Only populated numeric values are
            checked. Up to 20 misses per rule, largest gap first. Check both
            sources before acting.
            {data.limited
              ? " Coverage is limited to 24 rules, 24 metrics and 1,500 lines of terms."
              : ""}
          </p>
        </>
      )}
    </section>
  );
}
