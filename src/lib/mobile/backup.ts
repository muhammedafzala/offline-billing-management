import { validateNumbering, indexNumber, financialYear } from "../numbering";
import { prefix } from "./store";
import { validateMovement, type Movement } from "../stock";
import { companyDefaults } from "../company";
import { demoProducts } from "../demo-data";
import { party, product, line } from "../bills";
function object(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
function strings(x: unknown, keys: string[]) {
  return object(x) && keys.every((k) => typeof x[k] === "string");
}
export function decodeBackup(text: string) {
  const file = JSON.parse(text);
  if (file.format !== "offline-billing-backup-v1" || !object(file.records))
    throw Error("Unsupported backup file.");
  const records: Record<string, string> = {},
    codes = new Set<string>(),
    invoiceNumbers = new Set<string>(),
    units = new Map<string, string>();
  let movements: Movement[] = [];
  for (const [key, json] of Object.entries(file.records)) {
    if (!key.startsWith(prefix) || typeof json !== "string")
      throw Error("Invalid backup record.");
    const kind = key.slice(prefix.length),
      v = JSON.parse(json);
    if (kind === "company") {
      if (!strings(v, Object.keys(companyDefaults)))
        throw Error("Invalid settings.");
    } else if (kind === "Customers" || kind === "Products") {
      if (!Array.isArray(v)) throw Error("Invalid directory.");
      const ids = new Set();
      for (const r of v) {
        if (
          !r ||
          typeof r.id !== "string" ||
          !r.id ||
          ids.has(r.id) ||
          typeof r.code !== "string" ||
          !/^[A-Z0-9]+$/i.test(r.code) ||
          codes.has(r.code.toUpperCase()) ||
          !strings(
            r.details,
            Object.keys(kind === "Products" ? product : party),
          )
        )
          throw Error("Invalid or duplicate directory entry.");
        ids.add(r.id);
        codes.add(r.code.toUpperCase());
        if (kind === "Products") units.set(r.id, r.details.unit.trim());
      }
    } else if (kind === "numbering") {
      validateNumbering(v);
    } else if (kind === "historical-numbers") {
      if (!Array.isArray(v) || v.some((n) => typeof n !== "string"))
        throw Error("Invalid historical invoice numbers.");
    } else if (kind.startsWith("bill:") || kind.startsWith("issued:")) {
      if (
        !v ||
        v.id !== kind.split(":")[1] ||
        !strings(v.draft, [
          "type",
          "date",
          "vehicle",
          "payment",
          "previous",
          "previousDate",
        ]) ||
        !strings(v.draft.customer, Object.keys(party)) ||
        !Array.isArray(v.draft.lines) ||
        !v.draft.lines.every((l: unknown) => strings(l, Object.keys(line())))
      )
        throw Error("Invalid invoice draft.");
      if (kind.startsWith("issued:")) {
        if (
          typeof v.number !== "string" ||
          !/^[A-Za-z0-9/-]{1,16}$/.test(v.number) ||
          invoiceNumbers.has(
            Boolean(v.testFinal) +
              ":" +
              financialYear(v.draft.date) +
              ":" +
              indexNumber(v.number),
          ) ||
          (v.sequenceNext != null &&
            (typeof v.sequenceNext !== "string" ||
              !/^\d{1,17}$/.test(v.sequenceNext))) ||
          !strings(v.company, Object.keys(companyDefaults)) ||
          !Number.isFinite(Date.parse(v.issuedAt))
        )
          throw Error("Invalid or duplicate finalised invoice.");
        invoiceNumbers.add(
          Boolean(v.testFinal) +
            ":" +
            financialYear(v.draft.date) +
            ":" +
            indexNumber(v.number),
        );
      }
    } else if (kind === "stock") {
      if (!Array.isArray(v)) throw Error("Invalid stock ledger.");
      movements = v;
    } else throw Error("Unknown backup record.");
    records[key] = json;
  }
  if (!(prefix + "Products" in records))
    demoProducts.forEach((p) => units.set(p.id, p.unit));
  const prior: Movement[] = [],
    seen = new Set();
  for (const m of movements) {
    if (
      !strings(m, [
        "id",
        "productId",
        "unit",
        "type",
        "quantity",
        "note",
        "recordedAt",
      ]) ||
      seen.has(m.id) ||
      units.get(m.productId) !== m.unit ||
      !Number.isFinite(Date.parse(m.recordedAt))
    )
      throw Error("Invalid stock movement.");
    validateMovement(prior, m);
    prior.push(m);
    seen.add(m.id);
  }
  return records;
}
