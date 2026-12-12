"""Normalize spreadsheet rows as independently citable records."""

import csv
import json
from itertools import chain
from pathlib import Path
from zipfile import ZipFile

from .base_parser import ParsedDocument, ParsedPage

EXTENSIONS = {".csv", ".tsv", ".xlsx", ".docx", ".json"}


def office_limit(path):
    with ZipFile(path) as archive:
        if sum(f.file_size for f in archive.infolist()) > 80_000_000:
            raise ValueError("Expanded Office document exceeds 80 MB.")


def parse_business(path: str, name: str) -> ParsedDocument:
    ext = Path(name).suffix.lower()
    pages = []
    if ext in {".docx", ".xlsx"}:
        office_limit(path)

    def table(rows, sheet):
        rows = iter(rows)
        header = next(rows, [])
        if not header or len(header) > 100:
            raise ValueError("Use a header row with up to 100 columns.")
        keys = [str(h).strip() if h is not None else "" for h in header]
        if not all(keys) or len(set(keys)) != len(keys):
            raise ValueError("Each column needs a unique, non-empty name.")
        for index, values in enumerate(rows, 2):
            if not any(v is not None and str(v).strip() for v in values):
                continue
            if len(values) != len(keys):
                raise ValueError(
                    f"Row {index} has a different column count from the header."
                )
            fields = {
                k: str(v).strip() if v is not None else "" for k, v in zip(keys, values)
            }
            text = f"{sheet} · Row {index}\n" + "\n".join(
                f"{k}: {v}" for k, v in fields.items()
            )
            if len(pages) >= 10000 or len(text) > 12000:
                raise ValueError(
                    "Split the table into files of up to 10,000 rows and 12,000 characters per row."
                )
            pages.append(
                ParsedPage(
                    len(pages),
                    text,
                    [],
                    record={"row": index, "sheet": sheet, "values": fields},
                )
            )

    if ext == ".docx":
        from docx import Document
        from docx.table import Table

        for block in Document(path).iter_inner_content():
            if isinstance(block, Table):
                text = "\n".join(
                    " | ".join(c.text for c in row.cells) for row in block.rows
                )
            else:
                text = block.text
            if text.strip():
                pages.append(ParsedPage(len(pages), text, []))
    elif ext == ".xlsx":
        from openpyxl import load_workbook

        book = load_workbook(path, read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in book:
                if sheet.sheet_state != "visible" or sheet.max_row == 0:
                    continue
                if (sheet.max_column or 0) > 100 or (sheet.max_row or 0) > 10001:
                    raise ValueError("Use up to 100 columns and 10,000 data rows.")

                def spreadsheet_rows(sheet=sheet):
                    for row in sheet.iter_rows():
                        yield [
                            f"{cell.value * 100:.8g}%"
                            if isinstance(cell.value, (int, float))
                            and "%" in (cell.number_format or "")
                            else cell.value
                            for cell in row
                        ]

                table(spreadsheet_rows(), sheet.title)
        finally:
            book.close()
    elif ext == ".json":
        data = json.loads(Path(path).read_text(encoding="utf-8-sig"))
        if (
            isinstance(data, list)
            and data
            and all(isinstance(item, dict) for item in data)
        ):
            keys = list(dict.fromkeys(k for item in data for k in item))
            table(
                chain([keys], ([item.get(k) for k in keys] for item in data)), "Records"
            )
        else:
            pages.append(
                ParsedPage(0, json.dumps(data, indent=2, ensure_ascii=False), [])
            )
    else:
        with open(path, encoding="utf-8-sig", newline="") as source:
            table(csv.reader(source, delimiter="\t" if ext == ".tsv" else ","), "Data")
    return ParsedDocument(name, "upload", "", "", pages)
