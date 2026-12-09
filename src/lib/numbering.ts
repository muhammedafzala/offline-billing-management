import { type Draft, type Snapshot, history } from "./bills";
import { type Company, companySettings } from "./company";
import { exclusive, native, prefix, read, write } from "./mobile/store";

export type Series = {
  prefix: string;
  suffix: string;
  next: string;
  digits: string;
  resetOnNewFY: boolean;
};
export type Numbering = { enabled: boolean; B2B: Series; B2C: Series };
export const numberingKey = prefix + "numbering";
export const issuedKey = prefix + "issued:";
// Retained for existing backups. Imported bill references are never consumed by the sequence.
export const historicalKey = prefix + "historical-numbers";
export const indexNumber = (n: string) => n.toUpperCase();
const testSeries: Series = {
  prefix: "TEST-",
  suffix: "",
  next: "1",
  digits: "3",
  resetOnNewFY: true,
};

export function settingsNumbering(company: Company): Numbering {
  const stored = JSON.parse(read(numberingKey) || "{}");
  function series(type: "B2B" | "B2C", fallback: string): Series {
    const entry = stored[type];
    return {
      prefix: entry?.prefix ?? fallback,
      suffix: entry?.suffix ?? "",
      next: entry?.next ?? "",
      digits: entry?.digits ?? String(entry?.next?.length || 1),
      resetOnNewFY: entry?.resetOnNewFY ?? false,
    };
  }
  return {
    enabled: stored.enabled ?? false,
    B2B: series("B2B", company.b2bSeries),
    B2C: series("B2C", company.b2cSeries),
  };
}
export function validGSTIN(s: string) {
  const charset = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const n = charset.indexOf(s[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(n / 36) + (n % 36);
  }
  return s[14] === charset[(36 - (sum % 36)) % 36];
}

function format(s: Series, n: bigint) {
  return s.prefix + n.toString().padStart(Number(s.digits), "0") + s.suffix;
}

export function validateNumbering(settings: Numbering) {
  if (typeof settings?.enabled !== "boolean")
    throw Error("Invalid numbering settings.");
  for (const s of [settings.B2B, settings.B2C]) {
    if (
      !s ||
      typeof s.prefix !== "string" ||
      typeof s.suffix !== "string" ||
      typeof s.next !== "string" ||
      !/^[-/A-Za-z0-9]*$/.test(s.prefix + s.suffix) ||
      (s.resetOnNewFY !== undefined && typeof s.resetOnNewFY !== "boolean")
    ) {
      throw Error(
        "Use letters, numbers, hyphens or slashes for invoice series.",
      );
    }
    // Backups from older versions stored padding in the numeric string.
    const digits = s.digits ?? String(s.next.length || 1);
    if (typeof digits !== "string" || !/^(?:[1-9]|1[0-6])$/.test(digits))
      throw Error("Enter a digit width from 1 to 16.");
    if (
      (s.next && (!/^\d{1,16}$/.test(s.next) || BigInt(s.next) < 1n)) ||
      (settings.enabled && !s.next)
    ) {
      throw Error(
        "Enter a positive next invoice number for each enabled series.",
      );
    }
    if (
      s.prefix.length +
        s.suffix.length +
        Math.max(Number(digits), s.next.length) >
      16
    ) {
      throw Error("Invoice numbers may contain at most 16 characters.");
    }
  }
  if (
    settings.enabled &&
    indexNumber(settings.B2B.prefix) === indexNumber(settings.B2C.prefix) &&
    indexNumber(settings.B2B.suffix) === indexNumber(settings.B2C.suffix)
  )
    throw Error("Use distinct B2B and B2C series.");
}

export function financialYear(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (
    !match ||
    Number(match[1]) < 1 ||
    Number(match[2]) < 1 ||
    Number(match[2]) > 12 ||
    Number(match[3]) < 1 ||
    Number(match[3]) > 31 ||
    new Date(date).toISOString().slice(0, 10) !== date
  ) {
    throw Error("Enter a valid invoice date.");
  }
  return Number(match[1]) - (Number(match[2]) < 4 ? 1 : 0);
}

export function validBillNumber(number: string) {
  if (
    !/^[A-Za-z0-9/-]{1,16}$/.test(number) ||
    indexNumber(number) === "DRAFT"
  ) {
    throw Error(
      "Enter a bill number of 1–16 characters using letters, numbers, hyphens or slashes. DRAFT is reserved.",
    );
  }
}

function matchingSequence(s: Series, number: string) {
  if (!number.startsWith(s.prefix) || !number.endsWith(s.suffix)) return;
  const digits = number.slice(
    s.prefix.length,
    s.suffix.length ? -s.suffix.length : undefined,
  );
  if (/^\d+$/.test(digits) && format(s, BigInt(digits)) === number)
    return BigInt(digits);
}

function recordYear(record: Snapshot) {
  try {
    return financialYear(record.draft.date);
  } catch {
    return undefined;
  }
}

function nextSequence(
  s: Series,
  records: Snapshot[],
  type: Draft["type"],
  year: number,
  test: boolean,
) {
  let next = BigInt(s.next || "1");
  const belongs = (record: Snapshot) =>
    Boolean(record.number) &&
    Boolean(record.testFinal) === test &&
    record.draft.type === type &&
    (!test || matchingSequence(s, record.number!) !== undefined);
  const initialised = records.some(
    (record) =>
      belongs(record) &&
      recordYear(record) === year &&
      record.sequenceNext != null,
  );
  for (const record of records) {
    if (!belongs(record)) continue;
    const prior = recordYear(record);
    if (
      prior === undefined ||
      prior > year ||
      ((s.resetOnNewFY || initialised) && prior !== year)
    )
      continue;
    // The issued snapshot journals the sequence advance in the same write as the invoice.
    // Only the old auto-numbered issued records lack this metadata.
    const legacy =
      record.sequenceNext === undefined
        ? matchingSequence(s, record.number!)
        : undefined;
    const advance = record.sequenceNext
      ? BigInt(record.sequenceNext)
      : legacy !== undefined
        ? legacy + 1n
        : 0n;
    if (advance > next) next = advance;
  }
  return next;
}

function seriesFor(config: Numbering, type: "B2B" | "B2C", test: boolean) {
  const configured = config[type];
  return test && !configured.next ? testSeries : configured;
}

export function suggestBillNumber(
  config: Numbering,
  type: Draft["type"],
  date: string,
  records: Snapshot[],
  test = false,
) {
  if (!type) return "";
  const s = seriesFor(config, type, test);
  if (
    !/^\d{1,16}$/.test(s.next) ||
    BigInt(s.next) < 1n ||
    !/^(?:[1-9]|1[0-6])$/.test(s.digits)
  )
    return "";
  try {
    const year = financialYear(date);
    const used = new Set(
      records
        .filter(
          (r) =>
            r.number && Boolean(r.testFinal) === test && recordYear(r) === year,
        )
        .map((r) => indexNumber(r.number!)),
    );
    let next = nextSequence(s, records, type, year, test);
    while (used.has(indexNumber(format(s, next)))) next++;
    const number = format(s, next);
    validBillNumber(number);
    return number;
  } catch {
    return "";
  }
}

export function isHttpTest() {
  return !native() && window.isSecureContext === false;
}

// Web Locks need HTTPS. For a LAN test, serialise the synchronous localStorage
// write across tabs with an IndexedDB read-write transaction.
async function withHttpTestLock<T>(task: () => Promise<T>): Promise<T> {
  if (navigator.locks) return exclusive("billing-numbers", task);
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("offline-billing-portfolio-test-lock", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("lock");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("lock", "readwrite");
      const request = tx.objectStore("lock").get("invoice");
      tx.onabort = () =>
        reject(tx.error ?? Error("Could not lock the test invoice."));
      request.onsuccess = () => {
        task().then(resolve, reject);
      };
    });
  } finally {
    db.close();
  }
}

export async function issue(
  draft: Draft,
  id: string,
  number: string,
  render: (d: Draft, c: Company, n: string, test: boolean) => Promise<File>,
) {
  const test = isHttpTest();
  async function finalise(prepared?: { company: Company; file: File }) {
    const records = history();
    const existing = records.find((r) => r.id === id && r.number);
    if (existing?.number && existing.company)
      return { record: existing, file: undefined };
    validBillNumber(number);
    if (!draft.type) throw Error("Choose an invoice type.");
    const year = financialYear(draft.date);
    if (
      records.some(
        (r) =>
          r.number &&
          Boolean(r.testFinal) === test &&
          indexNumber(r.number) === indexNumber(number) &&
          recordYear(r) === year,
      )
    ) {
      throw Error(
        "Bill number " + number + " already exists. Enter another number.",
      );
    }
    const company = prepared?.company ?? companySettings();
    const config = settingsNumbering(company);
    if (!test) {
      if (!config.enabled) throw Error("Official issuance is disabled.");
      validateNumbering(config);
      if (/^TEST-/i.test(number))
        throw Error("TEST- is reserved for test invoices.");
      if (
        !validGSTIN(company.gstin) ||
        !company.gstin.startsWith(company.stateCode)
      ) {
        throw Error(
          "Enter a valid supplier GSTIN matching the supplier state code.",
        );
      }
      if (
        draft.type === "B2B" &&
        !validGSTIN(draft.customer.gstin.trim().toUpperCase())
      ) {
        throw Error("Enter a valid customer GSTIN for B2B issuance.");
      }
    }
    const series = seriesFor(config, draft.type, test);
    const sequence = matchingSequence(series, number);
    const next = nextSequence(series, records, draft.type, year, test);
    const file = prepared?.file ?? (await render(draft, company, number, test));
    const record: Snapshot = {
      id,
      draft: { ...draft, billNo: number },
      company,
      number,
      testFinal: test,
      sequenceNext: String(
        sequence !== undefined && sequence >= next ? sequence + 1n : next,
      ),
      issuedAt: new Date().toISOString(),
    };
    await write(issuedKey + id, JSON.stringify(record));
    return { record, file };
  }
  // Render outside the HTTP lock so the only operation inside it is local storage.
  let result;
  if (test) {
    const existing = history().find(
      (r) => r.id === id && r.number && r.company,
    );
    if (existing)
      return {
        record: existing,
        file: await render(
          existing.draft,
          existing.company!,
          existing.number!,
          Boolean(existing.testFinal),
        ),
      };
    validBillNumber(number);
    const company = companySettings();
    const file = await render(draft, company, number, test);
    result = await withHttpTestLock(() => finalise({ company, file }));
  } else {
    result = await exclusive("billing-numbers", () => finalise(), true);
  }
  return {
    record: result.record,
    file:
      result.file ??
      (await render(
        result.record.draft,
        result.record.company!,
        result.record.number!,
        Boolean(result.record.testFinal),
      )),
  };
}
