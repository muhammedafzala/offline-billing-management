"use client";
import Link from "next/link";
import {
  ArrowUpRight,
  CopyPlus,
  FilePlus2,
  FileUp,
  Settings2,
  Boxes,
  DatabaseBackup,
} from "lucide-react";
import { route } from "@/lib/routes";
import { history } from "@/lib/bills";

const actions = [
  ["Create New Bill", "new", FilePlus2],
  ["Upload Past Bill", "upload", FileUp],
  ["Repeat Previous Bill", "repeat", CopyPlus],
] as const;
export default function Dashboard() {
  const recent = history().slice(0, 4);
  return (
    <div className="grid gap-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="section-title">Offline Billing</h1>
        <Link
          className="button secondary"
          aria-label="Company settings"
          href={route("Settings")}
        >
          <Settings2 size={20} />
        </Link>
      </div>
      <section className="grid gap-2" aria-label="Billing actions">
        {actions.map(([label, mode, Icon], i) => (
          <Link
            key={mode}
            href={route(mode)}
            className={
              "flex min-h-[64px] items-center gap-3 rounded-2xl px-4 font-medium " +
              (i === 0 ? "bg-[#F9EFE5]" : "bg-white")
            }
          >
            <Icon size={21} />
            <span className="flex-1">{label}</span>
            <ArrowUpRight size={17} />
          </Link>
        ))}
      </section>
      <section className="panel">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2>Recent invoices</h2>
          <Link className="button secondary" href={route("Bill History")}>
            View all
          </Link>
        </div>
        {recent.length ? (
          <ul className="divide-y divide-[#eeece8]">
            {recent.map(({ id, draft, number }) => (
              <li key={id}>
                <Link
                  className="flex min-h-13 items-center justify-between gap-2 py-2"
                  href={
                    route("Bill History") + "&bill=" + encodeURIComponent(id)
                  }
                >
                  <span>
                    {draft.customer.name || "Unnamed customer"}
                    <small className="muted block">
                      {draft.date} · {draft.type}
                    </small>
                  </span>
                  <span className="text-sm">{number || "Draft"}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No saved invoices yet.</p>
        )}
      </section>
      <div className="flex flex-wrap gap-2">
        <Link className="button secondary" href={route("Stock")}>
          <Boxes size={17} /> Stock
        </Link>
        <Link className="button secondary" href="/backup/">
          <DatabaseBackup size={17} /> Backup and restore
        </Link>
      </div>
    </div>
  );
}
