"""Real document fixtures and deterministic report analysis."""

import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from app.api.routes.insights import changes, numeric, summarize
from app.commitments import evaluate
from app.ingestion.parsers.base_parser import ParsedPage
from app.ingestion.parsers.business import parse_business


def analyze(name, pages):
    return summarize(
        [
            {
                "page_number": p.page_number,
                "file_name": name,
                "chunk_id": f"id-{i}",
                "text": p.text,
                "record": json.dumps(p.record) if p.record else None,
            }
            for i, p in enumerate(pages)
        ]
    )


class InsightTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)

    def parse(self, path):
        return analyze(path.name, parse_business(str(path), path.name).pages)

    def test_currency_percent_and_missing_values(self):
        self.assertEqual(numeric("₹1,20,000.50"), (120000.5, "₹"))
        self.assertEqual(numeric("-3.2%"), (-3.2, "%"))
        for bad in ["n/a", "Infinity", "2026-06-05", "2-3", ""]:
            self.assertIsNone(numeric(bad))

    def test_spreadsheet_row_trace_and_reordered_revision(self):
        path = self.folder / "delivery.csv"
        path.write_text("Month,Orders,Delivery\nMay,120,95%\nJune,130,91%\n")
        before = self.parse(path)
        path.write_text("Month,Orders,Delivery\nJune,130,86%\nMay,120,95%\n")
        after = self.parse(path)
        edits = changes(before, after)
        self.assertEqual(after["matched_by"], "Month")
        self.assertEqual(len(edits), 1)
        self.assertEqual(edits[0]["before"]["id"], "id-1")
        self.assertEqual(edits[0]["after"]["id"], "id-0")
        self.assertNotIn("Orders", edits[0]["after"]["text"])
        self.assertEqual(after["series"][1]["points"][0]["value"], 86)
        self.assertIn("Row 2", after["series"][1]["points"][0]["context"])

    def test_empty_values_are_not_converted_to_zero(self):
        path = self.folder / "table.tsv"
        path.write_text("City\tOrders\nPune\t\nGoa\t0\n")
        points = self.parse(path)["series"][0]["points"]
        self.assertEqual([(p["label"], p["value"]) for p in points], [("Goa", 0)])

    def test_real_excel_percent_and_hidden_sheet(self):
        from openpyxl import Workbook

        path = self.folder / "operations.xlsx"
        book = Workbook()
        sheet = book.active
        sheet.append(["Month", "Delivery"])
        sheet.append(["May", 0.91])
        sheet["B2"].number_format = "0%"
        book.create_sheet("hidden").sheet_state = "hidden"
        book.save(path)
        report = self.parse(path)
        self.assertEqual(report["records"], 1)
        self.assertEqual(report["series"][0]["points"][0]["value"], 91)

    def test_word_and_json(self):
        from docx import Document

        doc = Document()
        doc.add_paragraph("Backlog: 12")
        doc.add_paragraph("Backlog: 24")
        path = self.folder / "review.docx"
        doc.save(path)
        self.assertEqual(
            [p["value"] for p in self.parse(path)["series"][0]["points"]], [12, 24]
        )
        path = self.folder / "orders.json"
        path.write_text('[{"City":"Pune","Orders":45},{"City":"Goa","Orders":80}]')
        self.assertEqual(self.parse(path)["series"][0]["points"][1]["value"], 80)

    def test_plain_text_fallback_and_revision(self):
        before = analyze("terms.pdf", [ParsedPage(0, "Due within thirty days.")])
        after = analyze("terms.pdf", [ParsedPage(0, "Due within sixty days.")])
        self.assertEqual(after["series"], [])
        self.assertEqual(after["brief"]["items"][0]["kind"], "Deadline")
        self.assertIn("sixty days", after["brief"]["summary"])
        self.assertEqual(len(changes(before, after)), 1)

    def test_markdown_table(self):
        result = analyze(
            "report.md",
            [
                ParsedPage(
                    0, "| Month | Revenue |\n|---|---|\n| May | ₹200 |\n| June | ₹300 |"
                )
            ],
        )
        self.assertEqual(result["series"][0]["unit"], "₹")
        self.assertEqual(
            [p["value"] for p in result["series"][0]["points"]], [200, 300]
        )

    def test_pdf_text_with_labeled_kpis(self):
        from pypdf import PdfWriter
        from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

        from app.ingestion.parsers.pdf_parser import _parse_pdf

        writer = PdfWriter()
        for rate in [97, 86]:
            page = writer.add_blank_page(width=600, height=800)
            font = DictionaryObject(
                {
                    NameObject("/Type"): NameObject("/Font"),
                    NameObject("/Subtype"): NameObject("/Type1"),
                    NameObject("/BaseFont"): NameObject("/Helvetica"),
                }
            )
            page[NameObject("/Resources")] = DictionaryObject(
                {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
            )
            stream = DecodedStreamObject()
            stream.set_data(
                f"BT /F1 16 Tf 40 600 Td (Delivery: {rate}%) Tj ET".encode()
            )
            page[NameObject("/Contents")] = writer._add_object(stream)
        path = self.folder / "report.pdf"
        writer.write(path)
        data = analyze(path.name, _parse_pdf(str(path)))
        self.assertEqual(
            [(point["value"], point["page"]) for point in data["series"][0]["points"]],
            [(97, 1), (86, 2)],
        )

    def test_coursework_with_rules_and_continuation(self):
        result = analyze(
            "tasks.pdf",
            [
                ParsedPage(
                    0,
                    "Lab work\nCourse Name Database Design  Submission Date 23/09/26\n1. Create a schema. (No ORM)\n2. Write a query. * Limit must be 10 rows *",
                ),
                ParsedPage(1, "Check the results.\n3. Explain the cost."),
            ],
        )
        brief = result["brief"]
        self.assertEqual(brief["title"], "Database Design")
        self.assertEqual(brief["dates"][0]["value"], "23/09/26")
        self.assertEqual(len(brief["items"]), 3)
        one, two, three = brief["items"]
        self.assertEqual(one["rules"], ["No ORM"])
        self.assertEqual(two["rules"], ["Limit must be 10 rows"])
        self.assertEqual([ref["page"] for ref in two["refs"]], [1, 2])
        self.assertEqual(three["refs"], [{"id": "id-1", "page": 2}])

    def test_word_per_line_pdf(self):
        s = "Assignment Q1. What is search? Explain the role of ranking. Q2. Describe the lookup index."
        brief = analyze("exam.pdf", [ParsedPage(0, "\n \n".join(s.split()))])["brief"]
        self.assertEqual([i["label"] for i in brief["items"]], ["1", "2"])
        self.assertIn("role of ranking", brief["items"][0]["detail"])

    def test_meeting_actions_and_duplicate_sentences(self):
        decision = "The board approved the supplier agreement."
        notes = (
            "Meeting notes\n"
            + decision
            + " The vendor missed delivery. The team must notify finance. "
            + decision
        )
        brief = analyze("notes.txt", [ParsedPage(0, notes)])["brief"]
        self.assertEqual(brief["kind"], "Meeting")
        self.assertCountEqual(
            [i["kind"] for i in brief["items"]], ["Decision", "Risk", "Action"]
        )

    def test_time_series_vs_unordered_labels(self):
        path = self.folder / "orders.csv"
        path.write_text("Month,Orders,Rating\nMay,0,92%\nJune,10,90%\nJuly,7,95%\n")
        brief = self.parse(path)["brief"]
        findings = brief["items"]
        self.assertIn("rose by 7,", findings[0]["text"])
        self.assertIn("3 percentage points", findings[1]["text"])
        self.assertIn("between June and July", findings[-1]["text"])
        path.write_text("City,Orders\nParis,12\nBerlin,8\n")
        self.assertEqual(self.parse(path)["brief"]["items"][0]["kind"], "Range")
        path.write_text("Month,Orders\nJuly,12\nJune,8\n")
        self.assertEqual(self.parse(path)["brief"]["items"][0]["kind"], "Range")
        path.write_text("Case,Status\nA,Open\nB,Open\nC,Closed\n")
        self.assertIn("Open appears in 2 of 3", self.parse(path)["brief"]["summary"])

    def test_policy_check_matches_limits_units_and_citations(self):
        terms = analyze(
            "sla.txt",
            [
                ParsedPage(
                    0,
                    "On-time delivery must be at least 95%.\nDelay <= 2 days\nReturns ≥ 80%\nDelay must be at most 5 days unless agreed in writing.",
                )
            ],
        )["commitments"]
        path = self.folder / "metrics.csv"
        path.write_text(
            "City,On Time Delivery,Delay,Returns\nA,95%,1 days,30\nB,90%,3 days,80\nC,80%,,82\n"
        )
        checks = evaluate(terms, self.parse(path)["series"])
        self.assertEqual(len(checks), 3)
        self.assertEqual(checks[0]["missed"], 2)
        self.assertEqual(checks[0]["exceptions"][0]["gap"], "15 pp below minimum")
        self.assertEqual(checks[0]["exceptions"][0]["id"], "id-2")
        self.assertEqual(checks[1]["checked"], 2)
        self.assertEqual(checks[1]["missed"], 1)
        self.assertIn("No matching", checks[2]["reason"])

    def test_inferred_boundary_checks_are_separate_from_source(self):
        report = analyze(
            "assignment.pdf",
            [
                ParsedPage(
                    0,
                    "Assignment\n1. Create a form. *Zip should contain 5 digits only*\n2. Write an identifier with at least 8 characters.",
                )
            ],
        )
        a, b = report["brief"]["items"]
        self.assertIn("4, 5 and 6 digits", a["checks"][0])
        self.assertIn("7 falls short", b["checks"][0])
        self.assertNotIn("4, 5 and 6", a["detail"])


class SnapshotTests(unittest.IsolatedAsyncioTestCase):
    async def test_cache_rechecks_grants_and_reload_on_reindex(self):
        from unittest.mock import AsyncMock, patch
        from uuid import uuid4

        from fastapi import HTTPException

        from app.api.routes.insights import report

        doc = uuid4()
        pool = AsyncMock()
        pool.fetchrow.return_value = {"indexed_at": 1, "access_group": "engineering"}
        pool.fetch.return_value = [
            {
                "file_name": "tickets.txt",
                "page_number": 0,
                "text": "Tickets: 12",
                "chunk_id": "x",
                "record": None,
            }
        ]
        with patch("app.api.routes.insights.get_pool", AsyncMock(return_value=pool)):
            a = await report(doc, ["engineering"])
            a.pop("lines")
            a["series"][0].pop("points")
            b = await report(doc, ["engineering"])
            self.assertEqual(b["series"][0]["points"][0]["value"], 12)
            self.assertTrue(b["lines"])
            self.assertEqual(pool.fetch.await_count, 1)
            pool.fetchrow.return_value = None
            with self.assertRaises(HTTPException) as exc:
                await report(doc, ["sales"])
            self.assertEqual(exc.exception.status_code, 404)
            self.assertEqual(pool.fetchrow.call_args.args[-1], ["sales"])
            pool.fetchrow.return_value = {
                "indexed_at": 2,
                "access_group": "engineering",
            }
            pool.fetch.return_value[0]["text"] = "Tickets: 40"
            fresh = await report(doc, ["engineering"])
            self.assertEqual(fresh["series"][0]["points"][0]["value"], 40)
