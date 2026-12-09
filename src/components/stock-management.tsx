"use client";
import { newId } from "@/lib/mobile/id";

import { useEffect, useState } from "react";
import { catalog } from "@/lib/bills";
import {
  appendMovement,
  balance,
  movementTypes,
  readMovements,
  withStockLock,
  type MovementType,
} from "@/lib/stock";

export function StockManagement({
  initialProduct = "",
}: {
  initialProduct?: string;
}) {
  const [movements, setMovements] = useState(readMovements);
  const [productId, setProduct] = useState(initialProduct);
  const [type, setType] = useState<MovementType>("Receipt");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const products = catalog("Products");
  const selected = products.find((p) => p.id === productId);
  const ledger = movements
    .filter((m) => !productId || m.productId === productId)
    .reverse();

  useEffect(() => {
    function refresh() {
      setMovements(readMovements());
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);

  async function record() {
    setBusy(true);
    try {
      await withStockLock(() => {
        const current = catalog("Products").find((p) => p.id === productId);
        if (!current || current.archived)
          throw Error("Select an active product.");
        return appendMovement({
          id: newId(),
          productId,
          unit: current.details.unit.trim(),
          type,
          quantity: quantity.trim(),
          note: note.trim(),
          recordedAt: new Date().toISOString(),
        });
      });
      setMovements(readMovements());
      setQuantity("");
      setNote("");
      setMessage("Stock movement recorded.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">Stock management</h1>
      <p className="text-sm text-slate-600">
        Record stock changes for this location. Invoice drafts leave stock
        balances untouched.
      </p>
      <section className="panel grid gap-3">
        <h2 className="font-semibold">Stock on hand</h2>
        <ul className="divide-y divide-slate-200">
          {products.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
              <button
                className="text-left font-medium text-teal-800"
                onClick={() => setProduct(p.id)}
              >
                {p.code} · {p.details.name}
                {p.archived ? " (archived)" : ""}
              </button>
              <span className="tabular-nums">
                {balance(movements, p.id).toFixed()} {p.details.unit}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <form
        className="panel grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void record();
        }}
      >
        <h2 className="font-semibold">Record movement</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field">
            Product
            <select
              value={productId}
              onChange={(e) => setProduct(e.target.value)}
            >
              <option value="">Select a product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.details.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Movement type
            <select
              value={type}
              onChange={(e) => setType(e.target.value as MovementType)}
            >
              {movementTypes.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Quantity{" "}
            {selected?.details.unit && "(" + selected.details.unit + ")"}
            <input
              required
              inputMode="decimal"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
          <label className="field">
            Reference or reason
            <input
              maxLength={240}
              required={type.includes("adjustment")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>
        <button
          className="button primary justify-self-start disabled:opacity-50"
          disabled={busy || !selected || selected.archived}
        >
          Record movement
        </button>
        <p role="status">{message}</p>
      </form>
      <section className="panel grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">
            {selected
              ? selected.code + " movement history"
              : "Movement history"}
          </h2>
          {selected && (
            <button className="button secondary" onClick={() => setProduct("")}>
              Show all movements
            </button>
          )}
        </div>
        {!ledger.length && <p>No recorded movements.</p>}
        <ul className="divide-y divide-slate-200">
          {ledger.map((m) => (
            <li className="py-3" key={m.id}>
              <p className="font-medium">
                {products.find((p) => p.id === m.productId)?.details.name ??
                  m.productId}{" "}
                · {m.type} · {m.quantity} {m.unit}
              </p>
              <p className="text-sm text-slate-600">
                {new Date(m.recordedAt).toLocaleString("en-IN")}
                {m.note && " · " + m.note}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
