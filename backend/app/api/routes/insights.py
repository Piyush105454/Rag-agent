"""Deterministic, traceable report metrics and revision comparisons."""

import asyncio
import json
import math
import re
from collections import OrderedDict, defaultdict
from difflib import SequenceMatcher
from time import monotonic
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from app.analysis import analyze_text, category_brief, metrics_brief
from app.api.deps import get_current_user
from app.commitments import evaluate, extract_limits
from app.db.session import get_pool

router = APIRouter()
NUMBER = re.compile(
    r"([₹$€£]?)\s*([+-]?(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?)\s*(%|ms|days?|hours?|minutes?|kg|USD|INR)?",
    re.IGNORECASE,
)
LABEL = re.compile(
    r"^([\w][\w &/().%-]{1,55}?)\s*(?::|=|\bis\b|\bwas\b)\s*(.*?)\.?$", re.IGNORECASE
)


def numeric(value):
    match = NUMBER.fullmatch(str(value).strip())
    if not match:
        return None
    amount = float(match[2].replace(",", ""))
    if not math.isfinite(amount) or abs(amount) > 1e15:
        return None
    return amount, (match[1] + (match[3] or "")).lower()


def unit_label(name):
    ext = name.lower().rsplit(".", 1)[-1]
    if ext in {"csv", "tsv", "xlsx"}:
        return "Record"
    return {"docx": "Block", "pptx": "Slide", "json": "Record"}.get(ext, "Page")


def summarize(rows):
    series = defaultdict(list)
    texts = []
    lines = []
    size = records = 0
    prev_text = ""
    last_page = None
    unit = unit_label(rows[0]["file_name"])
    for row in rows:
        page = row["page_number"] + 1
        cid = row["chunk_id"]
        raw = row["text"]
        # Chunks overlap. Remove the common suffix/prefix within a page once.
        text = raw
        if last_page == page:
            prefix = raw[:1024]
            tail = prev_text[-1024:]
            # Ignore incidental single-character matches between adjacent chunks.
            if len(prefix) >= 12:
                start = tail.find(prefix[:12])
                while start != -1:
                    if prefix.startswith(tail[start:]):
                        text = raw[len(tail) - start :]
                        break
                    start = tail.find(prefix[:12], start + 1)
        prev_text, last_page = raw, page
        record = json.loads(row["record"]) if row["record"] else None

        def collect(name, label, value, context, cid=cid, page=page):
            result = numeric(value)
            if not result:
                return
            number, suffix = result
            key = (name.strip(), suffix)
            if key not in series and len(series) >= 80:
                return
            series[key].append(
                {
                    "label": str(label)[:96],
                    "value": number,
                    "id": cid,
                    "page": page,
                    "context": context[:240],
                }
            )

        if record:
            records += 1
            fields = record["values"]
            label = next(
                (
                    v
                    for k, v in fields.items()
                    if v
                    and (
                        not numeric(v)
                        or k.lower()
                        in {"month", "year", "date", "week", "period", "quarter", "id"}
                    )
                ),
                f"Row {record['row']}",
            )
            for name, value in fields.items():
                if name.lower() in {
                    "id",
                    "year",
                    "date",
                    "month",
                    "week",
                    "quarter",
                    "period",
                }:
                    continue
                prefix = (
                    record["sheet"] + " · "
                    if row["file_name"].lower().endswith(".xlsx")
                    else ""
                )
                collect(
                    prefix + name,
                    label,
                    value,
                    f"{record['sheet']} · Row {record['row']} · {name}: {value}",
                )
            if len(lines) < 1500:
                first = next(iter(fields))
                lines.append(
                    {
                        "text": raw[:480],
                        "id": cid,
                        "page": page,
                        "key": (record["sheet"], first, fields[first]),
                        "fields": fields,
                    }
                )
        elif not row["record"] and not records:
            if size < 500_000:
                texts.append((text[: 500_000 - size], cid, page))
            size += len(text)
            header = None
            for line in text.splitlines():
                line = line.strip()
                if not line:
                    continue
                if len(lines) < 1500:
                    lines.append({"text": line[:480], "id": cid, "page": page})
                if "|" in line or "\t" in line:
                    parts = [v.strip() for v in re.split(r"[|\t]", line.strip("|"))]
                    if header is None:
                        header = parts
                    elif len(parts) == len(header):
                        for name, value in zip(header[1:], parts[1:]):
                            collect(name, parts[0], value, line)
                else:
                    header = None
                    match = LABEL.fullmatch(line)
                    if match:
                        collect(match[1], f"{unit} {page}", match[2], line)
    metrics = [{"name": k[0], "unit": k[1], "points": v} for k, v in series.items()]
    metrics.sort(key=lambda item: -len(item["points"]))
    metrics = metrics[:24]
    if records:
        brief = metrics_brief(metrics) if metrics else category_brief(lines)
    else:
        brief = analyze_text(texts)
        if metrics:
            statistics = metrics_brief(metrics)
            # Retain narrative obligations alongside labeled numbers.
            narrative = [
                item
                for item in brief["items"]
                if item["kind"] not in ("Excerpt", "Key point")
                or len(item["text"]) > 55
            ]
            if brief["kind"] == "Review" and not narrative:
                statistics["dates"] = brief["dates"]
                brief = statistics
            else:
                brief["items"].extend(statistics["items"][:6])
    return {
        "file": rows[0]["file_name"],
        "records": records,
        "unit": unit,
        "brief": brief,
        "commitments": [] if records else extract_limits(lines, numeric),
        "series": metrics,
        "lines": lines,
        "limited": len(lines) >= 1500
        or len(series) > 24
        or size > 500_000
        or brief.get("truncated", False),
    }


def changes(before, after):
    a, b = before["lines"], after["lines"]

    def keyed(rows):
        return all(r.get("key") and r["key"][-1] for r in rows) and len(
            {r["key"] for r in rows}
        ) == len(rows)

    if a and b and keyed(a) and keyed(b) and a[0]["key"][1] == b[0]["key"][1]:
        # Match a stable business key across revisions even when rows move.
        old = {r["key"]: r for r in a}
        new = {r["key"]: r for r in b}
        result = []
        after["matched_by"] = a[0]["key"][1]
        for key in dict.fromkeys([*new, *old]):
            left, right = old.get(key), new.get(key)
            if left and right and left["fields"] == right["fields"]:
                continue

            def display(row, other, key=key):
                if not row:
                    return None
                text = [f"{key[1]}: {key[2]}"]
                for name, value in row["fields"].items():
                    if name != key[1] and (
                        not other or other["fields"].get(name) != value
                    ):
                        text.append(f"{name}: {value}")
                return {
                    "text": "\n".join(text)[:480],
                    "id": row["id"],
                    "page": row["page"],
                }

            result.append(
                {"before": display(left, right), "after": display(right, left)}
            )
        return result
    for row in a + b:
        row.pop("fields", None)
        row.pop("key", None)

    def normalize(rows):
        return [" ".join(r["text"].split()) for r in rows]

    diff = SequenceMatcher(None, normalize(a), normalize(b), autojunk=True)
    result = []
    for op, i, j, k, l in diff.get_opcodes():
        if op == "equal":
            continue
        for n in range(max(j - i, l - k)):
            result.append(
                {
                    "before": a[i + n] if i + n < j else None,
                    "after": b[k + n] if k + n < l else None,
                }
            )
    return result


# Small immutable snapshots only. Recheck document permissions and revision on
# every read. Copy the mutable layers used by comparisons and MCP projections.
_snapshots = OrderedDict()


def snapshot(data):
    return {
        **data,
        "series": [s.copy() for s in data["series"]],
        "lines": [r.copy() for r in data["lines"]],
    }


async def report(document_id, groups):
    pool = await get_pool()
    version = await pool.fetchrow(
        "SELECT indexed_at,access_group FROM documents WHERE id=$1 AND access_group=ANY($2::text[])",
        document_id,
        groups,
    )
    if not version:
        raise HTTPException(404, "Choose a document in this library.")
    key = (document_id, version["indexed_at"], version["access_group"])
    while _snapshots and next(iter(_snapshots.values()))[0] < monotonic():
        _snapshots.popitem(last=False)
    if key in _snapshots:
        return snapshot(_snapshots[key][1])
    rows = await pool.fetch(
        """
        SELECT file_name,chunk_id,page_number,text,(metadata->'record')::text AS record
        FROM chunks WHERE document_id=$1 AND access_group=ANY($2::text[])
        ORDER BY page_number,(metadata->>'chunk_index')::int,id LIMIT 12001
    """,
        document_id,
        [version["access_group"]],
    )
    if not rows:
        raise HTTPException(404, "Choose a document in this library.")
    if len(rows) > 12000:
        raise HTTPException(
            413, "Split this document into smaller reports for analysis."
        )
    data = await asyncio.to_thread(summarize, rows)
    if (
        len(rows) <= 500
        and sum(len(r["text"]) for r in rows) <= 120_000
        and sum(len(s["points"]) for s in data["series"]) <= 2000
    ):
        if len(_snapshots) >= 24:
            _snapshots.popitem(last=False)
        _snapshots[key] = (monotonic() + 300, data)
        return snapshot(data)
    return data


@router.get("/insights")
async def insights(
    document_id: UUID,
    user: Annotated[dict, Depends(get_current_user)],
    previous: UUID | None = None,
):
    result = await report(document_id, user["groups"])
    if previous:
        old = await report(previous, user["groups"])
        differences = await asyncio.to_thread(changes, old, result)
        result.update(
            changes=differences[:100],
            total_changes=len(differences),
            previous=old["file"],
            limited=old["limited"] or result["limited"],
        )
    result.pop("lines")
    return result


@router.get("/insights/check")
async def check_commitments(
    document_id: UUID, policy_id: UUID, user: Annotated[dict, Depends(get_current_user)]
):
    if document_id == policy_id:
        raise HTTPException(400, "Choose two different documents.")
    policy = await report(policy_id, user["groups"])
    data = await report(document_id, user["groups"])
    checks = await asyncio.to_thread(evaluate, policy["commitments"], data["series"])
    return {
        "checks": checks,
        "unit": policy["unit"],
        "limited": policy["limited"] or data["limited"] or len(checks) >= 24,
    }
