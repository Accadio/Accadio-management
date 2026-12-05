# Pickup booking through verified packing

This private review starts at `87826ff` on `codex/booking-invoices-shifts`. The earlier checkout contained uncommitted inventory, purchasing and production-planning work. The booking checkpoint uses a separate Git worktree so those changes remain available for their own review.

## Open on Windows

Open PowerShell in your existing ACCADIO folder with Node.js 22.13 or later available. If you previously used portable Node from Downloads, restore it to this shell first.

```powershell
$node = Get-ChildItem "$env:USERPROFILE\Downloads" -Filter node.exe -Recurse | Where-Object { Test-Path (Join-Path $_.DirectoryName "npm.cmd") } | Select-Object -First 1
if ($node) { $env:Path = "$($node.DirectoryName);$env:Path" }
cd "$env:USERPROFILE\Accadio-management"
git fetch origin
git switch codex/booking-production-packing
npm.cmd ci
npm.cmd run db:local -- --persist-to .wrangler/booking-review
npm.cmd run dev -- --port 8793 --persist-to .wrangler/booking-review
```

Open http://localhost:8793 and keep PowerShell running. On later visits, repeat the portable Node setup if needed, change into the repository folder, and run the final command. The review database contains fictional records.

## Walkthrough

1. Sign in as Meera Nair in Packing. Choose **New order**. Keep **Counter Pickup**, enter the customer, due time, flavour, weight and price, and choose **Save order**. The detail shows the assigned order number. Choose **Submit to Production** and confirm.
2. In another browser profile, sign in as Ishan Roy in Production. Open the order on the dated sheet, accept it, assign the actual maker and record preparation, ingredient lots, batch reference and quality check. Release the cake.
3. In Meera’s open order, wait for **Record packing checks**. Compare the returned cake with the latest revision and confirm. Sign in as Leena Paul in a separate profile to independently verify packing.
4. Open the invoice number from Packing and from Anu George’s Admin order. Both show the same issued document and current balance. The internal packing slip remains available separately. Production sees **Packing Verified** and its production records.

## Verification

The repository suite runs with a fresh local D1 database and private R2 bucket. It exercises partial readiness, attribution to a different actual maker, stale revisions, independent verification and financial access control. Chromium separately exercised a one-line ₹1,000 pickup using four authenticated profiles, ordinary polling and the running Worker. The booking required no advanced fields. Packing and Admin read the same issued invoice, and a direct Production invoice request returned HTTP 403.

The privacy change removes financial terms and invoice identifiers from Production order responses. The polling change checks that the user still has the same detail panel open before rendering a delayed update. The demo covers local Chromium. Business-device and printer acceptance remain open.
