"""Bounded local extraction. Keep the original source alongside every finding."""

import itertools
import math
import re
from collections import Counter
from datetime import datetime

# Keep layout for numbered lists but repair PDFs with one token per line.
ITEM = re.compile(
    r"(?:^|\n|(?<=\s)(?=Q))\s*(?:Q(?:uestion)?\s*)?(\d{1,3})[.):]\s+", re.IGNORECASE
)
STUDY = re.compile(
    r"\b(?:assignment|lab work|homework|problem set|exam|course name|worksheet|syllabus)\b",
    re.IGNORECASE,
)
PROMPT = re.compile(
    r"^(?:build|write|create|develop|design|implement|prepare|demonstrate|make|construct|"
    r"explain|discuss|how|what|why|compare|differentiate|list|describe|define|calculate|find|solve|evaluate|analyze|identify|give|state)\b",
    re.IGNORECASE,
)
DUE = re.compile(
    r"\b(submission date|due(?: date| by| on)?|deadline(?: is)?|submit by|no later than|pay by|deliver by|renewal date|expires?(?: on)?)"
    r"\s*[:=–-]?\s*((?:\d{1,4}[./-]){2}\d{2,4}|(?:\d{1,2}\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{1,2},?)?\s+\d{4})\b",
    re.IGNORECASE,
)
CUES = [
    (
        "Risk",
        r"\b(?:risks?|blockers?|blocked|delays?|overdue|missed|losses|failure|at risk|breach|unresolved|behind schedule|penalt(?:y|ies))\b",
    ),
    (
        "Decision",
        r"\b(?:decided|decisions?|approved|rejected|resolved|agreed|voted|selected|adopted)\b",
    ),
    (
        "Deadline",
        r"\b(?:submission date|renewal date|due(?! to)|deadlines?|expires?|no later than|within \w+ (?:business )?days?|by (?:\d|monday|tuesday|wednesday|thursday|friday))\b",
    ),
    (
        "Action",
        r"\b(?:must|shall|responsible for|action items?|needs? to|will|todo|required|assigned to|owner|follow[- ]up)\b|^(?:send|contact|check|confirm|prepare|review|submit|schedule|deliver|resolve|verify|ensure|update|investigate)\b",
    ),
    (
        "Finding",
        r"\b(?:findings?|found|results?|conclusion|grew|rose|decreased|increased|fell|declined|improved|reduced|because|due to|therefore|recommend\w*)\b",
    ),
]
CUES = [(name, re.compile(pattern, re.IGNORECASE)) for name, pattern in CUES]
STOP = {
    "the",
    "and",
    "that",
    "for",
    "with",
    "from",
    "this",
    "has",
    "was",
    "were",
    "who",
    "are",
    "which",
    "have",
    "will",
    "can",
    "their",
    "when",
    "all",
    "any",
    "into",
    "may",
    "than",
    "not",
    "but",
    "these",
    "they",
    "about",
    "had",
    "his",
    "her",
    "our",
    "would",
    "been",
    "more",
    "also",
    "you",
    "your",
    "its",
    "how",
    "must",
    "shall",
}


def clean(s):
    return " ".join(s.split()).strip(" •\t\n*")


def digest(texts):
    blocks = []
    offsets = []
    pos = 0
    for text, cid, page in texts:
        lines = [v.strip() for v in text.splitlines() if v.strip()]
        if not lines:
            continue
        if len(lines) >= 12 and sum(" " not in v for v in lines) > len(lines) * 0.8:
            s = " ".join(lines)
            s = re.sub(r"\s+(?=(?:Q\s*)?\d{1,3}[.)]\s+[A-Z])", "\n", s)
        else:
            s = "\n".join(lines)
        offsets.append((pos, pos + len(s), {"id": cid, "page": page}))
        pos += len(s) + 1
        blocks.append(s)
    return "\n".join(blocks), offsets


def references(offsets, start, end):
    return [ref for a, b, ref in offsets if a < end and b > start]


def boundary_checks(rules):
    """Translate unambiguous length bounds into suggested checks for the reader."""
    checks = []
    for rule in rules:
        for m in re.finditer(
            r"\b(?:(at least|not be less than|minimum of|at most|no more than|exactly) )?(\d{1,5}) (digit|character)s?\b( only)?",
            rule,
            re.IGNORECASE,
        ):
            n = int(m[2])
            if n < 1 or (not m[1] and not m[4]):
                continue
            lower = (m[1] or "").lower()
            if lower in ("at least", "not be less than", "minimum of"):
                expected = f"{n - 1} falls short of the minimum."
            elif lower in ("at most", "no more than"):
                expected = f"{n + 1} exceeds the maximum."
            else:
                expected = f"Only {n} meets the length requirement."
            checks.append(f"Try {n - 1}, {n} and {n + 1} {m[3].lower()}s. {expected}")
    return checks[:4]


def coursework(text, offsets):
    matches = list(ITEM.finditer(text))
    if not matches:
        return None
    prompts = sum(bool(PROMPT.match(text[m.end() : m.end() + 32])) for m in matches)
    if not (
        STUDY.search(text[:1600]) and prompts or prompts >= max(2, len(matches) * 0.7)
    ):
        return None
    items = []
    tools = Counter()
    for n, m in enumerate(matches[:80]):
        end = matches[n + 1].start() if n + 1 < len(matches) else len(text)
        body = clean(text[m.end() : end])
        if not body:
            continue
        # Separate the assignment's main instruction from supporting clauses.
        head = re.split(
            r"(?<=[.?!])\s+|\s+[A-Z]\.\s+|,\s+(?=the |when |which )|; ", body
        )[0]
        if len(head) > 130:
            head = head[:128].rsplit(" ", 1)[0] + "…"
        if (
            head.endswith("?")
            and PROMPT.match(head)
            and not re.match(r"(?:how|what|why)\b", head, re.IGNORECASE)
        ):
            head = head[:-1]
        rules = []
        for statement in re.split(r"\*|; |(?<=[.?!])\s+|(?=\(No )", body):
            s = statement.strip(" .()")
            if len(s) < 180 and re.search(
                r"\b(?:no |must|only|should not|at least|at most|less than|without|minimum|maximum|exactly|\d+ (?:digits|characters?|countries|items|examples))\b",
                s,
                re.IGNORECASE,
            ):
                if len(s) > 95 and (
                    count := re.search(r"\d+ (?:countries|examples|items)\b", s)
                ):
                    rules.append(count[0])
                elif s.rstrip(".?") != head.rstrip(".?") or re.search(
                    r"digits?|characters?", s, re.IGNORECASE
                ):
                    rules.append(s)
        tools.update(
            dict.fromkeys(
                re.findall(
                    r"\b[A-Z][A-Z0-9]{1,9}s?\b|\b(?:Java ?[Ss]cript|Python|React|Java|TypeScript|Linux|Excel|Android|Docker|Git)\b",
                    body,
                ),
                1,
            )
        )
        items.append(
            {
                "kind": "Task",
                "label": m[1],
                "text": head,
                "detail": body[:3500] + ("…" if len(body) > 3500 else "")
                if head.rstrip(".?") != body.rstrip(".?")
                else "",
                "rules": rules[:4],
                "checks": boundary_checks(rules),
                "refs": references(offsets, m.end(), end)[:6],
            }
        )
    if not items:
        return None
    course = re.search(
        r"course name\s*[:–-]?\s*(.+?)(?=\s+(?:submission|date|course code)|\n|$)",
        text,
        re.IGNORECASE,
    )
    focus = ", ".join(
        re.sub(r"Java ?[Ss]cript", "JavaScript", t) for t, _ in tools.most_common(6)
    )
    return {
        "kind": "Assignment",
        "title": clean(course[1])[:100]
        if course
        else "Study checklist"
        if "?" in text
        else "Assignment checklist",
        "summary": f"{len(items)} {'task' if len(items) == 1 else 'tasks'}"
        + (f" covering {focus}" if focus else "")
        + ".",
        "items": items,
        "truncated": len(matches) > 80,
    }


def passages(text, offsets):
    # Rank distinct, information-bearing sentences. Prefer a mix of obligations,
    # decisions and supporting findings over repeated headers or boilerplate.
    candidates = []
    freq = Counter()
    seen = set()
    breaks = re.compile(
        r"(?<=[.!?])\s+(?=[A-Z\d•*\-])|\n(?=[•*\-]|\d+[.)]\s|[A-Z][^\n]{0,26}:)|(?<=\n)(?=\n)"
    )
    for start, end, ref in offsets:
        section = text[start:end]
        # Short standalone headings often precede the first real sentence.
        section = re.sub(
            r"^(?:#{1,6} )?(?:meeting notes|minutes|agenda|executive summary|abstract|introduction|conclusion|action items|decisions|overview|summary|findings|risks|results)\s*:?\n",
            "",
            section,
            flags=re.IGNORECASE | re.MULTILINE,
        )
        for line in re.split(
            r"\n(?=[A-Z])"
            if "\n" in section and not re.search(r"[.!?]\s", section)
            else breaks,
            section,
        ):
            line = clean(line).lstrip("- ")
            if (
                len(line) < 10
                or line.lower() in seen
                or "|" in line
                or len(line.split()) < 3
            ):
                continue
            seen.add(line.lower())
            excerpt = line if len(line) <= 520 else line[:518].rsplit(" ", 1)[0] + "…"
            words = set(re.findall(r"[^\W\d_]{3,}", excerpt.lower())) - STOP
            if not words:
                continue
            freq.update(words)
            tag = next(
                (tag for tag, regex in CUES if regex.search(excerpt)),
                "Question" if excerpt.endswith("?") else "Key point",
            )
            candidates.append((excerpt, tag, ref, words))
            if len(candidates) >= 1800:
                break
        if len(candidates) >= 1800:
            break
    if not candidates:
        return []
    ranked = []
    for i, (s, tag, ref, words) in enumerate(candidates):
        weight = sum(math.log(freq[w]) for w in words) / math.sqrt(len(words))
        score = (
            (2 if tag != "Key point" else 0)
            + min(weight, 4) * 0.45
            + (1 if re.search(r"\d[%.,]|[$₹€£]\d", s) else 0)
            + 1 / (i + 1)
        )
        if len(s) < 25 or len(s) > 420 or s.isupper():
            score -= 1
        ranked.append((score, i))
    ranked = sorted(ranked, reverse=True)[:150]
    chosen = []
    output = []
    counts = Counter()
    while ranked and len(output) < 12:

        def relevance(pair):
            score, idx = pair
            _, tag, _, words = candidates[idx]
            similarity = max(
                (len(words & prior) / len(words | prior) for prior in chosen), default=0
            )
            return score - 3 * similarity - min(1, counts[tag] * 0.6)

        best = max(ranked, key=relevance)
        ranked.remove(best)
        s, tag, ref, words = candidates[best[1]]
        if any(len(words & prior) / len(words | prior) > 0.75 for prior in chosen):
            continue
        chosen.append(words)
        counts[tag] += 1
        output.append({"kind": tag, "text": s, "refs": [ref]})
    return output


def analyze_text(texts):
    text, offsets = digest(texts)
    dates = []
    for m in DUE.finditer(text):
        if not any(
            d["value"] == m[2] and d["label"].lower() == m[1].lower() for d in dates
        ):
            dates.append(
                {
                    "label": m[1].capitalize(),
                    "value": m[2],
                    "refs": references(offsets, *m.span()),
                }
            )
        if len(dates) == 5:
            break
    result = coursework(text, offsets)
    if not result:
        items = passages(text, offsets)
        if not items and offsets:
            items = [
                {
                    "kind": "Excerpt",
                    "text": clean(text[: min(380, offsets[0][1])]),
                    "refs": [offsets[0][2]],
                }
            ]
        mode = "Review"
        earliest = 1800
        for name, pattern in [
            ("Agreement", r"\b(?:agreement|contract|clause|termination|liability)\b"),
            ("Meeting", r"\b(?:minutes of|meeting|attendees|agenda)\b"),
            ("Policy", r"\b(?:policy|guidelines|procedure)\b"),
            ("Research", r"\b(?:abstract|methodology|hypothesis)\b"),
        ]:
            match = re.search(pattern, text[:earliest], re.IGNORECASE)
            if match:
                earliest = match.start()
                mode = name
        result = {
            "kind": mode,
            "title": {
                "Risk": "Risk to review",
                "Action": "Required action",
                "Decision": "Decision to review",
                "Deadline": "Time commitment",
                "Question": "Question to explore",
            }.get(items[0]["kind"] if items else "", "Key takeaway"),
            "summary": items[0]["text"]
            if items
            else "No readable text found. Try a file with selectable text.",
            "items": items,
        }
    result["dates"] = dates
    return result


def display(value, unit):
    if value and abs(value) < 0.0001:
        n = f"{value:.3g}"
    else:
        n = f"{value:,.4f}".rstrip("0").rstrip(".")
    return (
        unit + n
        if unit in ("₹", "$", "€", "£")
        else n + ("%" if unit == "%" else " " + unit if unit else "")
    )


def period(label):
    if len(label) > 25 or (
        label.lower().startswith("q")
        and not re.fullmatch(r"Q[1-4](?: \d{4})?", label, re.IGNORECASE)
    ):
        return None
    for fmt in (
        "%B",
        "%b",
        "%Y",
        "%Y-%m",
        "%Y-%m-%d",
        "%B %Y",
        "%b %Y",
        "%b-%Y",
        "Q%m",
        "Q%m %Y",
    ):
        try:
            date = datetime.strptime(label, fmt)
            if "%Y" in fmt and not 1800 <= date.year <= 2200:
                continue
            return fmt.replace("%B", "%b"), date
        except ValueError:
            continue
    return None


def metrics_brief(metrics):
    findings = []
    known_dates = {}

    def add(kind, text, points, series):
        refs = {p["id"]: {"id": p["id"], "page": p["page"]} for p in points}
        findings.append(
            {"kind": kind, "text": text, "refs": list(refs.values()), "metric": series}
        )

    for i, s in enumerate(metrics):
        pts = s["points"]
        unit = s["unit"]
        name = s["name"]
        lo = min(pts, key=lambda p: p["value"])
        hi = max(pts, key=lambda p: p["value"])

        def describe(p, unit=unit):
            return f"{display(p['value'], unit)} ({p['label']})"

        if lo["value"] == hi["value"]:
            add(
                "Value" if len(pts) == 1 else "Constant",
                f"{name} is {describe(lo)}."
                if len(pts) == 1
                else f"{name} is {display(lo['value'], unit)} in all {len(pts)} observations.",
                [lo, hi],
                i,
            )
            continue

        # Only infer change for an unambiguous, increasing time axis.
        def when(label):
            if label not in known_dates:
                known_dates[label] = period(label)
            return known_dates[label]

        times = (
            [when(p["label"]) for p in pts]
            if len(pts) <= 10000 and when(pts[0]["label"])
            else []
        )
        if (
            times
            and all(times)
            and all(a[0] == b[0] and a[1] < b[1] for a, b in itertools.pairwise(times))
        ):
            a, b = pts[0], pts[-1]
            delta = b["value"] - a["value"]
            amount = (
                display(abs(delta), "") + " percentage points"
                if unit == "%"
                else display(abs(delta), unit)
            )
            if (
                unit != "%"
                and a["value"] > 0
                and b["value"] >= 0
                and math.isfinite(delta / a["value"] * 100)
            ):
                amount += f" ({abs(delta / a['value']):.1%})"
            lead = (
                f"{name} {'rose' if delta > 0 else 'fell'} by {amount}, from {describe(a)} to {describe(b)}."
                if delta
                else f"{name} started and ended at {display(a['value'], unit)}, with a range of {display(lo['value'], unit)} to {display(hi['value'], unit)}."
            )
            add("Change", lead, [a, b] if delta else [lo, hi], i)
            if len(pts) > 2:
                left, right = max(
                    itertools.pairwise(pts),
                    key=lambda pair: abs(pair[1]["value"] - pair[0]["value"]),
                )
                add(
                    "Largest move",
                    f"{name} changed most between {left['label']} and {right['label']}, from {display(left['value'], unit)} to {display(right['value'], unit)}.",
                    [left, right],
                    i,
                )
        else:
            add(
                "Range",
                f"{name} ranges from {describe(lo)} to {describe(hi)}.",
                [lo, hi],
                i,
            )
    findings.sort(key=lambda f: f["kind"] == "Largest move")
    return {
        "kind": "Metrics",
        "title": "What stands out",
        "summary": findings[0]["text"],
        "items": findings[:24],
        "dates": [],
    }


def category_brief(lines):
    """Report repeated statuses or categories, skipping unique identifiers."""
    counts = {}
    for row in lines:
        for name, value in row["fields"].items():
            if value and len(value) < 80:
                seen = counts.setdefault((row["key"][0], name), Counter())
                if len(seen) <= 25:
                    seen[value] += 1
    items = []
    for (sheet, name), values in counts.items():
        if len(values) > 25 or sum(values.values()) <= len(values):
            continue
        value, n = values.most_common(1)[0]
        example = next(
            row
            for row in lines
            if row["key"][0] == sheet and row["fields"].get(name) == value
        )
        total = sum(values.values())
        items.append(
            {
                "kind": "Breakdown",
                "text": f"{sheet} · {name} — {value} appears in {n} of {total} populated records ({n / total:.0%}).",
                "refs": [{"id": example["id"], "page": example["page"]}],
            }
        )
    if not items:
        return analyze_text(
            [(row["text"], row["id"], row["page"]) for row in lines[:50]]
        )
    return {
        "kind": "Categories",
        "title": "Most common values",
        "summary": items[0]["text"],
        "items": items[:10],
        "dates": [],
    }
