# How to use Folio

Folio helps you answer three questions about a document. What matters? Where does the file say it? Who will follow up?

Start at **Open workspace** on the Folio home page. On a phone, open the menu in the top left to see the library and workspace tools. If you are running Folio locally, open [Report insights](http://localhost:3000/chat?view=insights). For an installation from source, see the [startup instructions](docs/folio.md#local-startup).

> **Before you upload**
> The **Shared demo** is visible to other demo users. Use the sample files there. Sign in and check the workspace name before adding your own files. Creating an account leaves demo uploads in the demo. Use non-sensitive data while evaluating the preview.

[Try a review](#try-a-review) · [Choose a workspace](#choose-a-workspace) · [Upload files](#upload-files) · [Read a brief](#read-a-brief) · [Check reports](#check-reports) · [Search and save evidence](#search-and-save-evidence) · [Invite teammates](#invite-teammates) · [Track work](#track-work) · [Connect other tools](#connect-other-tools) · [Try Pro](#try-pro) · [Troubleshooting](#troubleshooting)

## Try a review

Imagine a carrier says it delivered at least 95% of orders on time. You have the original report, a revised report and the service agreement. Use Folio to see which months need attention.

1. Open **Report insights** and select **Add sample reports**. Folio adds three sample files to the current library and selects the revised report.
2. Under **Check commitments**, open the delivery rule to read the agreement. Then select **June · 86%** to see the actual report row. Close the preview after each check.
3. In **Compare with**, select the earlier CSV if it is not already selected. Look for changes in May and June.
4. Choose **On-time delivery (%)** in **Chart metric**. Select a bar or row to inspect the underlying observation.
5. If you are signed in as an owner or editor, choose **Assign miss** beside June. Set an owner and due date. A useful task would be “Ask the carrier to explain the June revision and provide delivery logs.” Open **Follow-ups** to see the task and both sources.

### What you should find

| Question | Result in the sample |
| --- | --- |
| Which months missed the 95% minimum? | April at 94%, May at 90% and June at 86% |
| How large was the June gap? | 95% minus 86% equals **9 percentage points** |
| Did support tickets exceed the maximum of 150? | June had 187 tickets, **37 above the limit** |
| What changed in the June revision? | Delivery went from 95% to 86%. Tickets went from 109 to 187. |

The reports establish the size of the gap. To investigate its cause, ask for delivery logs or incident records.

You can also inspect the [original report](frontend/public/sample-operations-earlier.csv), [revised report](frontend/public/sample-operations.csv) and [service terms](frontend/public/sample-service-terms.txt) directly on GitHub.

## Choose a workspace

Select **Sign in** and then **Create account**. Use a unique username of 3–32 letters, digits, underscores or hyphens and a password of 12–128 characters. Store your password safely. This preview has no self-service password recovery.

| Choose | When to use it |
| --- | --- |
| **Personal** | Keep your own documents, evidence and follow-ups in a separate library. |
| **Team** | Share reports and assignments with a project group. |
| **Organization** | Maintain a company library and create separate internal teams such as Finance and Operations. |

Use the workspace name above **Upload document** to switch libraries. To create another one, open **Workspaces → Create a workspace**, choose the type, enter a name and select **Create space**. An organization owner can select a parent organization when creating a team.

Files and follow-ups belong to the selected library. Your saved evidence brief is personal within each library. A library group such as **sales** helps organize files. Use a separate workspace to restrict who can see them.

## Upload files

1. Select **Upload document** in the sidebar or **Upload report** in Insights.
2. Browse or drop a file. Choose its **Library group**.
3. Select **Upload and analyze**. The brief opens automatically. To revisit it, open **Report insights** and choose the file under **Current report**.

Folio accepts files up to **25 MB each**. The free upload dialog accepts one file at a time. Pro supports batches.

| File type | How to get useful results |
| --- | --- |
| PDF, DOCX, PPTX, TXT, Markdown | Use selectable text, clear headings and numbered instructions. Convert scans to searchable text first. |
| CSV, TSV, XLSX | Give every column a unique, nonempty heading. Use one observation per row. Save calculated Excel values and make the relevant sheets visible. |
| JSON | Use an array of objects with consistent field names for tabular analysis. |

Spreadsheets support up to 100 columns and 10,000 rows. Use a stable, unique first column such as an order ID when comparing versions. Keep units consistent. A literal `95%` and a plain number `0.95` have different units.

## Read a brief

- **Assignment or lab sheet** — Check the submission date, expand **Full requirement** for each task and inspect any constraints. If a field must have exactly 10 digits, Folio may suggest testing 9, 10 and 11 digits. These are suggested tests to run yourself.
- **Meeting notes or policy** — Look for decisions, risks, deadlines and required actions. Select a finding's source to read it in context. Choose **Assign** when a person needs to act.
- **Business report** — Review the highlighted changes and ranges. Open **Chart** to inspect the metric behind a finding.

Use **Copy brief** to copy the summary and references. Personal checklist ticks stay in the current browser. Use a follow-up for progress that teammates need to see.

The local analyzer uses extracted text, English-language patterns and numeric calculations. It can miss context or misclassify a sentence. Check dates, conditions and exceptions in the original document before acting.

## Check reports

Three controls answer different questions.

| Control | Question |
| --- | --- |
| **Compare with** | What did someone revise in the file? |
| **Check commitments** | Which reported values fell outside a written limit? |
| **Save target** | Which values should our team flag whenever it opens a matching report? |

### Compare two versions

Upload both versions to the same library. Choose the latest under **Current report** and the older one under **Compare with**. Click either side of a change to review it. Choose **Assign** on a change to attach the earlier and current evidence to one task.

Folio matches rows by a unique first column where possible. For text, it compares extracted lines. A change in formatting or row order can appear as a revision. Comparison checks up to 1,500 rows or lines and displays up to 100 differences.

### Check a spreadsheet against an agreement

Put each supported rule on its own line in a text document. For example, save the following as `service-terms.txt`.

```text
On-time delivery must be at least 95%.
Support tickets must be at most 150.
```

Upload that file and a spreadsheet containing the columns `On-time delivery` and `Support tickets`. Select the spreadsheet as the current report, then choose the text document under **Check commitments**.

Check the field names and units if a rule has no match. Folio checks populated numeric observations. Blanks, complex exceptions and rules split across multiple lines need manual review. It checks up to 24 explicit limits and shows up to 20 misses per rule, with the largest gap first.

### Save a recurring target

As an owner or editor, choose a **Chart metric**, set **Below** or **Above**, enter the numeric limit and select **Save target**. For the sample delivery metric, use **Below** and `95`. A value of exactly 95% meets that minimum.

Targets apply when a report with the same field name and unit opens in this library. They do not send background alerts. Use **Clear** to remove a target. Switch between bar and line views or download the plotted values as CSV.

## Search and save evidence

1. Open **New chat**. Choose **All files** or narrow the search to one document. You can also open a passage and select **Search this file**.
2. Use **Search** for a term such as `support tickets`. Select **Research** to look across different sources in the library. Research searches uploaded files only.
3. Open a citation. Use the previous and next arrows to read nearby passages, then select **Save passage**.
4. Open **Saved evidence**, give the brief a title and add notes. Save two passages to enable **Compare**. For example, compare the delivery clause with the June result.

**Local index** means Folio returns matching passages using keywords. AI-generated answers require a configured model and provider. Save important passages before leaving the page. Chats are temporary, guest notes last for the tab, and signed-in accounts can save up to 100 passages per library.

## Invite teammates

| Role | Access |
| --- | --- |
| Viewer | Read and search files, inspect reports and keep personal evidence. |
| Editor | Viewer access plus uploading, setting targets, creating follow-ups and updating progress. |
| Owner | Editor access plus managing members, invitations and integration keys. |

1. Switch to the team or organization you own, then select **Invite**.
2. Choose **Viewer** or **Editor** and select **Create invite link**. Use **Copy** before leaving the screen.
3. Send the link privately to one person. Folio does not send an email. Each link works once, expires after seven days and can be revoked under **Pending invitations**.
4. The recipient opens the link, signs in or creates an account, checks the workspace and role, then selects **Accept invitation**. They can also paste the link or code under **Workspaces → Join with an invitation**.
5. For an existing account, you can enter the registered username and choose **Add or update member**.

For an internal team, invite the person to the parent organization first, then to the team. Organization membership alone does not grant access to team files. Removing a person from an organization also removes their child-team memberships and associated personal evidence briefs.

> The private Cloud preview is accessible only to its owner. Other users need a deployed Folio address they can reach. A workspace invitation does not grant access to the Cloud environment.

## Track work

Choose **Assign** on a finding or revision, or **Assign miss** on a failed commitment. Write the expected outcome, select an editor or owner, confirm the due date and select **Create follow-up**. Everyone in the library can see the task and its sources.

Open **Follow-ups** and filter by **Mine**, **Active** or **Overdue**. Open the attached evidence before changing the status from **Open** to **In progress** or **Done**. Select **Refresh** to see updates from teammates.

## Connect other tools

The workspace owner opens **MCP & API**, enters an integration name and selects **Generate key**. Copy the key once into a secure secret store. A key gives read-only access to the **entire selected library** for 30 days. Create a separate key for each client and choose **Revoke** when access should end.

### Connect an MCP client

Choose **Streamable HTTP** in a compatible Model Context Protocol client. Copy the URL shown in Folio's **MCP plugin** panel. Configure the `Authorization` header with `Bearer` followed by a space and the key, using the client's secret settings. Start with `list_documents`, then try `search_documents` or `document_metrics`.

### Try the REST API

Use the deployed HTTPS origin and load `FOLIO_KEY` from your secret store. Replace the example domain. Keep the key out of frontend code, screenshots and Git.

```bash
export FOLIO_ORIGIN="https://folio.example.com"
curl --fail-with-body "$FOLIO_ORIGIN/api/backend/v1/documents" \
  -H "Authorization: Bearer $FOLIO_KEY"

curl --fail-with-body "$FOLIO_ORIGIN/api/backend/v1/search" \
  -H "Authorization: Bearer $FOLIO_KEY" \
  -H "Content-Type: application/json" \
  -d '{"question":"delivery"}'
```

Use an ID from the document list in `GET /api/backend/v1/insights/{document_id}` to retrieve a cited brief and metric series. The same authorization header is required. External integrations need access to the deployed server.

## Try Pro

Select **Upgrade to Pro** inside the workspace. Depending on the server configuration, checkout may offer Razorpay, UPI AutoPay or Stripe. Use the configured provider's test flow in this preview. For AutoPay, return to Folio and select **Check payment status** after approval.

Once the browser shows **Folio Pro**, try selecting multiple files in the upload dialog or use **Export brief** in Saved evidence to download a Markdown file. You can also export a conversation. The preview pass is browser-specific and does not upgrade the team. Clearing browser data can remove access. Keep billing in test mode until account-linked payments and recovery are ready.

## Troubleshooting

| What you see | What to try |
| --- | --- |
| A file disappeared after signing in | Check the workspace name and clear the library filters. Demo files remain in the shared library. |
| No matching passages | Search for a distinctive term from the file. Check the search scope and whether the original text is selectable. |
| A report has no chart | Use numeric cells, a clear header row or labeled figures such as `Revenue: ₹45000`. Text documents may produce a checklist or cited brief instead. |
| A rule has no matching field | Match the heading and unit, check for duplicate worksheet metrics and put one explicit limit on each line. |
| An invitation fails | Check the deployment address and parent organization membership. Ask the owner for a new link if the previous one expired, was revoked or was used. |
| An integration returns HTTP 401 | Check the Bearer header, key expiration and selected library. Ask the owner to replace a revoked key. |
| Checkout is unavailable | Ask the operator to verify the test configuration using the [development guide](docs/folio.md#pro-checkout). |
