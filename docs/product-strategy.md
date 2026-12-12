# Folio pilot and pricing plan

## First paid use case to validate

Start with a logistics or ecommerce operations lead who receives a carrier report every week. The buyer needs to know which service commitments were missed, whether the data changed after submission, who took responsibility, and which issues remain unresolved. Folio can turn two files into a review with the original evidence still attached.

The alternatives to test against are the actual team workflow in a spreadsheet, messaging app and issue tracker, plus any document assistant the team already uses. The reason to switch is measurable time saved between receiving a report and assigning a verified exception. Competitors can offer overlapping features. No exclusive capability or proven willingness to pay is assumed.

**Pilot with a carrier review**

1. Create an organization and a Delivery team. Create a single-use invitation for a colleague, first to the organization and then to the team. Give them editor access in Delivery.
2. Choose Report insights and Add sample reports. Folio opens two synthetic monthly CSVs and the written service agreement. Compare the revised May and June results against the first version. June delivery changed from 95% to 86% and support tickets changed from 109 to 187.
3. Open Check commitments. The 95% minimum flags April, May and June. June also exceeded the 150-ticket maximum by 37. The monthly figures alone cannot establish why delivery fell. Ask the carrier for evidence before drawing a conclusion.
4. Choose Assign miss for June. The written clause and the June row travel with the task. Have the colleague open the evidence, investigate, and update the status. Review overdue work the following week.

**How to test the business case**

Recruit three operations leads with at least two reporting cycles each. Use public or sanitized files. Time report receipt to first verified assignment, count missed exceptions against a manual check and measure how many assignments are closed by their due dates. Ask whether they would run the next weekly review here and whether their manager would pay for a shared workspace. As an illustrative calculation, saving 90 minutes each week at ₹600 per hour is ₹3,600 over four weeks. Compare the measured value with the cost of onboarding, file cleanup and review. Do not present this example as observed savings.

The preview currently offers a browser-based individual Pro pass for batch uploads and Markdown exports. Team subscriptions are a possible future offer. Test whether buyers value recurring checks, shared resolution history and integrations before building billing per member. Thresholds run when someone opens a report. Email alerts, scheduled monitoring, automatic ticket creation, SSO and audit-grade event history remain future work.

## Secondary pilot for analysts

Start with independent analysts who assemble client reports from PDFs and presentation decks every week. A concrete task for the pilot is to check a customer retention claim against a survey and a quarterly review, explain a discrepancy and deliver a short brief with page references. Use sample files during the preview.

The hypothesis is that analysts will pay to reduce the time spent checking and packaging evidence. No customer interviews, conversion results or competitor price comparisons are available yet.

## What the public projects suggest

These observations come from project documentation. The product decisions are recommendations for Folio.

| Project | Published capability | Implication for Folio |
| --- | --- | --- |
| [AnythingLLM](https://github.com/Mintplex-Labs/anything-llm) | Drag-and-drop uploads and cited chat | Keep the first search and citation free. |
| [RAGFlow](https://github.com/infiniflow/ragflow) | Multi-step retrieval and traceable references | Let people open the exact evidence and read surrounding material. |
| [PaperQA](https://github.com/Future-House/paper-qa) | Separate paper search, evidence gathering and answer generation | Make evidence selection an explicit, editable step. |
| [Open Notebook](https://github.com/lfnovo/open-notebook) | Sources, notes and cited conversations | Pair each quotation with a note explaining its relevance. |
| [Onyx](https://github.com/onyx-dot-app/onyx) | Permissions and metadata across connected sources | Require private workspaces and tests for access isolation before team sales. |
| [Dify](https://github.com/langgenius/dify) | Retrieval pipelines, model management and observability | Track latency, retrieval quality and cost separately. |
| [GPT Researcher](https://github.com/assafelovic/gpt-researcher) | Cited reporting using web and local research | Treat web research as a future opt-in feature with URL citations and cost limits. |
| [Khoj](https://github.com/khoj-ai/khoj) | Recurring research and notifications | Investigate weekly changes across report versions if customers repeat the task. |

## Pilot

1. Recruit five analysts who regularly use two or more source documents. Ask them to describe their last deliverable, the time it took and how they checked it.
2. Observe them doing a comparable task with sample PDFs in Folio. Let them find Upload, Research, Evidence and Compare without hints. Record time to the first verified passage, time to the finished brief, incorrect references and points of hesitation. Ask which controls were easy to miss and whether they could distinguish selected states without color.
3. Compare completion time and citation errors with their current process using a second, equivalent set of files. Alternate task order across participants. Ask to see what they would actually send to a client.
4. Offer a follow-up session a week later. A suggested early decision rule is that at least three of five should return with another task and two should request a paid pilot. This small test guides the next interviews and cannot establish market demand.
5. Track the steps from demo to upload, citation opened, two passages saved, brief exported, paid activation and repeat export. Measure anonymous events with consent. Keep file names, contents, queries, notes and payment details out of analytics.

## Pricing experiment

Keep single uploads, source checking and comparison free. Test the existing ₹1,499 one-time 30-day pass for batch uploads and Markdown exports with professional users. If buyers hesitate, ask which deliverable they need and test an additional format such as Word before reducing the price. A separate student offer needs its own interviews.

At ten paid passes, gross receipts would be ₹14,990. Subtract refunds, applicable taxes, processor fees, compute, storage, model usage, support and acquisition costs to estimate net contribution. Break-even passes equal fixed monthly costs divided by contribution per pass, rounded up, provided that contribution is positive. A pass does not automatically renew. These are arithmetic examples, not a revenue forecast.

## Before taking money

- Require personal accounts for customer data. Remove or restrict shared uploads before public deployment. Keep testing isolation across uploads, search, passage lookups, exports and MCP. Add storage limits, deletion, retention controls and recovery.
- Rotate exposed test credentials. Patch framework dependencies. Configure a verified merchant account and server-only secrets. Reconcile payments with signed, idempotent webhooks and persistent account entitlements. Test declines, duplicate callbacks, pending capture, refunds, expiry and recovery on a second device.
- Publish the privacy policy, terms, refund policy, support contact, price and renewal conditions. Complete an end-to-end provider sandbox purchase and verify that only a captured payment grants access.
- Benchmark a representative file set. Record duplicate and first-time indexing separately, and check default search and Research at the 50th and 95th percentiles. Include scanned PDFs and tables in the quality review.
