"use client";
import { newId } from "@/lib/mobile/id";

import { withStockLock } from "@/lib/stock";
import Link from "next/link";
import { route } from "@/lib/routes";
import { parseAmount } from "@/lib/invoice-totals";
import { balance, readMovements } from "@/lib/stock";
import { Fragment, useState } from "react";
import {
  catalog,
  matches,
  saveEntry,
  party,
  product,
  type Entry,
  type Kind,
} from "@/lib/bills";
export function Lookup({
  kind,
  onPick,
}: {
  kind: Kind;
  onPick: (r: Entry) => void;
}) {
  const [q, set] = useState(""),
    [active, move] = useState(0);
  const rows = q
    ? matches(
        catalog(kind).filter((r) => !r.archived),
        q,
      ).slice(0, 8)
    : [];
  function pick(r: Entry) {
    onPick(r);
    set("");
  }
  return (
    <div>
      <label className="field">
        Find {kind.toLowerCase()} by code or name
        <input
          value={q}
          onChange={(e) => {
            set(e.target.value);
            move(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") set("");
            if (!rows.length) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              move(
                Math.max(
                  0,
                  Math.min(
                    rows.length - 1,
                    active + (e.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
              );
            }
            if (e.key === "Enter") {
              e.preventDefault();
              pick(rows[active]);
            }
          }}
        />
      </label>
      {rows.map((r, i) => (
        <button
          key={r.id}
          className={
            "block w-full rounded p-2 text-left " +
            (active === i ? "bg-teal-50" : "")
          }
          onClick={() => pick(r)}
        >
          {r.code} · {r.details.name}
        </button>
      ))}
    </div>
  );
}
export function Directory({ kind }: { kind: Kind }) {
  const noun = kind === "Customers" ? "Customer" : "Product";
  const empty = (): Entry => ({
    id: "",
    code: "",
    details: {
      ...(kind === "Customers"
        ? { ...party, phone: "", email: "", classification: "" }
        : product),
    },
  });
  const [row, set] = useState<Entry | null>(null),
    [view, show] = useState<"list" | "view" | "edit">("list");
  const [query, search] = useState(""),
    [status, setStatus] = useState("All"),
    [classification, setClassification] = useState("All");
  const [feedback, notify] = useState<{ ok: boolean; text: string } | null>(
      null,
    ),
    [busy, working] = useState(false);
  const customerType = (r: Entry) =>
    r.details.classification || (r.details.gstin ? "B2B" : "B2C");
  const stock = kind === "Products" ? readMovements() : [];
  const rows = matches(catalog(kind), query).filter(
    (r) =>
      (status === "All" || Boolean(r.archived) === (status === "Archived")) &&
      (classification === "All" || customerType(r) === classification),
  );
  const fields: Record<string, string> = {
    name: "Name",
    address: "Address",
    state: "State code",
    gstin: "GSTIN",
    phone: "Phone",
    email: "Email",
    classification: "Customer type",
    hsn: "HSN",
    unit: "Unit",
    rate: "Selling rate",
    gst: "GST %",
  };
  function open(r: Entry, mode: "view" | "edit") {
    set({ ...r, details: { ...empty().details, ...r.details } });
    show(mode);
    notify(null);
  }
  async function persist(archiving = false) {
    if (!row || busy) return;
    working(true);
    try {
      const exists = Boolean(row.id);
      const entry = {
        ...row,
        id: row.id || newId(),
        code: row.code.trim().toUpperCase(),
        details: { ...row.details },
      };
      for (const k of Object.keys(entry.details))
        entry.details[k] = entry.details[k].trim();
      if (archiving) entry.archived = !entry.archived;
      else {
        if (!entry.details.name) throw Error(noun + " name is required.");
        if (!/^[A-Z0-9]+$/.test(entry.code))
          throw Error(
            "Use letters or numbers for the " + noun.toLowerCase() + " code.",
          );
        if (entry.details.state && !/^\d{2}$/.test(entry.details.state))
          throw Error("Enter a two-digit state code.");
        if (
          entry.details.gst &&
          (!parseAmount(entry.details.gst, 3) ||
            parseAmount(entry.details.gst, 3)!.gt(100))
        )
          throw Error("Enter a GST rate from 0 to 100.");
      }
      await withStockLock(() => saveEntry(kind, entry));
      show("list");
      set(null);
      notify({
        ok: true,
        text: archiving
          ? noun + (entry.archived ? " archived." : " restored.")
          : noun + (exists ? " updated successfully." : " added successfully."),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      notify({
        ok: false,
        text:
          message === "This code is already in use."
            ? noun + " code already exists."
            : message || "Failed to save " + noun.toLowerCase() + ".",
      });
    } finally {
      working(false);
    }
  }
  const notice = feedback && (
    <p
      role={feedback.ok ? "status" : "alert"}
      className={feedback.ok ? "notice-ok" : "notice-error"}
    >
      {feedback.text}
    </p>
  );
  if (row && view !== "list")
    return (
      <section className="grid gap-4">
        <button
          className="button secondary justify-self-start"
          onClick={() => {
            show("list");
            notify(null);
          }}
        >
          ← {kind}
        </button>
        <h1 className="section-title">
          {view === "view"
            ? row.details.name
            : (row.id ? "Edit " : "Add ") + noun}
        </h1>
        {notice}
        {view === "view" ? (
          <>
            <dl className="panel grid grid-cols-[auto_1fr] gap-x-4 gap-y-3">
              <dt>Code</dt>
              <dd>{row.code}</dd>
              {Object.entries(row.details)
                .filter(([k, v]) => k !== "name" && v)
                .map(([k, v]) => (
                  <Fragment key={k}>
                    <dt>{fields[k] || k}</dt>
                    <dd className="whitespace-pre-line">{v}</dd>
                  </Fragment>
                ))}
              {kind === "Products" && (
                <>
                  <dt>Available</dt>
                  <dd>
                    {balance(stock, row.id).toFixed()} {row.details.unit}
                  </dd>
                </>
              )}
            </dl>
            <div className="flex flex-wrap gap-2">
              <button
                className="button primary"
                onClick={() => open(row, "edit")}
              >
                Edit {noun}
              </button>
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => persist(true)}
              >
                {row.archived ? "Restore" : "Archive"} {noun}
              </button>
              {kind === "Products" && (
                <Link
                  className="button secondary"
                  href={
                    route("Stock") + "&product=" + encodeURIComponent(row.id)
                  }
                >
                  Adjust stock
                </Link>
              )}
            </div>
          </>
        ) : (
          <form
            className="panel grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              void persist();
            }}
          >
            <label className="field">
              Code
              <input
                required
                value={row.code}
                onChange={(e) => set({ ...row, code: e.target.value })}
              />
            </label>
            {Object.keys(empty().details).map((k) => {
              const change = (value: string) =>
                set({ ...row, details: { ...row.details, [k]: value } });
              const value = row.details[k] ?? "";
              return (
                <label className="field" key={k}>
                  {fields[k]}
                  {k === "address" ? (
                    <textarea
                      value={value}
                      onChange={(e) => change(e.target.value)}
                    />
                  ) : k === "classification" ? (
                    <select
                      value={value}
                      onChange={(e) => change(e.target.value)}
                    >
                      <option value="">Automatic</option>
                      <option>B2B</option>
                      <option>B2C</option>
                    </select>
                  ) : (
                    <input
                      required={k === "name"}
                      value={value}
                      type={k === "email" ? "email" : "text"}
                      inputMode={
                        k === "phone"
                          ? "tel"
                          : ["rate", "gst"].includes(k)
                            ? "decimal"
                            : undefined
                      }
                      onChange={(e) => change(e.target.value)}
                    />
                  )}
                </label>
              );
            })}
            <button className="button primary" disabled={busy}>
              Save {noun.toLowerCase()}
            </button>
          </form>
        )}
      </section>
    );
  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="section-title">{kind}</h1>
        <button
          className="button primary"
          onClick={() => open(empty(), "edit")}
        >
          Add {noun}
        </button>
      </div>
      <label className="field">
        Search {kind.toLowerCase()}
        <input
          type="search"
          placeholder="Code or name"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <label className="field">
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {["All", "Active", "Archived"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {kind === "Customers" && (
          <label className="field">
            Customer type
            <select
              value={classification}
              onChange={(e) => setClassification(e.target.value)}
            >
              {["All", "B2B", "B2C"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {notice}
      {rows.length ? (
        <ul className="panel divide-y divide-[#eeece8]">
          {rows.map((r) => (
            <li key={r.id}>
              <button
                className="flex min-h-16 w-full items-center gap-3 py-2 text-left"
                onClick={() => open(r, "view")}
                aria-label={"View " + r.details.name}
              >
                <span className="max-w-[30%] rounded-lg bg-[#F9EFE5] px-2 py-1 text-sm font-medium">
                  {r.code}
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="font-medium">{r.details.name}</strong>
                  <small className="muted block">
                    {(kind === "Customers"
                      ? [customerType(r), r.details.phone, r.details.gstin]
                      : [
                          r.details.rate && "₹" + r.details.rate,
                          balance(stock, r.id).toFixed() + " " + r.details.unit,
                          r.details.hsn && "HSN " + r.details.hsn,
                          r.details.gst && r.details.gst + "% GST",
                        ]
                    )
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <span aria-hidden>›</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No matching records.</p>
      )}
    </section>
  );
}
