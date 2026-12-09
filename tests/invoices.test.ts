import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { makeDemoInvoice } from "../scripts/demo-invoices";
import type { InvoiceType } from "../src/lib/invoice-totals";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { calculateTotals } from "../src/lib/invoice-totals";
import { sampleCompany } from "./company-fixture";
import { parsePages } from "../src/lib/import-bill";
import { renderBill } from "../src/lib/render-bill";
import { PDFDocument } from "pdf-lib";

const fonts = Promise.all(
  ["latin", "latin-ext"].map((s) =>
    readFile("public/fonts/inconsolata-" + s + "-700-normal.woff"),
  ),
);
async function readReference(type: InvoiceType) {
  const file = await makeDemoInvoice(type);
  const doc = await getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    useSystemFonts: true,
  }).promise;
  try {
    return await parsePages(doc);
  } finally {
    await doc.destroy();
  }
}
for (const [type, qty, rate, base, tax, total] of [
  ["B2B", "4", "25.250", "101.00", "18.18", "119.00"],
  ["B2C", "6", "12.500", "75.00", "13.50", "89.00"],
] as const) {
  test(
    type + " fictional reference imports and reconciles to the printed bill",
    async () => {
      const { draft, issues } = await readReference(type);
      assert.deepEqual(issues, []);
      assert.equal(draft.type, type);
      assert.equal(draft.lines.length, 1);
      const item = draft.lines[0];
      assert.deepEqual(
        [item.name, item.hsn, item.rate, item.quantity, item.originalAmount],
        ["FICTIONAL THINNER", "381400", rate, qty, base],
      );
      assert.equal(draft.vehicle, "XX00XX0000");
      assert.equal(draft.customer.state, "32");
      assert.equal(
        draft.customer.address,
        type === "B2B" ? "100 Example Road\nDemo District" : "200 Example Road",
      );
      const t = calculateTotals(draft.lines, false);
      assert.ok(t.valid);
      assert.equal(t.taxable.toFixed(2), base);
      assert.equal(t.cgst.plus(t.sgst).toFixed(2), tax);
      assert.equal(t.payable.toFixed(2), total);
      draft.date = draft.previousDate.split("-").reverse().join("-");
      const company = {
        ...sampleCompany,
        name: "Fictional Long-Name Industrial Supply and Distribution Company Limited",
        address: "Fictional Industrial Estate, Building 240\nExample Road, Example District",
        phones: "",
        bank: "Example Cooperative Bank",
        branch: "Example branch",
      };
      const file = await renderBill(draft, company, fonts);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const doc = await PDFDocument.load(bytes);
      assert.equal(doc.getPageCount(), 1);
      assert.deepEqual(doc.getPage(0).getSize(), {
        width: 595.32,
        height: 841.92,
      });
      const printed = await getDocument({ data: new Uint8Array(bytes) }).promise;
      try {
        const items = (await (await printed.getPage(1)).getTextContent()).items;
        const text = items.flatMap((item) => ("str" in item ? [item.str] : [])).join(" ");
        for (const expected of [
          company.name, ...company.address.split("\n"), company.bank, company.branch,
        ]) {
          assert.ok(text.includes(expected), expected);
        }
        assert.doesNotMatch(text, /Offline Billing/);
        for (const item of items) {
          if ("str" in item && item.str.includes("Fictional Long-Name")) {
            assert.ok(item.transform[4] >= 16.56 && item.transform[4] + item.width <= 567.36);
          }
        }
      } finally {
        await printed.destroy();
      }

    },
  );
}
test("decimal lines, discount, interstate tax and both rounding directions", () => {
  const row = { rate: "64.250", quantity: "2.5", gst: "18", discount: "0" };
  const t = calculateTotals([row], false);
  assert.equal(t.taxable.toFixed(2), "160.63");
  assert.equal(t.cgst.toFixed(2), "14.46");
  assert.equal(t.roundOff.toFixed(2), "0.45");
  const u = calculateTotals([row, { ...row, discount: "1" }], true);
  assert.equal(u.igst.toFixed(2), "57.64");
  assert.equal(u.payable.toFixed(2), "378.00");
  assert.equal(u.roundOff.toFixed(2), "0.10");
  assert.equal(
    calculateTotals(
      [{ rate: "1.625", quantity: "1", gst: "0" }],
      false,
    ).roundOff.toFixed(2),
    "0.37",
  );
  assert.equal(
    calculateTotals(
      [{ rate: "1.490", quantity: "1", gst: "0" }],
      false,
    ).roundOff.toFixed(2),
    "-0.49",
  );
  assert.equal(
    calculateTotals([{ ...row, rate: "64.2501" }], false).valid,
    false,
  );
});
test("long customer details and 23 rows survive page overflow", async () => {
  const { draft } = await readReference("B2B");
  draft.customer.name = "Fictional Industrial Wholesale Customer "
    .repeat(2)
    .trim();
  draft.customer.address = "Sample Industrial Estate Road ".repeat(4).trim();
  draft.lines = Array.from({ length: 23 }, (_, i) => ({
    ...draft.lines[0],
    name: "Distinct product " + (i + 1),
    quantity: "0.125",
    rate: "10.375",
  }));
  const file = await renderBill(
    draft,
    {
      ...sampleCompany,
      stateCode: "29",
      signatory: "Sample Signer",
      branch: "Example branch",
    },
    fonts,
  );
  const doc = await getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  }).promise;
  try {
    assert.equal(doc.numPages, 2);
    const pages = [];
    for (let n = 1; n <= 2; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      pages.push(
        content.items.flatMap((t) => ("str" in t ? [t.str] : [])).join(" "),
      );
    }
    for (const [i, l] of draft.lines.entries())
      assert.ok(pages[Math.floor(i / 22)].includes(l.name));
    assert.ok(pages[1].includes("Sample Signer"));
    assert.ok(pages[1].includes("Example branch"));
    assert.ok(pages[1].includes("10.375"));
    assert.ok(pages[0].includes(draft.customer.name));
    assert.ok(pages[0].includes(draft.customer.address));
    assert.ok(pages[1].includes("Bill Amt"));
  } finally {
    await doc.destroy();
  }
});
test("multi-row import retains prices and flags orphan amounts", async () => {
  const pdf = await PDFDocument.create(),
    p = pdf.addPage([595.32, 841.92]);
  function text(s: string, x: number, y: number) {
    p.drawText(s, { x, y, size: 8 });
  }
  text("B2C", 278, 687);
  text("Item Description", 45, 615);
  for (const [i, rate] of ["8.125", "9.375"].entries()) {
    const y = 600 - i * 15;
    for (const [x, s] of [
      [19, String(i + 1)],
      [45, "Test item " + (i + 1)],
      [305, "381400"],
      [350, "18"],
      [409, "1"],
      [433, "KG"],
      [474, rate],
    ] as const)
      text(s, x, y);
  }
  text("123.45", 520, 540);
  const doc = await getDocument({
    data: await pdf.save(),
    useSystemFonts: true,
  }).promise;
  try {
    const { draft, issues } = await parsePages(doc);
    assert.deepEqual(
      draft.lines.map((l) => l.rate),
      ["8.125", "9.375"],
    );
    assert.equal(draft.customer.name, "");
    assert.ok(issues.some((s) => s.includes("123.45")));
  } finally {
    await doc.destroy();
  }
});
