import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  financialYear,
  issue,
  numberingKey,
  historicalKey,
  settingsNumbering,
  suggestBillNumber,
  validBillNumber,
  type Numbering,
} from "../src/lib/numbering";
import { blank, history, type Snapshot } from "../src/lib/bills";
import { companySettings, settingsKey } from "../src/lib/company";
import { sampleCompany, testTaxIdentifier } from "./company-fixture";
import { snapshot } from "../src/lib/mobile/store";
import { decodeBackup } from "../src/lib/mobile/backup";
import { renderBill } from "../src/lib/render-bill";

const config: Numbering = {
  enabled: true,
  B2B: {
    prefix: "B",
    next: "25",
    digits: "3",
    suffix: "/26-27",
    resetOnNewFY: true,
  },
  B2C: { prefix: "R", next: "7", digits: "2", suffix: "", resetOnNewFY: false },
};
const draft = {
  ...blank(),
  type: "B2B" as const,
  date: "2026-12-08",
  customer: {
    name: "Test Customer",
    address: "Address",
    gstin: testTaxIdentifier(),
    state: "27",
  },
};
const company = { ...sampleCompany, stateCode: "27", gstin: testTaxIdentifier() };
const render = async (_d: unknown, c: { name: string }, n: string) =>
  new File([c.name + " " + n], "sample.pdf");

test("suggestions pad series numbers and ignore imported historical references", () => {
  const records: Snapshot[] = [
    { id: "import", draft: { ...draft, previous: "B999/26-27" } },
  ];
  assert.equal(
    suggestBillNumber(config, "B2B", draft.date, records),
    "B025/26-27",
  );
  assert.equal(suggestBillNumber(config, "B2C", draft.date, records), "R07");
  assert.equal(
    suggestBillNumber(config, "B2B", draft.date, records, true),
    "B025/26-27",
  );
  assert.equal(financialYear("2027-03-31"), 2026);
  assert.equal(financialYear("2027-04-01"), 2027);
  for (const s of ["", "x_1", "X".repeat(17), " A1", "DRAFT"])
    assert.throws(() => validBillNumber(s));
});

test("finalisation preserves exact numbers, protects same-FY uniqueness, and advances matching series once", async () => {
  const store: Record<string, string> = {};
  Object.defineProperties(store, {
    getItem: { value: (k: string) => store[k] ?? null },
    setItem: { value: (k: string, v: string) => (store[k] = v) },
    removeItem: { value: (k: string) => delete store[k] },
  });
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window"),
    originalStorage = Object.getOwnPropertyDescriptor(
      globalThis,
      "localStorage",
    );
  const environment = { isSecureContext: true };
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: environment },
    localStorage: { configurable: true, value: store },
  });
  let queue = Promise.resolve<unknown>(undefined);
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: {
      request: (_name: string, task: () => Promise<unknown>) => {
        const next = queue.then(task);
        queue = next.catch(() => {});
        return next;
      },
    },
  });
  try {
    assert.equal(companySettings().name, "Example Supply Co. (Fictional)");
    store[settingsKey] = JSON.stringify(company);
    assert.deepEqual(companySettings(), company);
    store[historicalKey] = JSON.stringify(["B999/26-27"]);
    await assert.rejects(
      issue(draft, "disabled", "B025/26-27", render),
      /disabled/,
    );
    store[numberingKey] = JSON.stringify({
      ...config,
      B2B: { prefix: "B", next: "025", suffix: "/26-27" },
    });
    assert.equal(settingsNumbering(company).B2B.digits, "3");
    store[numberingKey] = JSON.stringify(config);
    const suggest = (type: "B2B" | "B2C", date = draft.date, test = false) =>
      suggestBillNumber(config, type, date, history(), test);
    assert.equal(suggest("B2B"), "B025/26-27");
    const manual = await issue(
      { ...draft, previous: "B999/26-27" },
      "manual",
      "Mx-12/a",
      render,
    );
    assert.equal(manual.record.number, "Mx-12/a");
    assert.equal(suggest("B2B"), "B025/26-27");
    await assert.rejects(issue(draft, "other", "mX-12/A", render), {
      message: "Bill number mX-12/A already exists. Enter another number.",
    });
    const same = await Promise.all([
      issue(draft, "higher", "B027/26-27", render),
      issue(draft, "higher", "B029/26-27", render),
    ]);
    assert.deepEqual(
      same.map((r) => r.record.number),
      ["B027/26-27", "B027/26-27"],
    );
    assert.equal(suggest("B2B"), "B028/26-27");
    assert.equal(suggest("B2C"), "R07");
    const repeat = await issue(
      { ...draft, previous: same[0].record.number! },
      "repeat",
      suggest("B2B"),
      render,
    );
    assert.equal(repeat.record.number, "B028/26-27");
    store[settingsKey] = JSON.stringify({ ...company, name: "Changed" });
    assert.equal(
      await (await issue(draft, "higher", "unused", render)).file.text(),
      company.name + " B027/26-27",
    );
    const {record: retail} = await issue({ ...draft, type: "B2C" }, "retail", "R12", render);
    assert.equal(retail.company?.name, "Changed");
    assert.equal(same[0].record.company?.name, company.name);
    assert.equal(suggest("B2C", "2027-04-01"), "R13");
    assert.equal(suggest("B2B", "2027-04-01"), "B025/26-27");
    await issue({ ...draft, date: "2027-04-01" }, "new-fy", "Mx-12/a", render);
    await issue(
      { ...draft, type: "B2C", date: "2027-04-01" },
      "new-retail",
      "Outside",
      render,
    );
    await issue(
      { ...draft, type: "B2C", date: "2027-03-30" },
      "backdated",
      "R30",
      render,
    );
    assert.equal(suggest("B2C", "2027-04-01"), "R13");

    environment.isSecureContext = false;
    const testing = await issue(draft, "lan", "B030/26-27", render);
    assert.equal(testing.record.testFinal, true);
    assert.equal(suggest("B2B", draft.date, true), "B031/26-27");
    assert.equal(suggest("B2B"), "B029/26-27");
    const testOverride = await issue(
      draft,
      "test-override",
      "B027/26-27",
      render,
    );
    assert.equal(testOverride.record.number, "B027/26-27");
    assert.equal(testOverride.record.testFinal, true);
    assert.equal(suggest("B2B", draft.date, true), "B031/26-27");
    assert.equal(suggest("B2B"), "B029/26-27");
    await assert.rejects(
      issue(draft, "duplicate-test", "B027/26-27", render),
      /already exists/,
    );
    const backup = JSON.stringify({
      format: "offline-billing-backup-v1",
      records: snapshot(),
    });
    assert.deepEqual(decodeBackup(backup), snapshot());
  } finally {
    Reflect.deleteProperty(navigator, "locks");
    for (const [key, original] of [
      ["window", originalWindow],
      ["localStorage", originalStorage],
    ] as const) {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test("draft, official and test PDFs print the exact number without a status footer", async () => {
  const fonts = Promise.all(
    ["latin", "latin-ext"].map((s) =>
      readFile("public/fonts/inconsolata-" + s + "-700-normal.woff"),
    ),
  );
  const bill = {
    ...draft,
    lines: [
      {
        name: "Test Product",
        hsn: "381400",
        gst: "18",
        unit: "LTR",
        rate: "64.250",
        quantity: "2.5",
        discount: "",
        originalAmount: "",
      },
    ],
  };
  for (const [draftPreview, testFinal] of [
    [false, false],
    [true, false],
    [false, true],
  ]) {
    const file = await renderBill(
      bill,
      company,
      fonts,
      "Mx-12/a",
      draftPreview,
      testFinal,
    );
    const pdf = await getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
    }).promise;
    try {
      const page = await pdf.getPage(1);
      const text = (await page.getTextContent()).items
        .flatMap((item) => ("str" in item ? [item.str] : []))
        .join(" ");
      assert.match(text, /Bill No\.:\s*Mx-12\/a/);
      assert.doesNotMatch(text, /NOT FOR ISSUE/);
      assert.equal(file.type, "application/pdf");
      assert.equal(
        file.name,
        (testFinal ? "test-invoice-" : "") + "Mx-12-a.pdf",
      );
      assert.ok(text.includes("18.00") && text.includes("64.250"));
      assert.equal(page.view[2], 595.32);
      assert.equal(page.view[3], 841.92);
    } finally {
      await pdf.destroy();
    }
  }
});
