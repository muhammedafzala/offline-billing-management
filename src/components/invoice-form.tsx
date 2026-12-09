"use client";
import { newId } from "@/lib/mobile/id";

import Link from "next/link";
import { route } from "@/lib/routes";
import {
  issue,
  settingsNumbering,
  suggestBillNumber,
  validBillNumber,
  isHttpTest,
} from "@/lib/numbering";
import { isPdfAssetError, loadBillRenderer } from "@/lib/pdf-assets";
import {
  readPdfCheckpoint,
  clearPdfCheckpoint,
  reloadForPdf,
} from "@/lib/pdf-recovery";
import { MobilePreview } from "./mobile-preview";
import { withStockLock } from "@/lib/stock";
import { StockManagement } from "./stock-management";
import { CompanySettings } from "./company-settings";
import { companySettings } from "@/lib/company";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Decimal from "decimal.js";
import {
  blank,
  line,
  today,
  catalog,
  history,
  saveDraft,
  saveEntry,
  party,
  product,
  type Draft,
  type Line,
  type Kind,
  type Snapshot,
} from "@/lib/bills";
import { words as amountWords } from "@/lib/amount-words";
import { calculateTotals } from "@/lib/invoice-totals";
import { Directory, Lookup } from "./catalog";

function Field({
  label,
  value,
  set,
  missing = false,
  type = "text",
}: {
  label: string;
  value: string;
  set: (s: string) => void;
  missing?: boolean;
  type?: string;
}) {
  return (
    <label className="field">
      {label}
      {label === "Address" ? (
        <textarea
          aria-label={label}
          className="rounded-lg border border-slate-300 p-2"
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      ) : (
        <input
          aria-label={label}
          type={type}
          inputMode={
            /Quantity|rate|discount|GST %/i.test(label) ? "decimal" : undefined
          }
          value={value}
          onChange={(e) => set(e.target.value)}
          style={missing && !value ? { borderColor: "#b45309" } : undefined}
        />
      )}
      {missing && !value && (
        <small className="text-amber-800">Missing · review</small>
      )}
    </label>
  );
}
function SaveRecord({
  kind,
  details,
}: {
  kind: Kind;
  details: Record<string, string>;
}) {
  const [code, set] = useState(""),
    [message, msg] = useState("");
  const match = catalog(kind).filter(
    (r) =>
      !r.archived &&
      (r.details.name.toLowerCase() === details.name.trim().toLowerCase() ||
        (details.gstin &&
          !details.gstin.includes("XXXXX") &&
          details.gstin === r.details.gstin)),
  );
  return (
    <details>
      <summary className="cursor-pointer py-2 text-sm font-semibold text-teal-800">
        {match.length
          ? "Saved record match · " + match.map((r) => r.code).join(", ")
          : "Save " +
            (kind === "Customers" ? "customer" : "product") +
            " to directory"}
      </summary>
      <Field label="New record code" value={code} set={set} />
      <button
        className="button secondary mt-2"
        onClick={async () => {
          try {
            const save = () => saveEntry(kind, { id: newId(), code, details });
            if (kind === "Products") await withStockLock(save);
            else await save();
            msg("Saved on this device.");
          } catch (e) {
            msg(String(e));
          }
        }}
      >
        Save new record
      </button>
      <p role="status">{message}</p>
    </details>
  );
}
const subscribe = () => () => {};
export function InvoiceForm({
  initialType,
  mode,
  selectedBill = "",
  selectedProduct = "",
}: {
  initialType: "B2B" | "B2C";
  mode: string;
  selectedBill?: string;
  selectedProduct?: string;
}) {
  const [checkpoint] = useState(readPdfCheckpoint);
  const ready = useSyncExternalStore(
      subscribe,
      () => true,
      () => false,
    ),
    [screen, show] = useState(checkpoint ? "new" : mode),
    [billId, setBillId] = useState(() => checkpoint?.billId ?? newId()),
    [confirm, setConfirm] = useState(false),
    [numberError, setNumberError] = useState(""),
    [draft, set] = useState<Draft>(
      () =>
        checkpoint?.draft ?? {
          ...blank(),
          payment: companySettings().payment,
          type: initialType,
        },
    ),
    [review, mark] = useState(checkpoint?.review ?? false);
  const [message, msg] = useState(
      checkpoint ? "Unsaved edits restored. Try the PDF action again." : "",
    ),
    [busy, work] = useState(false),
    [issues, warn] = useState<string[]>(checkpoint?.issues ?? []);
  const [failure, fail] = useState<{
    reload: boolean;
    finalise?: boolean;
    record?: Snapshot;
  } | null>(null);
  const [pdf, preview] = useState<{
    file: File;
    url: string;
    number?: string;
    recordId?: string;
  } | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (checkpoint) clearPdfCheckpoint();
  }, [checkpoint]);
  useEffect(
    () => () => {
      if (pdf) URL.revokeObjectURL(pdf.url);
    },
    [pdf],
  );
  if (!ready) return <p>Opening local workspace…</p>;
  if (screen === "Customers" || screen === "Products")
    return <Directory kind={screen} />;
  if (screen === "Stock")
    return <StockManagement initialProduct={selectedProduct} />;
  if (screen === "Settings") return <CompanySettings />;
  const company = companySettings();
  const config = settingsNumbering(company);
  const testMode = isHttpTest();
  const importedBillNo =
    draft.previous.toUpperCase() === "DRAFT" ? "" : draft.previous;
  const billNo =
    draft.billNo ??
    (draft.imported
      ? importedBillNo
      : suggestBillNumber(config, draft.type, draft.date, history(), testMode));
  const needsImportedBillNo = draft.imported && !billNo;
  function refreshPdf(issuedId?: string, recoverDraft = true) {
    try {
      reloadForPdf(
        recoverDraft
          ? { billId, draft: { ...draft, billNo }, review, issues }
          : undefined,
        issuedId,
      );
    } catch {
      setNumberError(
        "Could not preserve unsaved edits for a reload. Save Draft first.",
      );
    }
  }
  function openDraft(record: Snapshot, repeat: boolean) {
    fail(null);
    mark(!repeat && Boolean(record.draft.imported));
    warn([]);
    setNumberError("");
    setConfirm(false);
    set(
      repeat
        ? {
            ...record.draft,
            date: today(),
            billNo: undefined,
            imported: false,
            previous: record.number || record.draft.previous,
            previousDate: record.draft.date,
          }
        : record.draft,
    );
    setBillId(repeat ? newId() : record.id);
    show("new");
    msg("");
  }
  async function openIssued(record: Snapshot) {
    if (!record.number || !record.company || inFlight.current) return;
    inFlight.current = true;
    work(true);
    fail(null);
    msg("");
    try {
      const renderBill = await loadBillRenderer();
      const file = await renderBill(
        record.draft,
        record.company,
        undefined,
        record.number,
        false,
        Boolean(record.testFinal),
      );
      preview({
        file,
        url: URL.createObjectURL(file),
        number: record.number,
        recordId: record.id,
      });
    } catch (e) {
      const reload = isPdfAssetError(e);
      msg(
        reload ? "The PDF files could not load. Reload to retry." : String(e),
      );
      fail({ reload, record });
    } finally {
      inFlight.current = false;
      work(false);
    }
  }
  if (pdf)
    return (
      <MobilePreview
        file={pdf.file}
        url={pdf.url}
        number={pdf.number}
        edit={() => preview(null)}
        onAssetRetry={() => refreshPdf(pdf.recordId, !pdf.recordId)}
      />
    );
  if (screen === "repeat" || screen === "Bill History") {
    const all = history(),
      chosen = all.find((r) => r.id === selectedBill);
    return (
      <section className="grid gap-3">
        <h1 className="section-title">
          {screen === "repeat" ? "Repeat Previous Bill" : "Bills"}
        </h1>
        {message && (
          <p role="alert" className="notice-error">
            {message}
          </p>
        )}
        {failure?.record && (
          <button
            className="button secondary justify-self-start"
            disabled={busy}
            onClick={() => {
              const record = failure.record!;
              if (failure.reload) refreshPdf(record.id, false);
              else void openIssued(record);
            }}
          >
            {failure.reload ? "Reload to retry PDF" : "Retry PDF"}
          </button>
        )}
        {all.length === 0 && (
          <p className="muted">No saved invoices on this device.</p>
        )}
        {chosen && (
          <Link
            href={route(screen)}
            className="button secondary justify-self-start"
          >
            ← All bills
          </Link>
        )}
        {(chosen ? [chosen] : all).map((record) => (
          <article
            key={record.id}
            className="panel flex flex-wrap items-center justify-between gap-2"
          >
            <div>
              <h2>{record.draft.customer.name || "Unnamed customer"}</h2>
              <p className="muted">
                {record.draft.date} · {record.draft.type || "Unspecified"} ·{" "}
                {record.number || "Draft"}
                {record.testFinal && " · Test"}
              </p>
            </div>
            <div className="flex gap-2">
              {screen !== "repeat" && (
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() =>
                    record.number
                      ? openIssued(record)
                      : openDraft(record, false)
                  }
                >
                  {record.number ? "View PDF" : "Edit draft"}
                </button>
              )}
              <button
                className="button secondary"
                onClick={() => openDraft(record, true)}
              >
                Repeat bill
              </button>
            </div>
          </article>
        ))}
      </section>
    );
  }
  if (screen === "upload")
    return (
      <section className="panel grid gap-3">
        <h1>Upload Past Bill</h1>
        <label className="field">
          Previous B2B or B2C invoice PDF
          <input
            type="file"
            accept="application/pdf,.pdf"
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              work(true);
              fail(null);
              msg("Reading PDF on this device…");
              try {
                const { importBill } = await import("@/lib/import-bill");
                const result = await importBill(file);
                set({ ...result.draft, imported: true });
                warn(result.issues);
                mark(true);
                show("new");
                msg(
                  "Review extracted details before generating the draft PDF.",
                );
              } catch (error) {
                const reload = isPdfAssetError(error);
                if (reload) fail({ reload });
                msg(
                  reload
                    ? "The PDF files could not load. Reload and choose the file again."
                    : "Could not import this file. " + String(error),
                );
              } finally {
                work(false);
              }
            }}
          />
        </label>
        <p role="status">{message}</p>
        {failure?.reload && (
          <button
            className="button secondary justify-self-start"
            onClick={() => refreshPdf(undefined, false)}
          >
            Reload PDF tools
          </button>
        )}
      </section>
    );
  const setField = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    set({ ...draft, [k]: v });
  const update = (i: number, change: Partial<Line>) =>
    setField(
      "lines",
      draft.lines.map((l, j) => (i === j ? { ...l, ...change } : l)),
    );
  const companyReady =
    Boolean(company.name.trim()) && /^\d{2}$/.test(company.stateCode);
  const totals = calculateTotals(
    draft.lines,
    draft.customer.state !== company.stateCode,
  );
  const totalsReady =
    companyReady && totals.valid && /^\d{2}$/.test(draft.customer.state);
  async function generate(finalise = false) {
    if (inFlight.current) return;
    inFlight.current = true;
    work(true);
    msg("");
    setNumberError("");
    fail(null);
    let renderFailed = false;
    try {
      if (needsImportedBillNo)
        throw Error("Enter the bill number before generating the PDF.");
      const renderer = await loadBillRenderer();
      const renderBill: typeof renderer = async (...args) => {
        try {
          return await renderer(...args);
        } catch (error) {
          renderFailed = true;
          throw error;
        }
      };
      if (finalise) {
        const result = await issue(draft, billId, billNo, (d, c, n, test) =>
          renderBill(d, c, undefined, n, false, test),
        );
        show("Bill History");
        setConfirm(false);
        preview({
          file: result.file,
          url: URL.createObjectURL(result.file),
          number: result.record.number,
          recordId: result.record.id,
        });
      } else {
        if (billNo) validBillNumber(billNo);
        const file = await renderBill(draft, company, undefined, billNo, true);
        preview({ file, url: URL.createObjectURL(file) });
      }
    } catch (e) {
      const reload = isPdfAssetError(e);
      setNumberError(
        reload
          ? "The PDF files could not load. Reload to retry without losing your edits."
          : e instanceof Error
            ? e.message
            : String(e),
      );
      if (reload || renderFailed) fail({ reload, finalise });
    } finally {
      inFlight.current = false;
      work(false);
    }
  }
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">
        {review ? "Review imported bill" : "New bill"}
      </h1>
      <p className="muted">
        {testMode
          ? "Test mode · Final PDFs are for layout testing only"
          : "Draft" + (config.enabled ? "" : " · Official issuance disabled")}
      </p>
      {message && <p role="status">{message}</p>}
      {issues.map((s, i) => (
        <p key={i} className="text-amber-800">
          {s}
        </p>
      ))}
      <section className="panel grid grid-cols-2 gap-3">
        <label className="field">
          Invoice type
          <select
            aria-label="Invoice type"
            value={draft.type}
            onChange={(e) => setField("type", e.target.value as Draft["type"])}
          >
            <option value="">Select type</option>
            <option>B2B</option>
            <option>B2C</option>
          </select>
        </label>
        <Field
          label="New invoice date"
          type="date"
          value={draft.date}
          set={(v) => setField("date", v)}
        />
        <Field
          label="Bill No."
          value={billNo}
          set={(value) => {
            setField("billNo", value);
            setNumberError("");
            fail(null);
          }}
        />
        {needsImportedBillNo && !importedBillNo && !numberError && (
          <p role="status" className="muted col-span-2">
            No bill number is available from the uploaded PDF. Enter the bill
            number.
          </p>
        )}
        {numberError && (
          <p role="alert" className="notice-error col-span-2">
            {numberError}
          </p>
        )}
        {(review || draft.previous) && (
          <>
            <Field
              label="Previous bill date (reference)"
              missing={review}
              value={draft.previousDate}
              set={(v) => setField("previousDate", v)}
            />
          </>
        )}
        <Lookup
          kind="Customers"
          onPick={(r) => setField("customer", { ...party, ...r.details })}
        />
        {Object.entries(party)
          .filter(([k]) => k !== "gstin" || draft.type !== "B2C")
          .map(([key]) => {
            const k = key as keyof typeof party;
            return (
              <Field
                key={k}
                label={
                  {
                    name: "Customer name",
                    address: "Address",
                    gstin: "Customer GSTIN",
                    state: "Place of supply (state code)",
                  }[k]
                }
                value={draft.customer[k]}
                missing={review}
                set={(v) => setField("customer", { ...draft.customer, [k]: v })}
              />
            );
          })}
        <Field
          label="Vehicle number"
          value={draft.vehicle}
          missing={review}
          set={(v) => setField("vehicle", v)}
        />
        <Field
          label="Payment mode"
          value={draft.payment}
          missing={review}
          set={(v) => setField("payment", v)}
        />
        <SaveRecord kind="Customers" details={draft.customer} />
      </section>
      {draft.lines.map((l, i) => (
        <section className="panel grid gap-3" key={i}>
          <h2>Item {i + 1}</h2>
          <Lookup
            kind="Products"
            onPick={(r) =>
              update(i, {
                ...r.details,
                rate:
                  (review ||
                    draft.previous ||
                    mode === "repeat" ||
                    mode === "Bill History") &&
                  l.rate
                    ? l.rate
                    : r.details.rate,
              })
            }
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Object.entries({
              name: "Product description",
              hsn: "HSN",
              gst: "GST %",
              quantity: "Quantity",
              unit: "Unit",
              rate: "Selling rate",
              discount: "Line discount (₹)",
              ...(review
                ? { originalAmount: "Imported taxable amount (reference)" }
                : {}),
            }).map(([key, label]) => (
              <Field
                key={key}
                label={label}
                value={l[key as keyof Line]}
                missing={review && key !== "discount"}
                set={(v) => update(i, { [key]: v })}
              />
            ))}
          </div>
          {l.originalAmount &&
            /^[\d.]+$/.test(l.originalAmount) &&
            calculateTotals([l], false).valid &&
            !calculateTotals([l], false).taxable.eq(
              new Decimal(l.originalAmount.match(/^\d+(\.\d+)?$/)?.[0] || 0),
            ) && (
              <p className="text-amber-800">
                Calculated taxable amount differs from the imported value.
                Review the quantity, rate and discount.
              </p>
            )}
          <SaveRecord
            kind="Products"
            details={Object.fromEntries(
              Object.keys(product).map((k) => [k, l[k as keyof Line]]),
            )}
          />
          <button
            className="button secondary justify-self-start"
            onClick={() =>
              setField(
                "lines",
                draft.lines.filter((_, j) => i !== j),
              )
            }
          >
            Remove item
          </button>
        </section>
      ))}
      <button
        className="button secondary justify-self-start"
        onClick={() => setField("lines", [...draft.lines, line()])}
      >
        Add product
      </button>
      <section className="panel">
        <h2>Estimated totals</h2>
        {totalsReady ? (
          <dl>
            {Object.entries({
              Taxable: totals.taxable,
              CGST: totals.cgst,
              SGST: totals.sgst,
              IGST: totals.igst,
              "Round-off": totals.roundOff,
              "Bill amount": totals.payable,
            }).map(([k, v]) => (
              <div className="flex justify-between" key={k}>
                <dt>{k}</dt>
                <dd>₹{v.toFixed(2)}</dd>
              </div>
            ))}
          </dl>
        ) : !companyReady ? (
          <p>
            Set the issuer name and state code in{" "}
            <Link className="underline" href={route("Settings")}>Company settings</Link>.
          </p>
        ) : (
          <p>
            Enter a state code and valid quantity, rate, discount and GST for
            each item.
          </p>
        )}
        {totalsReady && (
          <p className="muted mt-2">
            {amountWords(BigInt(totals.payable.toFixed(0)))} rupees only
          </p>
        )}
      </section>
      {confirm && (
        <div id="finalise-invoice" className="panel grid gap-3">
          <h2>Finalise this invoice?</h2>
          {numberError && <p className="notice-error">{numberError}</p>}
          <p className="muted">
            This saves and locks the bill number {billNo || "entered above"}.
            You can reprint it or repeat it as a new draft.
          </p>
          <div className="flex gap-2">
            <button
              className="button primary"
              disabled={busy}
              onClick={() => generate(true)}
            >
              Confirm finalisation
            </button>
            <button
              className="button secondary"
              onClick={() => setConfirm(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {failure && !failure.record && (
        <div className="panel grid gap-2">
          <p role="status" className="notice-error">
            {numberError}
          </p>
          <button
            className="button secondary justify-self-start"
            disabled={busy}
            onClick={() =>
              failure.reload
                ? refreshPdf()
                : generate(Boolean(failure.finalise))
            }
          >
            {failure.reload ? "Reload to retry PDF" : "Retry PDF"}
          </button>
        </div>
      )}
      <div className="bill-actions flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="muted">Bill amount</div>
          <strong>{totalsReady ? "₹" + totals.payable.toFixed(2) : "—"}</strong>
        </div>
        <button
          className="button secondary"
          disabled={busy}
          onClick={async () => {
            try {
              await saveDraft({ ...draft, billNo }, billId);
              msg("Draft saved to Bill History.");
            } catch (e) {
              msg(String(e));
            }
          }}
        >
          Save Draft
        </button>
        <button
          className="button primary"
          disabled={busy}
          onClick={() => generate()}
        >
          Preview PDF
        </button>
        <button
          className="button secondary"
          disabled={busy || confirm || (!config.enabled && !testMode)}
          onClick={() => {
            setConfirm(true);
            requestAnimationFrame(() =>
              document
                .querySelector("#finalise-invoice")
                ?.scrollIntoView({ block: "center" }),
            );
          }}
        >
          Generate Final Bill
        </button>
      </div>
    </div>
  );
}
