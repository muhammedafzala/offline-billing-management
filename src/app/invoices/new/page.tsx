"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { InvoiceForm } from "@/components/invoice-form";
function Editor() {
  const query = useSearchParams();
  const mode = query.get("mode") || "new";
  const type = query.get("type") === "B2C" ? "B2C" : "B2B";
  return (
    <InvoiceForm
      key={mode + type + query.toString()}
      initialType={type}
      mode={mode}
      selectedBill={query.get("bill") || ""}
      selectedProduct={query.get("product") || ""}
    />
  );
}
export default function Page() {
  return (
    <Suspense fallback={<p>Opening invoice…</p>}>
      <Editor />
    </Suspense>
  );
}
