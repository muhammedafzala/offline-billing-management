# Offline Billing Management

An offline-first billing and inventory application for a small wholesale or retail business. The portfolio edition uses fictional examples, runs locally, and can be packaged as an Android or iOS app. This repository contains a standalone demo and is suited for reviewing the application and its data persistence.

## Features

- Create B2B and B2C invoices with decimal quantities, GST calculation, sequential numbering, and A4 PDF preview and export.
- Import a supported text-based invoice PDF as an editable draft. The importer uses the known document layout and displays warnings for missing fields.
- Search and manage customer and product directories, record stock movements, and review stock balances.
- Save drafts and issued invoice snapshots, repeat previous bills, and configure company details, banking information, and numbering.
- Export a JSON backup and restore it locally. Native builds can operate offline with bundled web assets.

Demo values are fictional. The app is intended for portfolio demonstration. Review applicable invoice and tax requirements before using it for live billing.

## Technology

| Area | Implementation |
|---|---|
| Interface | Next.js App Router, React, TypeScript, Tailwind CSS |
| Native builds | Capacitor with a Swift iOS bridge and Java Android bridge |
| Mobile storage | SQLite using native platform APIs |
| Browser storage | localStorage |
| Invoices | PDF.js for reading, pdf-lib for rendering, Decimal.js for calculation |

## Run locally

Install Node.js 22 or later, then run:

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). In **Company settings** you can edit the fictional issuer defaults. To exercise PDF import, generate fresh examples and choose one under **Upload Past Bill**:

```sh
npm run demo:invoices
```

This writes fictional PDFs to the ignored `demo-output/` folder. To verify the code and build the static export:

```sh
npm run lint
npm test
npm run build
```

The build publishes static files to `out/`. To serve them locally, run `python3 -m http.server 3000 --bind 127.0.0.1 --directory out` after stopping the development server. Browser and native builds keep separate local stores. Native SQLite is exercised by installing a native build.

### Native development

- **Android:** Install Android Studio, JDK 21 and Android SDK API 35. Run `npm run mobile:sync`, then open the generated project with `npx cap open android`. Choose a device in Android Studio and run the app.
- **iOS:** Use macOS with Xcode and the installed iOS SDK. Run `npm run mobile:sync`, then `npx cap open ios`. Set your own signing team in Xcode for a physical device. The deployment target is iOS 15.0. The repository contains no personal signing team, certificate or provisioning profile.

## SQLite schema and SQL operations

Each native installation opens its own database. Android uses `billing.db`; iOS uses `billing.sqlite`. Both bridges create the same table:

```sql
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY NOT NULL,
  payload TEXT NOT NULL
);

SELECT id, payload FROM records;
```

The table stores namespaced keys and JSON payloads for customer and product records, stock movements, company settings, invoice numbering, drafts and issued snapshots. These are record categories represented inside one table.

- **Read:** Both bridges execute `SELECT id, payload FROM records` when loading the on-device store.
- **Write:** iOS prepares `INSERT OR REPLACE INTO records VALUES (?,?)` and binds the key and payload. Android uses `insertWithOnConflict` with `CONFLICT_REPLACE`.
- **Restore:** The bridge replaces records in one transaction after the app validates the backup. iOS uses `BEGIN IMMEDIATE`, `COMMIT` and rollback on failure. Android uses its transaction API.
- **Application queries:** TypeScript filters customer and product searches, calculates balances and GST, and builds invoice history from decoded records.

Read the [iOS bridge](ios/App/App/AppDelegate.swift), [Android bridge](android/app/src/main/java/io/github/offlinebilling/portfolio/BillingDevice.java), or [storage adapter](src/lib/mobile/store.ts) for the implementation.

## Data privacy

This standalone demo uses a different app identifier and local-storage namespace from the private application. No business records, invoice PDFs, local databases, credentials, cloud configuration or personal signing assets are bundled. Backups are plaintext JSON, so keep any locally created backups private.
