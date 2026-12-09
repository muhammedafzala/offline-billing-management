import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { blank } from "../src/lib/bills";
import { companyDefaults } from "../src/lib/company";
import type { InvoiceType } from "../src/lib/invoice-totals";
import { renderBill } from "../src/lib/render-bill";

export async function makeDemoInvoice(type: InvoiceType) {
  const wholesale = type === "B2B";
  const draft = {
    ...blank(),
    type,
    date: "2026-01-11",
    payment: "Cash",
    customer: {
      name: wholesale ? "Fictional Wholesale Customer" : "Fictional Walk-In Customer",
      address: wholesale ? "100 Example Road\nDemo District" : "200 Example Road",
      state: "32",
      gstin: "",
    },
    vehicle: "XX00XX0000",
    lines: [{
      name: "FICTIONAL THINNER",
      hsn: "381400",
      gst: "18",
      unit: "LTR",
      quantity: wholesale ? "4" : "6",
      rate: wholesale ? "25.250" : "12.500",
      discount: "",
      originalAmount: "",
    }],
  };
  const fonts = Promise.all(["latin", "latin-ext"].map((part) =>
    readFile("public/fonts/inconsolata-" + part + "-700-normal.woff"),
  ));
  return renderBill(draft, companyDefaults, fonts, "DEMO-" + type, true);
}

async function writeDemos() {
  await mkdir("demo-output", { recursive: true });
  for (const type of ["B2B", "B2C"] as const) {
    const file = await makeDemoInvoice(type);
    await writeFile("demo-output/" + file.name, new Uint8Array(await file.arrayBuffer()));
    console.log("Created demo-output/" + file.name);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve("scripts/demo-invoices.ts")) {
  void writeDemos().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
