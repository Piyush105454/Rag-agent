# Folio development guide

The cloud draft installs Python 3.11, CPU PyTorch, the backend requirements, the verified cl100k tokenizer and the frontend lockfile. The database uses PostgreSQL 16 with pgvector. Use the existing checkout in /workspace/Rag-agent.

## Local startup

Start the database from the repository root. Run the migration after table creation because its indexes reference the tables. Piping the SQL also avoids permission problems with rootless Docker bind mounts.

```bash
cd /workspace/Rag-agent
docker compose up -d --wait --wait-timeout 90 postgres
docker exec rag_postgres psql -v ON_ERROR_STOP=1 -U rag -d rag_db -c 'CREATE EXTENSION IF NOT EXISTS vector'
(cd backend && ../.venv/bin/python -c 'import asyncio; from app.db.session import init_db; asyncio.run(init_db())')
sed '1s/^\xEF\xBB\xBF//' backend/app/db/migrations/001_init_pgvector.sql | docker exec -i rag_postgres psql -v ON_ERROR_STOP=1 -U rag -d rag_db
```

Run these commands in a backend shell. The browser workspace and its integrated MCP service run with this API. Use a separate shell only for the optional legacy SSE service.

```bash
cd /workspace/Rag-agent/backend
export XDG_CACHE_HOME=/workspace/.cache TIKTOKEN_CACHE_DIR=/workspace/.cache/tokenizer OMP_NUM_THREADS=2 LOCAL_SEARCH_ONLY=true MCP_PORT=8101
../.venv/bin/uvicorn app.main:app --port 8100
```

Start the optional legacy MCP process with `../.venv/bin/python -m app.mcp_server.server`. Add an SSE connection to a client on the same machine using `http://127.0.0.1:8101/sse`. For clients that launch subprocesses, set MCP_TRANSPORT to stdio and run the same module from backend. Both tools take a token argument. Use a short-lived HS256 JWT with sub, exp and a groups array signed by the server's JWT_SECRET_KEY. Configure a private random signing key of at least 32 bytes before sharing access. Keep credentials out of client configuration files, prompts and logs.

- `list_available_documents(token)` lists sources for the allowed groups.
- `query_company_docs(question, token)` searches those groups.

Start the web app separately.

```bash
cd /workspace/Rag-agent/frontend
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_BACKEND_INTERNAL_URL=http://127.0.0.1:8100 npm run dev -- -H 0.0.0.0 -p 3000
```

The landing page is at / and the workspace is at /chat. Upload a text PDF. The document brief opens automatically. Use New chat to search for a distinctive word. Check the page reference and upload the exact same file again to verify reuse. The filename, access group and contents all contribute to the upload identity.

Local mode runs PostgreSQL full-text search and returns excerpts. It skips embedding, reranking and generation. For semantic search, enable Hugging Face downloads and supply GROQ_API_KEY in cloud settings. Restart both Python services with LOCAL_SEARCH_ONLY=false. Check that /health reports embed_model_loaded and re-upload files indexed locally. Scans can require OCR dependencies and additional model downloads. The text path does not preserve complex table layouts.

## Personal workspaces

Open `/chat?account=signup` to create an account. Choose a username of 3–32 ASCII letters, digits, hyphens or underscores and a unique password of 12–128 characters. Sign in again at `/chat?account=login`. The profile button in the workspace header opens Sign out. The guest library remains shared. Signing up leaves existing guest documents and tab notes in the demo.

The backend startup creates `workspace_accounts` and `workspace_sessions` using the existing PostgreSQL connection. Passwords are hashed with scrypt and a random per-account salt. The HTTP-only browser cookie contains an opaque token with a seven-day lifetime. The server stores its digest and revokes it on logout. Serve the frontend over HTTPS through the built-in same-origin API proxy. Browser requests use the session cookie to authorize access and send the expected workspace ID to reject stale tabs. Private access groups are assigned by the server. Legacy JWT-based SSE tools can only read shared groups. The integrated Streamable HTTP endpoint uses separate library keys.

Personal accounts keep one editable brief of up to 100 passages. A save with an outdated revision fails to avoid overwriting another tab. Copy unsaved edits before reloading on a conflict. Chats are transient. Recovery, user-facing deletion, distributed rate limiting and account-linked billing remain launch work. Use non-sensitive samples in this preview.

## Pro checkout

Use Stripe test mode. Configure STRIPE_SECRET_KEY on the server, STRIPE_PRICE_ID for a recurring USD 19 monthly price, and APP_URL for the exact browser origin without a trailing slash. Restart Next.js. Test checkout, cancellation, batch file selection and Markdown export. The server rechecks payment, price and subscription status for exports. Batch selection is a UI convenience. Individual uploads remain available for free.

The receipt is an HTTP-only browser cookie. Clearing it or switching devices loses access. Before accepting live payments, implement account-bound subscriptions, recovery, cancellation and webhook reconciliation. Guests still use a shared demo library. Pro receipts are independent of sign-in, so different accounts using one browser can share a test pass. Do not expose it publicly or upload confidential material. Update the pinned Next.js version to a patched release before deployment.

## Checks

Run the backend tests with the tokenizer environment above from backend using `../.venv/bin/python -m unittest discover -s tests -v`. In frontend run `node --test tests/billing.test.cjs` for simulated Stripe checks and `npm run build` with the development server stopped.

## UPI AutoPay with Razorpay

Use [Razorpay Dashboard](https://dashboard.razorpay.com/) in Test Mode. Confirm that Subscriptions and UPI AutoPay are available for your merchant account. Create a monthly INR plan with a billing interval of one month. The checkout requests up to 12 monthly charges. The first payment starts on authorization. Razorpay controls the payment methods displayed for each customer.

Configure these values on the Next.js server in environment settings.

| Setting | Value |
| --- | --- |
| APP_URL | Exact frontend origin including scheme and any port, without a trailing slash |
| RAZORPAY_PLAN_ID | Test plan identifier beginning with `plan_` |
| RAZORPAY_AMOUNT_PAISE | Monthly price in paise. For example, ₹1,499 is `149900` |
| RAZORPAY_BASIC_AUTH | Secret containing the standard Base64 encoding of `KEY_ID:KEY_SECRET` with no newline or Basic prefix. Use test credentials from Account & Settings → API Keys. |

Generate the Base64 value privately on your computer. For example, on macOS, run the following command in a private terminal to copy it directly to the clipboard. The prompts hide both values.

```bash
python3 -c 'import base64,getpass,sys; pair=getpass.getpass("Key ID: ")+":"+getpass.getpass("Key secret: "); sys.stdout.write(base64.b64encode(pair.encode()).decode())' | pbcopy
```

Base64 is reversible. Paste the result only into the secret field, clear the clipboard and keep it out of logs, screenshots, chat and public environment variables. Cloud restricts this binding to api.razorpay.com. Save the environment settings, publish the draft and restart Next.js with the applied settings.

In Pricing, select UPI AutoPay. The server checks the configured price against the monthly plan before opening Razorpay in a new tab. Complete the test checkout and return to the original browser. Choose **Check payment status**. Folio verifies the subscription with Razorpay before enabling Pro. Unpaid or pending subscriptions do not grant access. The browser cookie is required, so closing a private session or clearing cookies can lose access without cancelling the mandate. Manage subscriptions in Razorpay Dashboard. Keep this integration in test mode pending the account, cancellation and webhook work described above.

## Razorpay Standard Web Checkout

The Next.js server handles one-time orders, separately from Stripe subscriptions and Razorpay UPI AutoPay. The Pro pass lasts 30 days from payment creation. Configure automatic capture in the Razorpay test dashboard. No Stripe price ID, Razorpay subscription plan or Base64 credential is required for this option.

In the ignored file `frontend/.env`, set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` from the same test account. Set `NEXT_PUBLIC_RAZORPAY_KEY_ID=${RAZORPAY_KEY_ID}`. Set `RAZORPAY_AMOUNT_PAISE` to an integer of at least 100. The sample Pro price is 149900 paise (₹1,499). If AutoPay is enabled it shares that amount. Only the key ID goes to the browser. Keep secrets out of Git and Docker layers. For containers, inject variables at runtime and make the public key ID available for the frontend build. The API needs the raw server secret for local HMAC computation. A proxy-only token cannot sign callback data.

1. Run `cd frontend`, then `npm ci` and `npm run dev`. Restart after changing keys. Set APP_URL to the exact browser origin if using a custom domain.
2. Open Pricing and select **Pay with Razorpay** using the displayed price. Choose a supported test payment method in the modal. Test dismissal, failure and a successful test payment.
3. The browser submits the advertised amount to `POST /api/create-order`. Folio checks the server price and stores a signed, HTTP-only order receipt for one hour. Use the same browser tab for the payment and verification.
4. Checkout posts its payment ID, order ID and signature to `POST /api/verify-payment`. The server validates the signature against the original order and checks capture, amount, currency and order association through Razorpay. An authorized payment awaiting capture returns HTTP 202. Use **Retry verification** without starting another order.
5. Verify that the same browser reports Pro from `GET /api/plan`. Run `node --test tests/billing.test.cjs` for simulated provider tests.

The pass is a signed browser cookie. Losing it loses access. Refunds after verification do not revoke it automatically. Add durable account-linked payment records and webhook reconciliation before accepting real payments. Rotate any credentials exposed in messages or logs.

## Research and evidence

Open the interactive demo at `/#demo`. Its sample datasets and keyword filter run in the browser. Open `/chat` to search uploaded documents. Standard local search shows up to three matching pages. Research selects up to eight pages, preferring complete matches within each file and showing the first result for each file before additional results from the same file. Single-file and Research queries always use PostgreSQL full-text search, including in deployments with AI enabled. Neither mode browses the web.

Click a document or page citation to open extracted text. Navigation follows indexed passage order. Save results, open Evidence and choose Compare after saving two passages. Guests keep notes in session storage. Personal workspaces save the current brief in PostgreSQL. Pro can export a Markdown brief containing the title, all saved passages, page references and notes. Check quotations in the original documents before sharing, since excerpts can omit intervening words and extraction can change formatting.

For integration tests, start PostgreSQL and run the following commands from the repository root. The research tests use temporary tables scoped to each connection.

```bash
(cd backend && FOLIO_TEST_DB=1 TIKTOKEN_CACHE_DIR=/workspace/.cache/tokenizer ../.venv/bin/python -m unittest discover -s tests -v)
(cd frontend && node --test tests/*.cjs && npm run build)
```


## Report review

Open `/chat?view=insights` and choose **Add sample reports** to add two demonstration CSVs and their service terms to the selected library. **Check commitments** shows the three missed delivery targets and one ticket overage. Click the written rule and the June result to verify both. Choose **Assign miss** to create a follow-up with the clause and row attached.

For your own files, put each limit on a separate line in a text document, for example `On-time delivery must be at least 95%.` or `Support tickets <= 150`. Upload the agreement and report into the same library. Choose the report and select the agreement under **Check commitments**. Names must match after normalizing whitespace, hyphens and case. Units must match, including percent signs. Multiple matching fields, including duplicate worksheet metrics, require manual review. Folio checks only populated numeric values. Missing records, exceptions to a rule, complex clauses, and obligations expressed across multiple lines require human review. Up to 24 explicit limits from the first 1,500 lines are checked. At most 20 misses per rule are shown in order of gap size. Use these results for screening and review any legal obligations separately.

The **Compare with** selector is independent of the agreement check. Use it to select an earlier version of the report. The chart selector chooses the numeric field. Select a bar or table entry to open indexed text, or download the plotted series as CSV. Signed-in editors can save a threshold and assign a follow-up to a workspace editor or owner. A target compares observed values strictly above or below the chosen value and matches the same field name and unit in that library on future views. Percentage changes in the chart are percentage points. Means are unweighted. Blanks are omitted.

The uploader accepts PDF, PPTX, DOCX, TXT, Markdown, CSV, TSV, XLSX and JSON. Files are limited to 25 MB. For spreadsheets, use unique non-empty column headers, up to 100 columns and 10,000 rows. Excel formulas need saved values. Only visible worksheets are read. Use a stable unique first column for row-level version matching. JSON arrays of objects are treated as records. In document text, use labeled values such as `Returns: 4%` or pipe-delimited tables. The brief ranks relevant passages and reduces repeated material using word overlap and topic diversity. English-language cues distinguish possible risks, dates, decisions and obligations. Numbered assignments can produce a checklist with constraints, references and suggested boundary tests. Checklist progress is stored in this browser per account, library and version. For tracked work across devices, assign a follow-up. The local analyzer uses the extracted text, requires no model key, and may miss context. Verify dates and instructions against the original source. Record, block and slide numbers refer to indexed order. Open the linked passage for the original row and worksheet where available. Scans, chart images and complex PDF tables may need conversion before analysis.

The report endpoint returns a cited brief and up to 24 numeric series. Chronological comparisons require recognized, strictly increasing periods. Unordered data shows ranges. Repeated categories are summarized for tables lacking numeric series. Text briefs examine up to 500,000 characters and 1,800 candidate sentences, with up to 12 ranked excerpts or 80 tasks. Small reports are cached in process for five minutes, with up to 24 snapshots. Each request rechecks the authorized library and the database revision. Revision comparisons use up to 1,500 rows or extracted lines and show up to 100 differences. Text comparison uses up to 480 characters per line. Check original files for ambiguous data. Up to 12,000 indexed chunks can be analyzed per report.

## Workspaces and integrations

At sign-up choose Personal, Team or Organization. The workspace switcher also creates additional libraries. Organization owners can create internal teams. Owners can add existing Folio usernames or choose **Invite** and create a viewer or editor link. Copy the link before leaving the page and share it privately. Any eligible signed-in holder may redeem it, so create one link per person. No invitation email is sent. Recipients can sign up from the link, review the role and explicitly accept. They can also paste the link under **Workspaces → Join with an invitation**. Pending links can be revoked, expire after seven days and are limited to 50 per workspace. The new `folio_invites` table stores only a digest of each token. The Cloud preview is private to its owner. Real teammates need an accessible deployment with the same backend. Add members to the parent organization before giving them access to a child team. Parent membership alone gives no access to team reports. Removing an organization member also removes child memberships and their associated personal evidence briefs. Owners manage access. Editors and owners can upload, set targets, create follow-ups and update their status. Viewers can read and keep their own notes. Action titles and sources are visible to library members. Keys are restricted to owners.

In the workspace, open **MCP & API** and generate a named key. Its value appears once. A key lasts 30 days and grants read-only access to all documents in that library. Revoke unused keys. Never put keys into public client code. Use an Authorization header with a Bearer token for all requests. The Cloud preview is owner-only. To connect external applications, deploy behind HTTPS and use the deployed origin. These paths assume the Next.js proxy.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/backend/v1/documents` | List allowed document IDs |
| `POST /api/backend/v1/search` | Supply a JSON question and optional document_id to get ranked passages |
| `GET /api/backend/v1/insights/{document_id}` | Retrieve metric series and source references |
| `/api/backend/mcp` | Streamable HTTP MCP with list_documents, search_documents and document_metrics |

Store the secret in a server environment variable. For example, a script with FOLIO_KEY and FOLIO_ORIGIN configured can query the library with this command.

```bash
curl --fail-with-body "$FOLIO_ORIGIN/api/backend/v1/search" -H "Authorization: Bearer $FOLIO_KEY" -H "Content-Type: application/json" -d '{"question":"delivery"}'
```

The workspace Upgrade panel reuses the configured payment providers. Test-mode billing remains per browser. Never charge customers until entitlements are tied to accounts and webhooks, revocation and recovery have been validated.
