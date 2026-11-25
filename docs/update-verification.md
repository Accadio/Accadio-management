# ACCADIO update review

This update starts from the merged first milestone at `1184f25e82c9a30ab07c1bb43640fb4912dde74d`. Its tree matched the earlier `0d9e20f` checkpoint. All seven pre-update automated checks passed and the original Worker started with local D1 and R2. The updated Worker uses an additive migration. Existing orders, document numbers, financial entries, assignments and audit events remain in their original tables. A local upgrade against a populated review database preserved all 8 order, 3 payment and 16 audit rows exactly. The updated automated suite passed all nine checks.

## Run and review privately

Install Node.js 22.13 or later. Clone or open the private repository and check out the review branch:

```sh
git fetch origin
git switch --track origin/codex/accadio-tv-mode
npm ci
npm test
npm run db:local -- --persist-to .wrangler/tv-review
npm run dev -- --port 8793 --persist-to .wrangler/tv-review
```

Open `http://localhost:8793/` on the laptop running these commands. Wrangler uses a separate fictional database and bucket under `.wrangler/tv-review` in this walkthrough.

1. Choose **Anu George** or **Kiran Joseph** on the fictional sign-in page, then choose **TV Mode** in Admin/Owner. Select **ACCADIO Central Kitchen** and **Open TV Mode**. Use the laptop’s display settings to mirror its screen when a TV is connected.
2. **In Preparation**, **Ready to Pack**, **Out for Delivery**, and **Completed** count orders due on the displayed IST business day, across the eligible brands at the chosen fulfilment branch. **Urgent orders** lists up to three open orders due that day or earlier, oldest first. Select **Lavanya Demo Counter** before entry to try the empty board.
3. Leave fullscreen and reload. The display remains locked. Use **Unlock Admin** with the same fictional account, `owner.demo` or `admin.demo`, and the demo-only password `BakeCafe-demo-26`. The board updates from D1 every 10 seconds while reachable and keeps the last successful refresh time if viewing goes offline.
4. Open a second browser profile on the same URL and sign in as **Ishan Roy**. Open `AC-1048`, record batch and ingredient details, and release the cake after its quality check. Watch the central board’s count change. **Meera Nair** can see the released cake enter **Ready to Pack** in Packing. **Arun Varghese** can pick up `AC-1046` and see his delivery timeline advance after the server confirms custody.
5. To test idle entry, enable it in Admin/Owner → **TV Mode**, set a short interval, and start a booking without submitting. Leave the tab in view. Unlock to recover the unfinished form. The temporary draft is account-scoped and redeemable once from the initiating tab for up to 24 hours. Pending photo attachments, when selected, use the private R2 bucket.

6. As **Ishan Roy**, open **Ready Stock** and release a fictional batch with its actual maker, brand, fulfilment branch, exact flavour and weight, quantity, expiry and QC confirmation. As **Meera Nair**, open a matching order line and choose **Ready stock**. Confirm the first-expiring usable batch. Open **Ready Stock** to see the red allocation, order reference and inscription. Staff can release an allocation before dispatch with a recorded reason.

The demo uses the ACCADIO text wordmark and cake icon. The source checkout contains no original logo assets. The Cloud environment for this review has no authenticated HTTP preview or forwarding port configured.

## What changed

- `public/app.css` defines the shared gradients, labelled statuses, sizes and motion durations. `public/app.js`, `public/tv.js`, `public/print-guard.js` and `public/index.html` implement the workspace motion, scoped board, browser lock transition and form restoration.
- `src/tv.js`, `src/auth.js` and `src/worker.js` implement the minimal feed, account-level lock, reauthentication, private draft storage, and protection for existing routes. `src/shared.js` shares the bounded file read with the original evidence workflow.
- `drizzle/0002_tv_mode.sql` adds the lock and draft tables. `scripts/build.mjs` includes the display and print guards.
- `src/stock.js` and `drizzle/0003_ready_stock.sql` add scoped batch recording and atomic reservations. `tests/workflow.test.mjs` covers the original workflow, TV lock and last-cake race.

## Browser evidence

The captures come from Chromium running the repository development server with fictional records.

| View | Evidence |
| --- | --- |
| Admin laptop, 1440×900 | [Workspace gradients](verification/laptop.jpg) |
| Active TV board, 1920×1080 | [Central Kitchen](verification/tv-1920.jpg) |
| Paused updates, 1920×1080 | [Last successful refresh](verification/tv-stale.jpg) |
| Mobile, 390×844 | [Empty board](verification/mobile.jpg) · [Rider home](verification/rider-mobile.jpg) |
| Live release | [9-second recording](verification/tv-queue-update.mp4) |
| Ready Stock, 1440×900 | [Reserved batch, order and inscription](verification/ready-stock.jpg) |

Chromium passed manual fullscreen entry, idle entry with a booking draft, fullscreen refusal, empty and paused feeds, reload, browser Back, leaving fullscreen, a second open Admin tab, incorrect and correct credentials, and reduced motion. A real Production release of `AC-1048` moved the board’s Ready to Pack count from 1 to 2. A Rider pickup advanced the timeline after the server returned success. An already-open invoice tab cleared its content during TV Mode and revalidated after unlock. Packing’s 250 ms row transition preserved an unfinished search and keyboard focus. For the navigation samples at 1440×900 and 390×844, both 95th-percentile frame intervals were 16.7 ms. The respective maxima were 33.4 ms and 16.8 ms. Chromium used simulated viewports. Physical screen mirroring and performance on the business laptop still need on-site verification.

## Acceptance and remaining gaps

| Check | Result |
| --- | --- |
| A | Passed in the D1/R2 workflow tests. Four roles, three separate riders, role and branch checks, scoped requests and private access. Staff and TV data use polling. Export endpoints are pending. |
| B | Passed concurrent acceptance, separate maker attribution, partial line readiness, deduplicated ready acknowledgement, two-day reminders and stale-revision blocking. Broader material amendments, recipe planning and a stock-linked production batch journal remain open. |
| C | Passed the scoped last-cake concurrency test, exact flavour/weight/quantity matching, first-expiring eligible batch, batch trace, inscription, and audited release. Wastage evidence and partial branch receiving are pending. |
| D | Passed the separate invoice and packing views, custody replay, wrong-rider rejection, proof, failure, returns and reassignment. Camera scan and physical print tests, partial dispatch and OTP/signature setup remain open. |
| E | Passed unpaid completion, ₹400 verified advance, split UPI/cash receipt, ₹250 verified handover with ₹150 cash held, and overdue escalation. Provider matching, approved adjustments, credit and dispute review are pending. |
| F | Passed negative access tests for the Owner-only fleet route. Maps, active tracking, native Android, route history and physical device tests require implementation and approved devices and provider configuration. |
| G | Role-scoped filters, line-level QC and print views are available. Stock issues, purchase approval, independent supplier payments, blind counts, full QC inspections, reconciliation, PDF/XLSX, Tally mapping, physical Malayalam printing and staging restore are pending. |
| H | D1/R2 tests cover the response field allowlist, branch and business-day scope, overdue carryovers, empty counts, two distinct sessions, blocked direct routes, reauthentication, session rotation and private text/photo draft recovery. See browser evidence below. |

**Next checkpoint.** Add a finished-cake stock movement journal tied to the existing lot and reservation IDs. Add a wastage action with mandatory private photo and reason, and a branch transfer/receipt action that records actual quantities, extras, damage and shortages. Test concurrent receive and retry against the ledger before wiring purchasing and blind counts. Current Ready Stock covers batch release and reservation; physical depletion at dispatch, multi-lot allocation, transfers and reconciliation still need the movement journal.

Before a live rollout, configure real staff provisioning and privileged MFA, equipment and printer settings, backup and restoration, and provider credentials and approvals. The current repository review uses local infrastructure and fictional records.
