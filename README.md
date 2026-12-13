# Offline Billing Management

A mobile-first GST billing and stock management app built for a wholesale and retail business that needs to raise invoices away from the office. This portfolio edition uses fictional records and leaves out the private application’s data and invoice files.

The project covers B2B and B2C billing, import of past bills, customer and product lookup by short code, and a local stock ledger. Next.js, React and TypeScript provide the interface. Capacitor packages the static app for Android and iOS, with SQLite through native Java and Swift bridges. The browser demo uses localStorage.

## Try the app

[Open the live portfolio demo](https://muhammedafzala.github.io/offline-billing-management/). Use fictional data in the public demo.

Use Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Choose **Create New Bill** to build an invoice or generate fictional examples for **Upload Past Bill**.

```sh
npm run demo:invoices
```

Choose a B2B or B2C PDF from `demo-output/`. Edit the bill number or a line item, then select **Preview PDF** and download the invoice. PDF.js extracts text and positions from the supported invoice layout and flags missing details. Image-only scans require manual entry. Decimal.js handles GST, discounts and rounding. pdf-lib renders the A4 invoice.

**Bills** stores and repeats invoices. Stock movements are entered separately from billing. Official issuance starts disabled, and invoice numbering is local to each installation. Backups are plaintext JSON.

## SQLite in the native apps

Android opens `billing.db` and iOS opens `billing.sqlite`. Both use the same table.

```sql
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY NOT NULL,
  payload TEXT NOT NULL
);
```

Each row contains a namespaced key and a JSON payload. This covers customers, products, stock movements, settings, invoice drafts and issued snapshots. Catalog search, balance calculations and invoice-history filtering happen in TypeScript after records are loaded.

| Operation | Implementation |
| --- | --- |
| Load | Both bridges run `SELECT id, payload FROM records` when the app opens its local store. |
| Save | iOS binds the key and payload to `INSERT OR REPLACE INTO records VALUES (?, ?)`. Android uses `insertWithOnConflict` with `CONFLICT_REPLACE`. |
| Restore a backup | The app validates the backup, then replaces records within a single SQLite transaction. iOS uses `BEGIN IMMEDIATE` with commit or rollback. Android uses its transaction API. |

See the [iOS bridge](ios/App/App/AppDelegate.swift), [Android bridge](android/app/src/main/java/io/github/offlinebilling/portfolio/BillingDevice.java), and [TypeScript storage adapter](src/lib/mobile/store.ts).

## Checks and native setup

```sh
npm run lint
npm test
npm run build
```

The tests cover decimal and GST calculations, PDF import and rendering, invoice numbering, and stock rules. The build writes a static export to `out/`.

Run `npm run mobile:sync` to build and copy the assets to the native projects.

- **Android** — Use Android Studio, JDK 21 and Android SDK API 35. Run `npx cap open android` and select a device.
- **iOS** — Run `npx cap open ios` on a Mac with Xcode. The deployment target is iOS 15.0. Select your own signing team for device installation.
