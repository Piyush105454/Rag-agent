"""Compare explicit numeric requirements with compatible report observations."""

import re

from app.analysis import display

# Require a complete, standalone clause. Do not drop exceptions or qualifiers.
CLAUSE = re.compile(
    r"^(?:[-*•]\s+|\d+\.\s+)?(?P<name>[\w][\w /%&()–-]{0,80}?)"
    r"(?:(?:\s+(?:must|shall|should)\s+(?:be|remain))|\s+is|\s*[:=])?\s*"
    r"(?P<op>\bat least\b|\bno less than\b|\bat most\b|\bno more than\b|>=|<=|≥|≤)\s*"
    r"(?P<value>[₹$£€]?\s*[+-]?[0-9][\d,.]*\s*(?:%|ms|days?|hours?|minutes?|kg|USD|INR)?)\.?$",
    re.IGNORECASE,
)


def extract_limits(lines, numeric):
    found = []
    for row in lines:
        text = row["text"].strip()
        if len(text) >= 480:
            continue
        match = CLAUSE.fullmatch(text)
        if not match:
            continue
        result = numeric(match["value"].strip().rstrip("."))
        if not result:
            continue
        value, unit = result
        minimum = match["op"].lower() in ("at least", "no less than", ">=", "≥")
        found.append(
            {
                **row,
                "metric": match["name"].strip(),
                "minimum": minimum,
                "value": value,
                "unit": unit,
            }
        )
        if len(found) >= 24:
            break
    return found


def normalize(name):
    return " ".join(re.split(r"[-–\s]+", name.strip().casefold()))


def evaluate(terms, metrics):
    output = []
    for term in terms:
        matches = [
            s
            for s in metrics
            if normalize(s["name"].split(" · ")[-1]) == normalize(term["metric"])
            and s["unit"] == term["unit"]
        ]
        if len(matches) != 1:
            output.append(
                {
                    "term": term,
                    "reason": "Several matching fields"
                    if matches
                    else "No matching field and unit",
                }
            )
            continue
        metric = matches[0]
        points = metric["points"]
        unit = metric["unit"]
        gaps = []
        for point in points:
            gap = (term["value"] - point["value"]) * (1 if term["minimum"] else -1)
            if gap > 0:
                gaps.append((gap, point))
        gaps.sort(key=lambda entry: -entry[0])
        misses = [
            {
                "id": p["id"],
                "label": p["label"],
                "page": p["page"],
                "actual": display(p["value"], unit),
                "gap": display(gap, "pp" if unit == "%" else unit)
                + (" below minimum" if term["minimum"] else " above maximum"),
            }
            for gap, p in gaps[:20]
        ]
        output.append(
            {
                "term": term,
                "field": metric["name"],
                "checked": len(points),
                "missed": len(gaps),
                "exceptions": misses,
            }
        )
    return output
