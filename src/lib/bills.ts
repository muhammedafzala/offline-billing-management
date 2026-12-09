import type { Company } from "./company";
import { newId } from "./mobile/id";
import { keys, read, write } from "./mobile/store";
import { readMovements } from "./stock";
import { demoProducts } from "./demo-data";
import { parseAmount, type InvoiceType } from "./invoice-totals";

export type Party = {
  name: string;
  address: string;
  gstin: string;
  state: string;
};
export type Product = {
  name: string;
  hsn: string;
  gst: string;
  unit: string;
  rate: string;
};
export type Line = Product & {
  quantity: string;
  discount: string;
  originalAmount: string;
};
export type Draft = {
  type: InvoiceType | "";
  customer: Party;
  date: string;
  vehicle: string;
  payment: string;
  previous: string;
  billNo?: string;
  imported?: boolean;
  previousDate: string;
  lines: Line[];
};
export const party: Party = { name: "", address: "", gstin: "", state: "" };
export const product: Product = {
  name: "",
  hsn: "",
  gst: "",
  unit: "",
  rate: "",
};
export const line = (): Line => ({
  ...product,
  quantity: "",
  discount: "",
  originalAmount: "",
});
export function today() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const blank = (): Draft => ({
  type: "B2B",
  customer: { ...party },
  date: today(),
  vehicle: "",
  payment: "",
  previous: "",
  previousDate: "",
  lines: [line()],
});
export type Kind = "Customers" | "Products";
export type Entry = {
  id: string;
  code: string;
  archived?: boolean;
  details: Record<string, string>;
};
const prefix = "offline-billing:portfolio:v1:";
export function catalog(kind: Kind): Entry[] {
  const raw = read(prefix + kind);
  if (raw) return JSON.parse(raw);
  if (kind === "Customers")
    return [
      {
        id: "royal",
        code: "RO",
        details: {
          name: "Example Workshop (Fictional)",
          address: "100 Example Road, Demo District",
          state: "32",
          gstin: "",
        },
      },
    ];
  return demoProducts.map(({ id, ...details }, i) => ({
    id,
    code: ["ET", "SA", "AC"][i],
    details,
  }));
}
export function saveEntry(kind: Kind, entry: Entry) {
  const rows = catalog(kind),
    code = entry.code.trim().toUpperCase();
  if (!/^[A-Z0-9]+$/.test(code) || !entry.details.name.trim())
    throw Error("Enter an alphanumeric code and a name.");
  if (
    kind === "Products" &&
    entry.details.rate &&
    !parseAmount(entry.details.rate.trim(), 3)
  )
    throw Error("Enter a selling rate with up to three decimal places.");
  if (
    (["Customers", "Products"] as Kind[]).some((k) =>
      catalog(k).some(
        (r) =>
          r.code.toUpperCase() === code && (k !== kind || r.id !== entry.id),
      ),
    )
  )
    throw Error("This code is already in use.");
  if (
    kind === "Products" &&
    readMovements().some(
      (m) => m.productId === entry.id && m.unit !== entry.details.unit?.trim(),
    )
  )
    throw Error("The stock unit is fixed after the first movement.");
  return write(
    prefix + kind,
    JSON.stringify([
      ...rows.filter((r) => r.id !== entry.id),
      { ...entry, code },
    ]),
  );
}
export function matches(rows: Entry[], query: string) {
  const q = query.trim().toLowerCase();
  const rank = (r: Entry) =>
    r.code.toLowerCase() === q
      ? 0
      : r.code.toLowerCase().includes(q)
        ? 1
        : r.details.name.toLowerCase().includes(q)
          ? 2
          : 3;
  return rows
    .filter((r) => rank(r) < 3)
    .sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code));
}
export type Snapshot = {
  id: string;
  draft: Draft;
  number?: string;
  testFinal?: boolean;
  sequenceNext?: string | null;
  company?: Company;
  issuedAt?: string;
  savedAt?: string;
};
export function history(): Snapshot[] {
  const issued = keys()
    .filter((k) => k.startsWith(prefix + "issued:"))
    .map((k) => JSON.parse(read(k)!) as Snapshot);
  const ids = new Set(issued.map((r) => r.id));
  return [
    ...issued,
    ...keys()
      .filter((k) => k.startsWith(prefix + "bill:"))
      .reverse()
      .map((k) => JSON.parse(read(k)!) as Snapshot)
      .filter((r) => !ids.has(r.id)),
  ].sort((a, b) =>
    (b.issuedAt || b.savedAt || b.draft.date).localeCompare(
      a.issuedAt || a.savedAt || a.draft.date,
    ),
  );
}
export function saveDraft(draft: Draft, id = newId()) {
  return write(
    prefix + "bill:" + id,
    JSON.stringify({ id, draft, savedAt: new Date().toISOString() }),
  );
}
