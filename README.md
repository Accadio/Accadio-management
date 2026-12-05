# ACCADIO Operations

Staff software for ACCADIO – The Bake Cafe, Caramello Cakestry and Lavanya Bakery. The first review milestone covers cake order fulfilment. The Worker stores shared records in D1 and private design and delivery photos in R2. The demo branches, balances and people are fictional.

Normal startup uses `npm run db:local` and `npm run dev`. Sign in with a provisioned staff account. Production requires the existing live D1 and private R2 bindings. The checked-in resource names identify the development resources. Switching modes does not convert or remove records. Keep live records in their own database.

## Run a private local demo

Use Node.js 22.13 or later. Run these commands from the repository root.

```sh
npm ci
npm test
npm run dev:demo
```

Open the localhost URL printed by Wrangler, choose an account under **Test workspace accounts**, and select **Sign in**. Use separate browser profiles to keep multiple roles signed in. The first sign-in provisions the practice accounts, branches and shift assets. Choose **Web Controller** to open **Control Centre** in the test environment. The order list starts empty. Wrangler persists local D1 and R2 in the isolated `.wrangler/development-demo` directory. `npm test` uses a separate fresh database and bucket.

Migration `0007_test_workspace_archive` records confirmed legacy test orders in `order_archive` and leaves their original records in place. Review `demo_archive_review` for IDs that could not be classified. To reverse an individual archive entry in the test database, remove its row from `order_archive` after checking its audit and stock history. Released stock must be reserved again through Ready Stock. Apply this migration to each environment before serving the updated Worker.

Apply migrations `0009_account_settings` and `0010_business_profile_print` before serving the Business Settings update. Admin and Owner can create one-time invitation and reset links from **Business Settings → Staff & Access**. Links expire in an hour and staff set their passwords directly from the link. Administrators share the links privately. Only owners can grant Admin access. Every role can change its own password under **My Account**.

### Ask Ezzu

Apply migration `0012_ezzu_branch_hours_audit` to retain the actor and before/after values when branch hours are saved. **Ask Ezzu** is the green bottom-right launcher on signed-in screens, including open orders. The chat opens in a full-height desktop sidebar or full-screen on a phone. Close preserves the active conversation and composer draft in the current tab. History lets you switch between conversations in that tab. Conversations clear when the page reloads, the account or workspace changes, or access scopes change. There is no server-side transcript store. Workspace filters supply branch context. When an all-branches result has multiple matches, Ezzu only offers authorised records with their branch labels. Order follow-ups reuse the last verified reference and check current access again on the server. Built-in help and permission-scoped record answers work without a provider.

Ezzu’s curated business glossary is in `src/ezzu-knowledge.js`, based on the 2 December 2026 ACCADIO reference. Update stable background and terminology there. Keep current offers in approved sources, app instructions in the help index, and balances, availability and account grants in their existing authorised data paths.

For live chat, apply migration `0013_ezzu_usage`. Set `EZZU_PROVIDER` to `gemini` (default), `openai` or `groq`. Add the matching server-side secret and, optionally, specify a model enabled for your account.

| Provider | Server secret | Model override |
| --- | --- | --- |
| Gemini | `GEMINI_API_KEY` | `EZZU_GEMINI_MODEL` |
| OpenAI | `OPENAI_API_KEY` | `EZZU_OPENAI_MODEL` |
| Groq | `GROQ_API_KEY` | `EZZU_GROQ_MODEL` |

On Sites, use **Environment variables**, mark the key as a secret, then deploy to activate that revision. On your own Worker, use `npx wrangler secret put` with the matching key name. For local testing, use the untracked `.dev.vars` file. Open **Business Settings → Assistant Sources & Feedback → Test connection** as Admin to verify the deployed configuration. General chat submits up to four recent general-chat turns. ACCADIO record lookups and built-in help stay local.

With Gemini, set `EZZU_GOOGLE_SEARCH=1` only if the model and project support grounding. Public weather and news requests send a fixed public query. Keep customer data, passwords and keys out of general questions.

For screenshot help, enable `EZZU_GEMINI_IMAGES=1` only with a configured Gemini model that accepts images. Staff can review or remove a PNG, JPEG or WebP up to 1 MB before sending. Only the attached image and its question go to Gemini. Screenshots and app records are excluded from conversational history and Google Search. The Admin source panel shows current provider configuration without showing the key. Use **App guide** in the Ezzu header to browse guidance for the signed-in role. The same handbook answers named-screen questions and remembers the active help topic for follow-ups in the current chat. Maintain the screen, field and workflow guidance in `src/ezzu-help.js` alongside route and form changes. Live records are queried separately with the active account’s permissions.

Apply migration `0014_ezzu_sources_and_feedback` in each environment. In **Business Settings → Ezzu Sources & Feedback**, verify and save the official website and Instagram profile URLs, then approve individual public pages or posts with dated excerpts. A promotion must have an expiry date. Ezzu uses the approved content and links to the original. There is no automatic Instagram feed or website crawl. Changes to a configured Instagram profile require fresh approval for that profile’s posts. Configure live and test sources independently. The Admin view counts recurring categories, not chat text. Feedback is grouped by role and restricted to the current environment.

## Walk through the milestone

1. **Packing Controller · Packing.** Book a cake order, add two cake lines, choose a brand and the booking and fulfilment branches, add a due time and save the draft. Attach a design photo if needed, then submit to Production.
2. **Cake Production · Production.** Accept the order and assign the lines to Bake Production. **Bake Production · Production** records each line’s actual batch, ingredient lots/usage and quality release. Releasing only the first line keeps the order in preparation. Releasing the second puts the order in the Packing queue and creates an alert.
3. **Packing Controller · Packing** records and verifies the packing checks. Open the customer invoice and internal packing slip from Documents. The internal slip includes a staff handover QR. Scanning opens the order after sign-in for authorised staff. The receiving rider still has to confirm custody.
4. **Packing Controller · Packing** confirms the dispatch details and assigns a demo rider. **Delivery CA29 or Delivery AC69 · Delivery Riders** opens an assigned delivery, accepts pickup, starts the delivery, marks arrival and records receiver confirmation and an optional photo.
5. **Packing Controller · Packing** marks the delivered order Completed. View the separate payment status and balance. Report a receipt under Payments & settlement. Any scoped Admin can verify it. A rider with verified cash can report a partial handover for verification.
6. **Najad Ajmal**, **Ansiya**, and **Adnan** in Admin can review scoped orders, receipts and cash handovers.

English interface labels accept Unicode values, including Malayalam inscriptions. Dates and times use Asia/Kolkata. Amounts are stored in integer paise. Browser print views support A4 and a fixed-width thermal layout.

## Acceptance and next work

| Brief | Current checkpoint |
| --- | --- |
| A | Automated checks cover the four staff roles, three rider accounts, branch/brand guards, order ownership and unauthenticated requests. Workspaces use polling for alerts. |
| B | Tested concurrent acceptance, named makers, partial readiness, repeat-safe alert acknowledgement, the two-day reminder and re-verification after an inscription change. Audible alerts need a browser user gesture. Broader amendment workflows and a full ingredient stock ledger are pending. |
| C | Finished-cake recording and atomic order-line reservations are available. Wastage/photo enforcement and partial branch receipts are pending. |
| D | Tested separate print documents, access to proof, reassignment before custody, repeated custody requests, failed delivery and inspected return. QR renders on the internal slip. Device camera scanning, physical printing, partial dispatch and OTP/signature proof are pending. |
| E | Tested unpaid completion, verified advances, split UPI/cash receipts, an independently verified partial cash handover, duplicate retry and overdue settlement alerts. Payment provider matching, adjustments/refunds, credit and settlement exception review are pending. |
| F | Tested Owner versus ordinary Admin, Packing, Production, rider and anonymous access at the fleet endpoint. Google Maps, live ingestion, routing history, device/shift registration, native Android foreground tracking and all physical-device tests are pending. |
| G | The app has role-scoped report filters and browser print views. Purchasing, stock issues, counts, fuller QC, branch profitability, Tally mapping, PDF/XLSX exports, printer configuration and staging restore are pending. |

**Next implementation task.** Add mandatory wastage evidence and partial branch receiving against the finished-cake ledger. Track dispatched, received, extra, damaged and short quantities before moving to purchasing and broader financial reports.

For live use, provision separate D1 and R2 resources, configure staff identity, privileged MFA, device/session management, recovery, business settings and payment policies, and keep demo mode disabled. The local Wrangler file uses local demo bindings. A hosted demo uses its own owner-only Sites access policy and demo environment. No customer messaging runs in this checkpoint.

## TV Mode, visual update and Ready Stock

See the [update review and laptop walkthrough](docs/update-verification.md) for the branch and IST scope, manual and idle entry, access lock, verification evidence and remaining work.

### Web Controller and device setup

The designated account enters **Control Centre** at `/control`. The designation is separate from the four operational roles. The migration creates no staff accounts and grants no access. In the live environment, configure `WEB_CONTROLLER_USERNAME` with the confirmed username. An Admin can then use **Business Settings → Staff & Access → Invite staff**, select **Web Controller**, and choose the account’s authorised brand and branch/counter scopes. Send the resulting one-time password link privately. The invitation creates a dedicated account named **Web Controller** and designates it in the same transaction. There is one designated account per environment. The account must have no existing operational assignments. Keep the local demo database separate from the live database.

**Control Centre → Users & Access** manages scoped accounts and opens the activity log. **View as Workspace** uses the Controller’s own scopes and opens a read-only queue, with an explicit Exit action. **Order Sync** shows the saved event history. **Operations Overview** links to read-only order summaries. Routine payment verification remains in Admin. Sync and operations show the latest 200 scoped active records. Website Health checks connectivity and identifies recorded pending handoffs. End-to-end sync delivery remains **Not checked** without external monitoring.

Each role can open **Home → Enable Notifications** or **My Settings**. Device notifications use the app's existing live updates while a signed-in page is running. There is no background push subscription. Notification previews show only a generic reminder. The Home bell works independently of device permission. Install prompts and notification permission are separate. **My Settings → Install ACCADIO** shows a manual browser path where the native install prompt is unavailable.


### Printing orders

Set **Business Settings → Thermal Printing** to the roll width, usable width and margin your printer supports. Save, then open a document preview and use **Test Print**. In the print dialog use the matching roll, actual size and printer scaling, and turn off browser headers and footers.

Submitting a customer order issues its invoice number immediately. The same order contains the production and packing documents. Use **Print** or **Download PDF** for the saved thermal width. The customer invoice also offers A4. Print and PDF requests appear in **Order History**. Older invoice revisions remain available there. A changed order or rider must be reopened before printing an already-open preview.
